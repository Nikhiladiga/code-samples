import logging
import datetime
import threading
from django.utils import timezone
from .client import typesense_client
from .collections import BOOKS_COLLECTION_NAME, initialize_typesense

logger = logging.getLogger(__name__)

# Thread-safe sync state
_sync_lock = threading.Lock()
_run_lock = threading.Lock()
_EPOCH = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
_last_sync_time = _EPOCH

BATCH_SIZE = 1000

def get_last_sync_time():
    with _sync_lock:
        return _last_sync_time

def _set_last_sync_time(value):
    global _last_sync_time
    with _sync_lock:
        _last_sync_time = value

def _map_book_to_document(book):
    return {
        'id': str(book.id),
        'title': book.title,
        'authors': book.authors if isinstance(book.authors, list) else [book.authors],
        'publication_year': book.publication_year or 0,
        'average_rating': float(book.average_rating) if book.average_rating else 0.0,
        'image_url': book.image_url or '',
        'ratings_count': book.ratings_count or 0,
    }

def run_full_sync():
    with _run_lock:
        _sync_books()

def run_incremental_sync():
    with _run_lock:
        _sync_books(get_last_sync_time())

def _sync_books(since=None):
    from books.models import Book

    if get_last_sync_time() == _EPOCH:
        initialize_typesense(typesense_client)

    sync_started_at = timezone.now()
    collection = typesense_client.collections[BOOKS_COLLECTION_NAME]
    active = Book.objects.all()
    deleted = Book.all_objects.filter(deleted_at__isnull=False)
    if since is None:
        logger.info('Running full sync...')
    else:
        logger.info('Running incremental sync since %s...', since.isoformat())
        active = active.filter(updated_at__gt=since)
        deleted = deleted.filter(deleted_at__gt=since)

    import_failed = False
    last_id = 0
    while True:
        batch = list(active.filter(id__gt=last_id).order_by('id')[:BATCH_SIZE])
        if not batch:
            break
        last_id = batch[-1].id
        documents = [_map_book_to_document(book) for book in batch]
        try:
            results = collection.documents.import_(documents, {'action': 'upsert'})
        except Exception:
            logger.exception('Import failed for books %s through %s', batch[0].id, batch[-1].id)
            import_failed = True
            continue
        if len(results) != len(documents):
            logger.error('Incomplete Typesense import response through book %s', last_id)
            import_failed = True
        for book, result in zip(batch, results):
            if not result.get('success'):
                logger.error('Typesense rejected book %s: %s', book.id, result.get('error'))
                import_failed = True

    last_id = 0
    while True:
        ids = list(deleted.filter(id__gt=last_id).order_by('id')
                   .values_list('id', flat=True)[:BATCH_SIZE])
        if not ids:
            break
        collection.documents.delete({'filter_by': f'id:=[{",".join(map(str, ids))}]'})
        last_id = ids[-1]

    if import_failed:
        raise RuntimeError('Failed to index one or more books')

    # Only advance after every import and deletion succeeds.
    _set_last_sync_time(sync_started_at)
    logger.info('%s sync completed.', 'Full' if since is None else 'Incremental')

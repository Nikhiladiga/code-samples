import datetime
from unittest.mock import patch, MagicMock
from django.test import TestCase
from django.utils import timezone
from books.models import Book
from books.search.sync import (
    _map_book_to_document,
    run_full_sync,
    run_incremental_sync,
    get_last_sync_time,
    _set_last_sync_time,
)


class MapBookToDocumentTest(TestCase):
    def test_maps_all_fields(self):
        book = Book.objects.create(
            title='Test',
            authors=['A', 'B'],
            publication_year=2020,
            average_rating=4.5,
            image_url='http://example.com/img.jpg',
            ratings_count=100,
        )
        doc = _map_book_to_document(book)
        self.assertEqual(doc['id'], str(book.id))
        self.assertEqual(doc['title'], 'Test')
        self.assertEqual(doc['authors'], ['A', 'B'])
        self.assertEqual(doc['publication_year'], 2020)
        self.assertAlmostEqual(doc['average_rating'], 4.5)
        self.assertEqual(doc['image_url'], 'http://example.com/img.jpg')
        self.assertEqual(doc['ratings_count'], 100)

    def test_handles_none_fields(self):
        book = Book.objects.create(title='Minimal', authors=[])
        doc = _map_book_to_document(book)
        self.assertEqual(doc['publication_year'], 0)
        self.assertEqual(doc['average_rating'], 0.0)
        self.assertEqual(doc['image_url'], '')
        self.assertEqual(doc['ratings_count'], 0)


@patch('books.search.sync.typesense_client')
class IncrementalSyncPaginationTest(TestCase):
    def test_incremental_sync_paginates(self, mock_client):
        """Verify incremental sync doesn't load all records at once."""
        _set_last_sync_time(datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc))

        # Create books
        for i in range(5):
            Book.objects.create(title=f'Book {i}', authors=['A'])

        mock_import = MagicMock(return_value=[{'success': True}] * 5)
        mock_client.collections.__getitem__.return_value.documents.import_ = mock_import

        run_incremental_sync()

        # All 5 should be upserted (in one batch since < BATCH_SIZE)
        mock_import.assert_called_once()
        docs = mock_import.call_args[0][0]
        self.assertEqual(len(docs), 5)


@patch('books.search.sync.typesense_client')
class FullSyncTest(TestCase):
    def test_full_sync_processes_all_active_books(self, mock_client):
        Book.objects.create(title='Active', authors=['A'])
        deleted = Book.objects.create(title='Deleted', authors=['B'])
        deleted.delete()

        mock_import = MagicMock(return_value=[{'success': True}])
        mock_client.collections.__getitem__.return_value.documents.import_ = mock_import

        run_full_sync()

        # Only active book should be synced
        mock_import.assert_called_once()
        docs = mock_import.call_args[0][0]
        self.assertEqual(len(docs), 1)
        self.assertEqual(docs[0]['title'], 'Active')


@patch('books.search.sync.typesense_client')
class SyncRecoveryTest(TestCase):
    def setUp(self):
        self.addCleanup(_set_last_sync_time, get_last_sync_time())
        self.before = timezone.now() - datetime.timedelta(days=1)
        _set_last_sync_time(self.before)

    def test_worker_retries_collection_setup_after_startup_outage(self, mock_client):
        from books.search.worker import _sync_job

        epoch = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
        _set_last_sync_time(epoch)
        mock_client.collections.retrieve.side_effect = [ConnectionError('offline'), []]
        with self.assertRaises(ConnectionError):
            run_full_sync()
        self.assertEqual(get_last_sync_time(), epoch)
        Book.objects.create(title='During outage', authors=[])
        docs = mock_client.collections.__getitem__.return_value.documents
        docs.import_.return_value = [{'success': True}]
        _sync_job()
        mock_client.collections.create.assert_called_once()
        docs.import_.assert_called_once()
        self.assertGreater(get_last_sync_time(), epoch)
        _sync_job()
        self.assertEqual(mock_client.collections.retrieve.call_count, 2)

    def test_retry_partial_and_incomplete_imports(self, mock_client):
        for title in ['First', 'Second']:
            Book.objects.create(title=title, authors=[])
        docs = mock_client.collections.__getitem__.return_value.documents
        ok = {'success': True}
        docs.import_.side_effect = [
            [ok, {'success': False, 'error': 'invalid field'}],
            [ok],
            [ok, ok],
        ]
        for sync in (run_full_sync, run_incremental_sync):
            with self.assertRaises(RuntimeError):
                sync()
            self.assertEqual(get_last_sync_time(), self.before)

        started = timezone.now()
        with patch('books.search.sync.timezone.now', return_value=started):
            run_incremental_sync()
        self.assertEqual(get_last_sync_time(), started)
        self.assertEqual(len(docs.import_.call_args.args[0]), 2)
        self.assertEqual(docs.import_.call_args_list[0], docs.import_.call_args)

    def test_retry_failed_deletion(self, mock_client):
        book = Book.objects.create(title='Deleted', authors=[])
        book.delete()
        docs = mock_client.collections.__getitem__.return_value.documents
        docs.delete.side_effect = [RuntimeError('unavailable'), {'num_deleted': 1}]
        self.assertEqual(self.client.post('/sync/').status_code, 500)
        self.assertEqual(get_last_sync_time(), self.before)
        run_incremental_sync()
        docs.import_.assert_not_called()
        self.assertEqual(docs.delete.call_count, 2)
        docs.delete.assert_called_with({'filter_by': f'id:=[{book.id}]'})
        self.assertGreater(get_last_sync_time(), self.before)

    @patch('books.search.sync.BATCH_SIZE', 1)
    def test_rejected_book_does_not_block_next_page_or_deletes(self, mock_client):
        for title in ['Bad', 'Good', 'Deleted']:
            book = Book.objects.create(title=title, authors=[])
        book.delete()
        docs = mock_client.collections.__getitem__.return_value.documents
        docs.import_.side_effect = [[{'success': False}], [{'success': True}]]
        with self.assertRaises(RuntimeError):
            run_incremental_sync()
        self.assertEqual(docs.import_.call_args.args[0][0]['title'], 'Good')
        docs.delete.assert_called_once_with({'filter_by': f'id:=[{book.id}]'})
        self.assertEqual(get_last_sync_time(), self.before)

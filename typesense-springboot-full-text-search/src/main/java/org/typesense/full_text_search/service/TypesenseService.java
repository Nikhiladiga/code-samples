package org.typesense.full_text_search.service;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.typesense.api.Client;
import org.typesense.api.exceptions.ObjectNotFound;
import org.typesense.api.FieldTypes;
import org.typesense.model.CollectionSchema;
import org.typesense.model.DeleteDocumentsParameters;
import org.typesense.model.Field;
import org.typesense.model.ImportDocumentsParameters;
import org.typesense.model.IndexAction;
import org.typesense.model.SearchParameters;
import org.typesense.model.SearchResult;
import org.typesense.full_text_search.model.Book;
import tools.jackson.databind.json.JsonMapper;


@Service
public class TypesenseService {

    private static final Logger log = LoggerFactory.getLogger(TypesenseService.class);

    private final Client client;
    private final BookService bookService;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Value("${typesense.collection-name}")
    private String collectionName;

    @Value("${typesense.sync.batch-size}")
    private int batchSize;

    @Value("${typesense.sync.page-size}")
    private int pageSize;

    @Value("${typesense.sync.enable-soft-delete}")
    private boolean enableSoftDelete;

    private final AtomicReference<Instant> lastSyncTime = new AtomicReference<>(Instant.EPOCH);
    private final AtomicBoolean syncWorkerRunning = new AtomicBoolean(false);

    public TypesenseService(Client client, BookService bookService) {
        this.client = client;
        this.bookService = bookService;
    }

    @jakarta.annotation.PostConstruct
    public void validateSyncSettings() {
        if (batchSize < 1 || pageSize < 1) {
            throw new IllegalArgumentException("Sync batch size and page size must be positive");
        }
    }

    // --- Sync state accessors (thread-safe) ---

    public Instant getLastSyncTime() {
        return lastSyncTime.get();
    }

    public void setLastSyncTime(Instant time) {
        lastSyncTime.set(time);
    }

    public boolean isSyncWorkerRunning() {
        return syncWorkerRunning.get();
    }

    public void setSyncWorkerRunning(boolean running) {
        syncWorkerRunning.set(running);
    }

    // --- Collection management ---

    private void initializeCollection() throws Exception {
        log.info("Initializing Typesense collection '{}'...", collectionName);
        try {
            client.collections(collectionName).retrieve();
            log.info("Collection '{}' already exists, skipping creation", collectionName);
        } catch (ObjectNotFound e) {
            log.info("Collection '{}' not found, creating...", collectionName);
            CollectionSchema schema = new CollectionSchema();
            schema.name(collectionName)
                    .fields(List.of(
                            new Field().name("title").type(FieldTypes.STRING).facet(false),
                            new Field().name("authors").type(FieldTypes.STRING_ARRAY).facet(true),
                            new Field().name("publication_year").type(FieldTypes.INT32).facet(true),
                            new Field().name("average_rating").type(FieldTypes.FLOAT).facet(true),
                            new Field().name("image_url").type(FieldTypes.STRING).facet(false),
                            new Field().name("ratings_count").type(FieldTypes.INT32).facet(true).sort(true)
                    ))
                    .defaultSortingField("ratings_count");
            client.collections().create(schema);
            log.info("Collection '{}' created successfully", collectionName);
        }
    }

    // --- Search ---

    public SearchResult search(String query) throws Exception {
        SearchParameters params = new SearchParameters()
                .q(query)
                .queryBy("title,authors")
                .queryByWeights("2,1")
                .facetBy("authors,publication_year,average_rating");
        return client.collections(collectionName).documents().search(params);
    }

    // --- Incremental sync ---

    public record SyncResult(Instant startedAt, int deletedBooks) {}

    public synchronized SyncResult runSync() throws Exception {
        Instant since = getLastSyncTime();
        if (Instant.EPOCH.equals(since)) {
            initializeCollection();
        }
        Instant startedAt = Instant.now();
        int failed = syncBooksToTypesense(since);
        int deleted = syncSoftDeletesToTypesense(since);
        if (failed > 0) {
            throw new IllegalStateException(failed + " documents failed to import");
        }
        setLastSyncTime(startedAt);
        return new SyncResult(startedAt, deleted);
    }

    private int syncBooksToTypesense(Instant since) {
        log.info("Starting incremental sync since {}", since);
        long lastId = 0;
        int failed = 0;
        int processed = 0;
        while (true) {
            List<Book> books = bookService.findUpdatedSince(since, lastId, pageSize);
            if (books.isEmpty()) break;
            lastId = books.get(books.size() - 1).getId();
            processed += books.size();
            log.info("Processing {} books through ID {}", books.size(), lastId);
            try {
                String jsonl = booksToJsonl(books);
                ImportDocumentsParameters importParams = new ImportDocumentsParameters();
                importParams.action(IndexAction.UPSERT);

                String response = client.collections(collectionName).documents().import_(jsonl, importParams);
                failed += countFailures(response, books);
            } catch (Exception e) {
                log.error("Import failed for page ending at book {}", lastId, e);
                failed += books.size();
            }
        }
        log.info("Incremental sync completed: {} upserted, {} failed out of {} total",
                processed - failed, failed, processed);
        return failed;
    }

    // --- Soft delete sync ---

    public int syncSoftDeletesToTypesense(Instant since) throws Exception {
        if (!enableSoftDelete) return 0;
        List<Book> deletedBooks = bookService.findDeletedSince(since);
        if (deletedBooks.isEmpty()) return 0;

        for (int start = 0; start < deletedBooks.size(); start += batchSize) {
            int end = Math.min(start + batchSize, deletedBooks.size());
            String ids = deletedBooks.subList(start, end).stream()
                    .map(Book::getTypesenseId)
                    .collect(Collectors.joining(","));
            DeleteDocumentsParameters params = new DeleteDocumentsParameters();
            params.filterBy("id:=[" + ids + "]");
            client.collections(collectionName).documents().delete(params);
        }

        log.info("Successfully deleted {} documents from Typesense", deletedBooks.size());
        return deletedBooks.size();
    }

    // --- Single document sync (for real-time CRUD operations) ---

    @Async("typesenseAsyncExecutor")
    public void syncBookAsync(Book book) {
        try {
            client.collections(collectionName).documents().upsert(bookToDocument(book));
            log.info("Synced book to Typesense: id={}, title={}", book.getId(), book.getTitle());
        } catch (Exception e) {
            log.error("Async Typesense sync failed for book {}: {}", book.getId(), e.getMessage());
        }
    }

    @Async("typesenseAsyncExecutor")
    public void deleteBookAsync(Long bookId) {
        try {
            String documentId = "book_" + bookId;
            client.collections(collectionName).documents(documentId).delete();
            log.info("Deleted book from Typesense: id={}", bookId);
        } catch (Exception e) {
            log.error("Async Typesense deletion failed for book {}: {}", bookId, e.getMessage());
        }
    }

    // --- Helpers ---

    private Map<String, Object> bookToDocument(Book book) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("id", book.getTypesenseId());
        doc.put("title", book.getTitle() == null ? "" : book.getTitle());
        doc.put("authors", book.getAuthors() != null ? book.getAuthors() : List.of());
        doc.put("publication_year", book.getPublicationYear() != null ? book.getPublicationYear() : 0);
        doc.put("average_rating", book.getAverageRating() != null ? book.getAverageRating() : 0.0);
        doc.put("image_url", book.getImageUrl() != null ? book.getImageUrl() : "");
        doc.put("ratings_count", book.getRatingsCount() != null ? book.getRatingsCount() : 0);
        return doc;
    }

    private String booksToJsonl(List<Book> books) {
        return books.stream()
                .map(this::bookToDocument)
                .map(JSON::writeValueAsString)
                .collect(Collectors.joining("\n"));
    }

    private int countFailures(String response, List<Book> books) {
        if (response == null || response.isBlank()) {
            throw new IllegalStateException("Empty Typesense import response");
        }
        String[] lines = response.split("\n");
        if (lines.length != books.size()) {
            throw new IllegalStateException("Incomplete Typesense import response");
        }
        int failed = 0;
        for (int i = 0; i < lines.length; i++) {
            var result = JSON.readTree(lines[i]);
            if (!result.path("success").asBoolean(false)) {
                failed++;
                log.warn("Import rejected book {}: {}", books.get(i).getId(), result.path("error"));
            }
        }
        return failed;
    }
}

package org.typesense.full_text_search;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.typesense.api.Client;
import org.typesense.api.exceptions.ObjectNotFound;
import org.typesense.full_text_search.scheduler.TypesenseSyncScheduler;
import org.typesense.full_text_search.controller.BookController;
import org.typesense.full_text_search.model.Book;
import org.typesense.full_text_search.service.BookService;
import org.typesense.full_text_search.service.TypesenseService;
import org.typesense.model.DeleteDocumentsParameters;
import org.typesense.model.ImportDocumentsParameters;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SyncRecoveryTests {
    private final BookService books = mock(BookService.class);
    private final Client client = mock(Client.class, RETURNS_DEEP_STUBS);
    private final TypesenseService sync = new TypesenseService(client, books);

    @Test
    void workerRetriesCollectionSetupAfterStartupOutage() throws Exception {
        ReflectionTestUtils.setField(sync, "collectionName", "books");
        ReflectionTestUtils.setField(sync, "pageSize", 1);
        var scheduler = new TypesenseSyncScheduler(sync);
        var collection = client.collections("books");
        when(collection.retrieve()).thenThrow(new RuntimeException("offline"))
                .thenThrow(new ObjectNotFound("missing", 404));
        scheduler.onApplicationReady();
        assertTrue(sync.isSyncWorkerRunning());
        assertEquals(Instant.EPOCH, sync.getLastSyncTime());
        verifyNoInteractions(books);

        scheduler.periodicSync();
        verify(client.collections()).create(any(org.typesense.model.CollectionSchema.class));
        verify(books).findUpdatedSince(Instant.EPOCH, 0, 1);
        assertTrue(sync.getLastSyncTime().isAfter(Instant.EPOCH));
        scheduler.periodicSync();
        verify(collection, times(2)).retrieve();
    }

    @Test
    void rejectsMissingTitleBeforeWriting() {
        var controller = new BookController(books, sync);
        assertEquals(400, controller.createBook(new Book()).getStatusCode().value());
        verifyNoInteractions(books);
    }

    @Test
    void rejectedImportStillProcessesLaterBooksAndDeletesBeforeRetry() throws Exception {
        ReflectionTestUtils.setField(sync, "pageSize", 1);
        ReflectionTestUtils.setField(sync, "batchSize", 1);
        ReflectionTestUtils.setField(sync, "enableSoftDelete", true);
        ReflectionTestUtils.setField(sync, "collectionName", "books");
        var first = new Book();
        first.setId(1L);
        first.setTitle("First");
        var legacy = new Book();
        legacy.setId(2L); // Existing rows can have a null title.
        var deleted = new Book();
        deleted.setId(3L);
        when(books.findUpdatedSince(Instant.EPOCH, 0, 1)).thenReturn(List.of(first));
        when(books.findUpdatedSince(Instant.EPOCH, 1, 1)).thenReturn(List.of(legacy));
        when(books.findDeletedSince(Instant.EPOCH)).thenReturn(List.of(deleted));

        var documents = client.collections("books").documents();
        when(documents.import_(anyString(), any(ImportDocumentsParameters.class)))
                .thenReturn("{\"success\":false}", "{\"success\":true}");

        assertThrows(IllegalStateException.class, sync::runSync);
        assertEquals(Instant.EPOCH, sync.getLastSyncTime());
        verify(documents).import_(contains("\"title\":\"\""), any(ImportDocumentsParameters.class));
        verify(documents).delete(any(DeleteDocumentsParameters.class));

        assertEquals(1, sync.runSync().deletedBooks());
        assertTrue(sync.getLastSyncTime().isAfter(Instant.EPOCH));
    }
}

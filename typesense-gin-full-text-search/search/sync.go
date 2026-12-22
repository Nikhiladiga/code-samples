package search

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/typesense/code-samples/typesense-gin-full-text-search/config"
	"github.com/typesense/code-samples/typesense-gin-full-text-search/models"
	"github.com/typesense/code-samples/typesense-gin-full-text-search/store"
	"github.com/typesense/typesense-go/v4/typesense/api"
	"github.com/typesense/typesense-go/v4/typesense/api/pointer"
)

// SyncConfig holds configuration for the sync process
type SyncConfig struct {
	BatchSize        int // Typesense import batch size (documents per API call)
	PageSize         int // Database pagination size (records fetched per query)
	SyncIntervalSec  int
	EnableSoftDelete bool
}

// DefaultSyncConfig returns default sync configuration
func DefaultSyncConfig() *SyncConfig {
	return &SyncConfig{
		BatchSize:       1000,
		PageSize:        1000,
		SyncIntervalSec: 60,
	}
}

// SyncBooksToTypesense incrementally syncs books modified since lastSyncTime
func SyncBooksToTypesense(ctx context.Context, lastSyncTime time.Time) (time.Time, error) {
	newSyncTime := time.Now()
	log.Printf("Starting incremental sync from database to Typesense since %s", lastSyncTime.Format(time.RFC3339))

	cfg := DefaultSyncConfig()

	var lastID uint
	totalSuccess, totalFailure := 0, 0
	for {
		books, err := store.GetBooksByUpdatedAtPaginated(ctx, lastSyncTime, lastID, cfg.PageSize)
		if err != nil {
			return lastSyncTime, fmt.Errorf("failed to fetch books after %d: %w", lastID, err)
		}
		if len(books) == 0 {
			break
		}
		lastID = books[len(books)-1].ID
		log.Printf("Processing %d books through ID %d", len(books), lastID)

		documents := make([]any, 0, len(books))
		for _, book := range books {
			documents = append(documents, BookToDocument(book))
		}

		upsertAction := api.IndexAction("upsert")
		importParams := &api.ImportDocumentsParams{
			BatchSize: pointer.Int(cfg.BatchSize),
			Action:    &upsertAction,
		}

		results, err := Client.Collection(config.BookCollection).Documents().Import(ctx, documents, importParams)
		if err != nil || len(results) != len(books) {
			log.Printf("Import failed or incomplete for books %d through %d: %v", books[0].ID, lastID, err)
			totalFailure += len(books)
			continue
		}
		for i, result := range results {
			if result.Success {
				totalSuccess++
			} else {
				totalFailure++
				log.Printf("Sync failed for book %d: %v", books[i].ID, result.Error)
			}
		}
	}
	log.Printf("Incremental sync completed: %d documents upserted, %d failed out of %d total",
		totalSuccess, totalFailure, totalSuccess+totalFailure)

	if totalFailure > 0 {
		return lastSyncTime, fmt.Errorf("%d documents failed to import", totalFailure)
	}

	return newSyncTime, nil
}

// SyncSoftDeletesToTypesense removes deleted books from Typesense
func SyncSoftDeletesToTypesense(ctx context.Context, deletedBookIDs []uint) error {
	if len(deletedBookIDs) == 0 {
		return nil
	}

	idStrings := make([]string, 0, len(deletedBookIDs))
	for _, id := range deletedBookIDs {
		idStrings = append(idStrings, fmt.Sprintf("book_%d", id))
	}

	filterBy := fmt.Sprintf("id:=[%s]", strings.Join(idStrings, ","))

	log.Printf("Deleting %d documents from Typesense", len(deletedBookIDs))

	_, err := Client.Collection(config.BookCollection).Documents().Delete(ctx, &api.DeleteDocumentsParams{
		FilterBy: pointer.String(filterBy),
	})

	if err != nil {
		return fmt.Errorf("failed to delete documents from Typesense: %w", err)
	}

	log.Printf("Successfully deleted %d documents from Typesense", len(deletedBookIDs))
	return nil
}

// BookToDocument converts a Book model to a Typesense document map
func BookToDocument(book models.Book) map[string]any {
	return map[string]any{
		"id":               book.GetTypesenseID(),
		"title":            book.Title,
		"authors":          book.Authors,
		"publication_year": book.PublicationYear,
		"average_rating":   book.AverageRating,
		"image_url":        book.ImageUrl,
		"ratings_count":    book.RatingsCount,
	}
}

// DocumentToBook converts a Typesense document map to a Book model
func DocumentToBook(doc map[string]any) (*models.Book, error) {
	jsonBytes, err := json.Marshal(doc)
	if err != nil {
		return nil, err
	}

	var book models.Book
	if err := json.Unmarshal(jsonBytes, &book); err != nil {
		return nil, err
	}

	if idFloat, ok := doc["id"].(float64); ok {
		book.ID = uint(idFloat)
	}

	return &book, nil
}

// SyncSingleBookToTypesense upserts a single book in Typesense (for real-time sync)
func SyncSingleBookToTypesense(ctx context.Context, book models.Book) error {
	doc := BookToDocument(book)

	_, err := Client.Collection(config.BookCollection).Documents().Upsert(ctx, doc, &api.DocumentIndexParameters{})
	if err != nil {
		return fmt.Errorf("failed to upsert book to Typesense: %w", err)
	}

	log.Printf("Synced single book to Typesense: ID=%d, Title=%s", book.ID, book.Title)
	return nil
}

// SyncSingleBookDeletionToTypesense deletes a single book from Typesense
func SyncSingleBookDeletionToTypesense(ctx context.Context, bookID uint) error {
	documentID := fmt.Sprintf("book_%d", bookID)

	_, err := Client.Collection(config.BookCollection).Document(documentID).Delete(ctx)
	if err != nil {
		return fmt.Errorf("failed to delete book from Typesense: %w", err)
	}

	log.Printf("Deleted book from Typesense: ID=%d", bookID)
	return nil
}

// SyncState tracks the current sync state
type SyncState struct {
	LastSyncTime      time.Time
	SyncWorkerRunning bool
	mu                sync.RWMutex
}

var globalSyncState = &SyncState{}

// GetLastSyncTime returns the last sync time
func GetLastSyncTime() time.Time {
	globalSyncState.mu.RLock()
	defer globalSyncState.mu.RUnlock()
	return globalSyncState.LastSyncTime
}

// SetLastSyncTime updates the last sync time
func SetLastSyncTime(t time.Time) {
	globalSyncState.mu.Lock()
	defer globalSyncState.mu.Unlock()
	globalSyncState.LastSyncTime = t
}

// SetSyncWorkerRunning updates the sync worker status
func SetSyncWorkerRunning(running bool) {
	globalSyncState.mu.Lock()
	defer globalSyncState.mu.Unlock()
	globalSyncState.SyncWorkerRunning = running
}

// IsSyncWorkerRunning returns whether the sync worker is running
func IsSyncWorkerRunning() bool {
	globalSyncState.mu.RLock()
	defer globalSyncState.mu.RUnlock()
	return globalSyncState.SyncWorkerRunning
}

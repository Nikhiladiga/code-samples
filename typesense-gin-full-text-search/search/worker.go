package search

import (
	"context"
	"errors"
	"log"
	"sync"
	"time"

	"github.com/typesense/code-samples/typesense-gin-full-text-search/models"
	"github.com/typesense/code-samples/typesense-gin-full-text-search/store"
)

var (
	workerCtx    context.Context
	workerCancel context.CancelFunc
	syncRunMu    sync.Mutex
)

// StartSyncWorker starts a background worker that periodically syncs database changes to Typesense
func StartSyncWorker(ctx context.Context, cfg *SyncConfig) {
	workerCtx, workerCancel = context.WithCancel(ctx)
	SetSyncWorkerRunning(true)

	log.Printf("Starting sync worker with interval: %d seconds", cfg.SyncIntervalSec)

	// The in-memory checkpoint starts at zero, even if Typesense already has books.
	if syncedAt, _, err := RunSync(workerCtx, cfg.EnableSoftDelete); err != nil {
		log.Printf("Initial sync failed: %v", err)
	} else {
		log.Printf("Initial sync completed at %s", syncedAt.Format(time.RFC3339))
	}

	ticker := time.NewTicker(time.Duration(cfg.SyncIntervalSec) * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ticker.C:
			log.Printf("Running periodic sync...")
			if _, _, err := RunSync(workerCtx, cfg.EnableSoftDelete); err != nil {
				log.Printf("Periodic sync failed: %v", err)
			}
		case <-workerCtx.Done():
			log.Println("Sync worker stopped")
			SetSyncWorkerRunning(false)
			return
		}
	}
}

// StopSyncWorker stops the background sync worker
func StopSyncWorker() {
	if workerCancel != nil {
		workerCancel()
	}
}

// RunSync serializes startup, periodic and manual syncs within this process.
func RunSync(ctx context.Context, includeDeletes bool) (time.Time, int, error) {
	syncRunMu.Lock()
	defer syncRunMu.Unlock()

	lastSyncTime := GetLastSyncTime()
	newSyncTime, importErr := SyncBooksToTypesense(ctx, lastSyncTime)
	var deleteErr error
	deletedCount := 0
	if includeDeletes {
		deletedCount, deleteErr = syncSoftDeletes(ctx, lastSyncTime)
	}
	if err := errors.Join(importErr, deleteErr); err != nil {
		return lastSyncTime, deletedCount, err
	}
	SetLastSyncTime(newSyncTime)
	return newSyncTime, deletedCount, nil
}

func syncSoftDeletes(ctx context.Context, since time.Time) (int, error) {
	lastID := uint(0)
	total := 0
	for {
		ids, err := store.GetDeletedBookIDs(ctx, since, lastID, DefaultSyncConfig().PageSize)
		if err != nil || len(ids) == 0 {
			return total, err
		}
		if err := SyncSoftDeletesToTypesense(ctx, ids); err != nil {
			return total, err
		}
		total += len(ids)
		lastID = ids[len(ids)-1]
	}
}

// SyncBookOnUpdate handles real-time sync when a book is created or updated
func SyncBookOnUpdate(ctx context.Context, book *models.Book) error {
	if err := SyncSingleBookToTypesense(ctx, *book); err != nil {
		return err
	}
	return nil
}

// SyncBookDeletionOnDelete handles real-time sync when a book is deleted
func SyncBookDeletionOnDelete(ctx context.Context, bookID uint) error {
	if err := SyncSingleBookDeletionToTypesense(ctx, bookID); err != nil {
		return err
	}
	return nil
}

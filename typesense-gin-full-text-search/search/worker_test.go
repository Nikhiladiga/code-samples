package search

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/typesense/code-samples/typesense-gin-full-text-search/config"
	"github.com/typesense/code-samples/typesense-gin-full-text-search/store"
	"github.com/typesense/typesense-go/v4/typesense"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestRetryWithConcurrentEdit(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL sync test")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	tx := db.Begin()
	defer tx.Rollback()
	if err := tx.Exec(`CREATE TEMP TABLE books AS
 SELECT id, now() - interval '1 day' AS updated_at,
 CASE WHEN id=1002 THEN now() END AS deleted_at
 FROM generate_series(1,1002) id`).Error; err != nil {
		t.Fatal(err)
	}
	oldDB, oldClient, oldCollection, oldTime := store.DB, Client, config.BookCollection, GetLastSyncTime()
	defer func() {
		store.DB, Client, config.BookCollection = oldDB, oldClient, oldCollection
		SetLastSyncTime(oldTime)
	}()
	store.DB, config.BookCollection = tx, "books"
	SetLastSyncTime(time.Time{})
	var rejected, sawLast, deleted atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			w.Header().Set("Content-Type", "application/json")
			deleted.Store(strings.Contains(r.URL.Query().Get("filter_by"), "book_1002"))
			fmt.Fprint(w, `{"num_deleted":1}`)
			return
		}
		body, _ := io.ReadAll(r.Body)
		lines := strings.Split(strings.TrimSpace(string(body)), "\n")
		for i, line := range lines {
			if strings.Contains(line, `"book_1001"`) {
				sawLast.Store(true)
			}
			lines[i] = `{"success":true}`
		}
		if !rejected.Swap(true) {
			// Moving a row from the first page used to shift book 1001 past OFFSET 1000.
			if err := tx.Exec("UPDATE books SET updated_at=clock_timestamp() WHERE id=1").Error; err != nil {
				t.Error(err)
			}
			lines[0] = `{"success":false,"error":"bad field"}`
		}
		fmt.Fprint(w, strings.Join(lines, "\n"))
	}))
	defer server.Close()
	Client = typesense.NewClient(typesense.WithServer(server.URL), typesense.WithAPIKey("test"))
	if _, _, err := RunSync(context.Background(), true); err == nil || !GetLastSyncTime().IsZero() || !sawLast.Load() || !deleted.Load() {
		t.Fatalf("err=%v checkpoint=%v last=%t deleted=%t", err, GetLastSyncTime(), sawLast.Load(), deleted.Load())
	}
	if _, _, err := RunSync(context.Background(), true); err != nil || GetLastSyncTime().IsZero() {
		t.Fatalf("retry: %v", err)
	}
}

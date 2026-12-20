package httpapi

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"broadwave/internal/live"
)

func TestGuidePictureSharedByEpisodes(t *testing.T) {
	var hits atomic.Int32
	var unavailable atomic.Bool
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 360, 202))); err != nil {
		t.Fatal(err)
	}
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if unavailable.Load() || r.URL.Path == "/missing" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(buf.Bytes())
	}))
	defer provider.Close()
	hub := &live.Hub{Dir: t.TempDir()}
	s := &Server{Hub: hub}
	get := func(server *Server, suffix string, width int) {
		picture, err := server.guidePicture(context.Background(), provider.URL+suffix, width)
		if err != nil {
			t.Error(err)
			return
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(picture.body))
		if err != nil || cfg.Width != width || picture.width != 360 || picture.height != 202 || picture.mime != "image/png" {
			t.Errorf("size %dx%d, original %dx%d, type %s, err %v", cfg.Width, cfg.Height, picture.width, picture.height, picture.mime, err)
		}
	}
	var group sync.WaitGroup
	for range 18 {
		group.Go(func() { get(s, "/series", 180) })
	}
	group.Wait()
	get(&Server{Hub: hub}, "/series", 180)
	if hits.Load() != 1 {
		t.Fatalf("one shared image caused %d downloads", hits.Load())
	}
	list, err := os.ReadDir(filepath.Join(hub.Dir, "art"))
	if err != nil || len(list) != 1 {
		t.Fatal(list, err)
	}
	old := time.Now().Add(-25 * time.Hour)
	if err := os.Chtimes(filepath.Join(hub.Dir, "art", list[0].Name()), old, old); err != nil {
		t.Fatal(err)
	}
	unavailable.Store(true)
	get(s, "/series", 180) // service unavailable, use the last good picture
	unavailable.Store(false)
	get(s, "/series", 180)
	get(s, "/series", 120)
	get(s, "/series?episode=1", 180)
	if hits.Load() != 5 {
		t.Fatalf("expiry, width or URL not respected: %d calls", hits.Load())
	}
	for range 2 {
		if _, err := s.guidePicture(context.Background(), provider.URL+"/missing", 180); err == nil {
			t.Fatal("unexpected success")
		}
	}
	if hits.Load() != 7 {
		t.Fatal("failed picture cached")
	}
}

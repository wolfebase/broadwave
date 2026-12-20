package httpapi

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type guidePicture struct {
	body          []byte
	mime          string
	width, height int // source dimensions, before fitting
}

type pictureLoad struct {
	done    chan struct{}
	picture guidePicture
	err     error
}

// Resolve each airing through the catalog first. Episodes and simulcasts
// often share exactly the same image, even when their listing IDs change.
func (s *Server) guidePicture(ctx context.Context, rawURL string, width int) (guidePicture, error) {
	name := fmt.Sprintf("guide-%x-w%d", sha256.Sum256([]byte(rawURL)), width)
	load := &pictureLoad{done: make(chan struct{})}
	if pending, loaded := s.artLoads.LoadOrStore(name, load); loaded {
		other := pending.(*pictureLoad)
		select {
		case <-ctx.Done():
			return guidePicture{}, ctx.Err()
		case <-other.done:
			return other.picture, other.err
		}
	}
	defer s.artLoads.Delete(name)
	defer close(load.done)
	var path string
	var previous guidePicture
	if s.Hub != nil && s.Hub.Dir != "" {
		path = filepath.Join(s.Hub.Dir, "art", name)
		var fresh bool
		previous, fresh = cachedPicture(path)
		if fresh {
			load.picture = previous
			return previous, nil
		}
	}
	p := &load.picture
	p.body, p.mime, p.width, p.height, load.err = fetchArt(ctx, rawURL, width)
	if load.err != nil && previous.body != nil {
		load.picture, load.err = previous, nil
	} else if load.err == nil && path != "" {
		savePicture(path, *p)
	}
	return *p, load.err
}

// Keep the source dimensions alongside the resized image. A later episode
// without size metadata must not need a second trip to the provider.
func cachedPicture(path string) (guidePicture, bool) {
	info, err := os.Stat(path)
	if err != nil || time.Since(info.ModTime()) > 7*24*time.Hour {
		return guidePicture{}, false
	}
	raw, err := os.ReadFile(path)
	if err != nil || len(raw) <= 8 {
		return guidePicture{}, false
	}
	w, h := int(binary.BigEndian.Uint32(raw)), int(binary.BigEndian.Uint32(raw[4:]))
	body := raw[8:]
	mime := http.DetectContentType(body)
	if artTooLarge(w, h) || (mime != "image/png" && mime != "image/jpeg") {
		return guidePicture{}, false
	}
	return guidePicture{body, mime, w, h}, time.Since(info.ModTime()) <= 24*time.Hour
}

func savePicture(path string, p guidePicture) {
	dir := filepath.Dir(path)
	if os.MkdirAll(dir, 0755) != nil {
		return
	}
	f, err := os.CreateTemp(dir, ".picture-")
	if err != nil {
		return
	}
	defer os.Remove(f.Name())
	var header [8]byte
	binary.BigEndian.PutUint32(header[:], uint32(p.width))
	binary.BigEndian.PutUint32(header[4:], uint32(p.height))
	_, err = f.Write(header[:])
	if err == nil {
		_, err = f.Write(p.body)
	}
	if f.Close() == nil && err == nil {
		_ = os.Rename(f.Name(), path)
	}
}

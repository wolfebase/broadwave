package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"html"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	_ "image/gif"

	"broadwave/internal/fetchguard"
)

func (s *Server) art(w http.ResponseWriter, r *http.Request) {
	kind := r.PathValue("kind")
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		http.NotFound(w, r)
		return
	}
	rawURL, label, knownW, knownH, err := s.Store.Artwork(r.Context(), kind, id)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	width := 320
	if q := r.URL.Query().Get("w"); q != "" {
		if n, err := strconv.Atoi(q); err == nil {
			width = n
		}
	}
	if width < 32 {
		width = 32
	}
	limit := 960
	if kind == "airing" {
		limit = 1920
	}
	width = min(width, limit)
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" || (!strings.HasPrefix(rawURL, "https://") && !strings.HasPrefix(rawURL, "http://")) {
		writePlaceholder(w, label)
		return
	}
	picture, err := s.guidePicture(r.Context(), rawURL, width)
	if err != nil {
		writePlaceholder(w, label)
		return
	}
	if knownW == 0 || knownH == 0 {
		_ = s.Store.SetArtworkSize(r.Context(), kind, id, picture.width, picture.height)
	}
	w.Header().Set("Content-Type", picture.mime)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	_, _ = w.Write(picture.body)
}

func getArtBytes(ctx context.Context, rawURL string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, fetchguard.ErrRefused
	}
	req.Header.Set("User-Agent", "Broadwave/0.1")
	res, err := fetchguard.Do(req, 12*time.Second)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("art returned %s", res.Status)
	}
	return io.ReadAll(io.LimitReader(res.Body, 4<<20))
}

func fetchArt(ctx context.Context, rawURL string, width int) ([]byte, string, int, int, error) {
	raw, err := getArtBytes(ctx, rawURL)
	if err != nil {
		return nil, "", 0, 0, err
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, "", 0, 0, err
	}
	if artTooLarge(cfg.Width, cfg.Height) {
		return nil, "", 0, 0, fmt.Errorf("this picture is too large")
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, "", 0, 0, err
	}
	fitted := fitWidth(img, width)
	var buf bytes.Buffer
	if hasAlpha(fitted) {
		if err := png.Encode(&buf, fitted); err != nil {
			return nil, "", 0, 0, err
		}
		return buf.Bytes(), "image/png", cfg.Width, cfg.Height, nil
	}
	if err := jpeg.Encode(&buf, fitted, &jpeg.Options{Quality: 80}); err != nil {
		return nil, "", 0, 0, err
	}
	return buf.Bytes(), "image/jpeg", cfg.Width, cfg.Height, nil
}

// A picture header can claim a huge size in a few bytes. Decoding that
// allocates width times height, so refuse it first.
func artTooLarge(w, h int) bool {
	const maxSide = 16384
	const maxPixels = 32 << 20
	if w < 1 || h < 1 || w > maxSide || h > maxSide {
		return true
	}
	return int64(w)*int64(h) > maxPixels
}

func fitWidth(src image.Image, maxW int) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= maxW || w < 1 || h < 1 {
		return src
	}
	dstH := h * maxW / w
	if dstH < 1 {
		dstH = 1
	}
	dst := image.NewRGBA(image.Rect(0, 0, maxW, dstH))
	for y := 0; y < dstH; y++ {
		sy0 := y * h / dstH
		sy1 := (y + 1) * h / dstH
		if sy1 <= sy0 {
			sy1 = sy0 + 1
		}
		for x := 0; x < maxW; x++ {
			sx0 := x * w / maxW
			sx1 := (x + 1) * w / maxW
			if sx1 <= sx0 {
				sx1 = sx0 + 1
			}
			var r, g, bl, a, n uint32
			for yy := sy0; yy < sy1; yy++ {
				for xx := sx0; xx < sx1; xx++ {
					pr, pg, pb, pa := src.At(b.Min.X+xx, b.Min.Y+yy).RGBA()
					r += pr
					g += pg
					bl += pb
					a += pa
					n++
				}
			}
			dst.SetRGBA(x, y, color.RGBA{uint8((r / n) >> 8), uint8((g / n) >> 8), uint8((bl / n) >> 8), uint8((a / n) >> 8)})
		}
	}
	return dst
}

func hasAlpha(img image.Image) bool {
	switch img.(type) {
	case *image.YCbCr, *image.Gray, *image.CMYK:
		return false
	}
	b := img.Bounds()
	points := []image.Point{
		b.Min,
		{X: b.Min.X + b.Dx()/2, Y: b.Min.Y + b.Dy()/2},
		{X: b.Max.X - 1, Y: b.Max.Y - 1},
	}
	for _, p := range points {
		_, _, _, a := img.At(p.X, p.Y).RGBA()
		if a < 0xff00 {
			return true
		}
	}
	return false
}

func writePlaceholder(w http.ResponseWriter, label string) {
	label = strings.TrimSpace(label)
	if label == "" {
		label = "Guide"
	}
	if len(label) > 28 {
		label = label[:28]
	}
	body := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1c2430"/><text x="160" y="96" text-anchor="middle" fill="#d7dee8" font-family="sans-serif" font-size="22">%s</text></svg>`, html.EscapeString(label))
	w.Header().Set("Content-Type", "image/svg+xml")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(body))
}

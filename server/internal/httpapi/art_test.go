package httpapi

import (
	"bytes"
	"context"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"broadwave/internal/hdhr"
	"broadwave/internal/live"
	"broadwave/internal/store"
)

func TestArtResizesAndFallsBack(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	if err := st.UpsertDevice(ctx, hdhr.Device{DeviceID: "D", FriendlyName: "DUO", BaseURL: "http://127.0.0.1", TunerCount: 1}, []hdhr.Channel{
		{GuideNumber: "4.1", GuideName: "KBWV"},
	}); err != nil {
		t.Fatal(err)
	}
	channels, err := st.Channels(ctx, false)
	if err != nil || len(channels) != 1 {
		t.Fatal(err, channels)
	}
	src := image.NewRGBA(image.Rect(0, 0, 80, 40))
	for y := 0; y < 40; y++ {
		for x := 0; x < 80; x++ {
			src.SetRGBA(x, y, color.RGBA{R: 200, G: 20, B: 20, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}
	imgSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(buf.Bytes())
	}))
	defer imgSrv.Close()
	if err := st.SetChannelArt(ctx, map[int64]string{channels[0].ID: imgSrv.URL + "/logo.png"}); err != nil {
		t.Fatal(err)
	}
	if err := st.ReplaceAirings(ctx, []store.Airing{{
		ChannelID: channels[0].ID, Title: "News", Category: "News", Start: time.Now(), End: time.Now().Add(time.Hour),
	}}); err != nil {
		t.Fatal(err)
	}
	h := (&Server{Store: st, Hub: &live.Hub{Dir: t.TempDir()}}).Handler()
	res := get(t, h, "/media/art/channel/"+strconv.FormatInt(channels[0].ID, 10)+"?w=40")
	if res.Code != 200 || res.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("%d %s", res.Code, res.Header().Get("Content-Type"))
	}
	got, _, err := image.Decode(res.Body)
	if err != nil || got.Bounds().Dx() != 40 {
		t.Fatal(err, got.Bounds())
	}
	channels, err = st.Channels(ctx, false)
	if err != nil || channels[0].ArtWidth != 80 || channels[0].ArtHeight != 40 {
		t.Fatalf("probed size %+v %v", channels, err)
	}
	airings, err := st.Airings(ctx, time.Now().Add(-time.Minute), time.Now().Add(2*time.Hour))
	if err != nil || len(airings) != 1 {
		t.Fatal(err, airings)
	}
	blank := get(t, h, "/media/art/airing/"+strconv.FormatInt(airings[0].ID, 10))
	if blank.Code != 200 || blank.Header().Get("Content-Type") != "image/svg+xml" || !bytes.Contains(blank.Body.Bytes(), []byte("News")) {
		t.Fatalf("%d %s %s", blank.Code, blank.Header().Get("Content-Type"), blank.Body.String())
	}
}

func TestFetchArtRefusesAHugeHeader(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 1, 1))
	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}
	raw := buf.Bytes()
	if len(raw) < 33 || string(raw[12:16]) != "IHDR" {
		t.Fatalf("png header %q", raw)
	}
	// 6000 by 6000 is past the pixel cap. A 4K backdrop is not.
	if artTooLarge(3840, 2160) || artTooLarge(5120, 2880) {
		t.Fatal("a 4K or 5K picture is refused")
	}
	binary.BigEndian.PutUint32(raw[16:20], 6000)
	binary.BigEndian.PutUint32(raw[20:24], 6000)
	binary.BigEndian.PutUint32(raw[29:33], crc32.ChecksumIEEE(raw[12:29]))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(raw)
	}))
	defer srv.Close()
	_, _, _, _, err := fetchArt(context.Background(), srv.URL+"/logo.png", 40)
	if err == nil || !strings.Contains(err.Error(), "too large") {
		t.Fatal(err)
	}
}

func TestAiringArtSharesFullWidthAcrossEpisodes(t *testing.T) {
	st := testStore(t)
	ctx := t.Context()
	if err := st.UpsertDevice(ctx, hdhr.Device{DeviceID: "D", FriendlyName: "DUO", BaseURL: "http://127.0.0.1", TunerCount: 1}, []hdhr.Channel{{GuideNumber: "4.1", GuideName: "KBWV"}}); err != nil {
		t.Fatal(err)
	}
	channels, err := st.Channels(ctx, false)
	if err != nil || len(channels) != 1 {
		t.Fatal(err)
	}
	var src bytes.Buffer
	if err := png.Encode(&src, image.NewRGBA(image.Rect(0, 0, 2048, 128))); err != nil {
		t.Fatal(err)
	}
	calls := 0
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { calls++; _, _ = w.Write(src.Bytes()) }))
	defer origin.Close()
	now := time.Now().UTC().Truncate(time.Minute)
	var rows []store.Airing
	for i := range 2 {
		start := now.Add(time.Duration(i) * time.Hour)
		rows = append(rows, store.Airing{ChannelID: channels[0].ID, Title: "Series", Episode: i + 1, ImageURL: origin.URL + "/show", Start: start, End: start.Add(time.Hour)})
	}
	if err := st.ReplaceAirings(ctx, rows); err != nil {
		t.Fatal(err)
	}
	h := (&Server{Store: st, Hub: &live.Hub{Dir: t.TempDir()}}).Handler()
	list := func() []store.Airing {
		saved, err := st.Airings(ctx, now, now.Add(3*time.Hour))
		if err != nil || len(saved) != 2 {
			t.Fatalf("list: %v, count %d", err, len(saved))
		}
		return saved
	}
	for _, a := range list() {
		res := get(t, h, "/media/art/airing/"+strconv.FormatInt(a.ID, 10)+"?w=2400")
		cfg, _, err := image.DecodeConfig(res.Body)
		if err != nil || cfg.Width != 1920 {
			t.Fatalf("got %d, %v", cfg.Width, err)
		}
	}
	for _, a := range list() {
		if a.ImageWidth != 2048 || a.ImageHeight != 128 {
			t.Fatalf("native dimensions lost on episode %d", a.Episode)
		}
	}
	if calls != 1 {
		t.Fatalf("expected one request, got %d", calls)
	}
}

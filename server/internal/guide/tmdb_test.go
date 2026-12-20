package guide

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"broadwave/internal/store"
)

func TestFillImagesUsesPoster(t *testing.T) {
	var sawKey bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("api_key") == "secret" {
			sawKey = true
		}
		if r.URL.Query().Get("query") != "Jeopardy!" {
			t.Errorf("query %s", r.URL.Query().Get("query"))
		}
		_, _ = w.Write([]byte(`{"results":[{"poster_path":"/other.jpg","media_type":"movie","title":"Jeopardy!"},{"poster_path":"/abc.jpg","media_type":"tv","name":"Jeopardy!"}]}`))
	}))
	defer srv.Close()
	rows := fillImages(t.Context(), srv.Client(), srv.URL, "secret", []store.Airing{
		{Title: "Jeopardy!", Category: "Game show"},
		{Title: "Jeopardy!", Category: "Game show"},
		{Title: "News", ImageURL: "http://already"},
	})
	if !sawKey || rows[0].ImageURL != "https://image.tmdb.org/t/p/w342/abc.jpg" || rows[1].ImageURL != rows[0].ImageURL {
		t.Fatalf("%+v", rows)
	}
	if rows[2].ImageURL != "http://already" {
		t.Fatal(rows[2].ImageURL)
	}
	if got := FillImages(t.Context(), "", rows); got[0].Title != "Jeopardy!" {
		t.Fatal("empty key should leave the rows alone")
	}
}

func TestPosterErrorOmitsTheKey(t *testing.T) {
	const key = "poster-fixture-key"
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	srv.Close()
	_, err := tmdbResults(t.Context(), srv.Client(), srv.URL, key, "News")
	if err == nil || strings.Contains(err.Error(), key) || strings.Contains(err.Error(), "api_key") || strings.Contains(err.Error(), srv.URL) {
		t.Fatal(err)
	}
}

func TestPosterIdentityAcrossLanguagesAndRemakes(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		_, _ = w.Write([]byte(`{"results":[{"media_type":"movie","title":"River","release_date":"1999-06-01","poster_path":"/old.jpg"},{"media_type":"movie","title":"River","release_date":"2017-02-11","poster_path":"/new.jpg","backdrop_path":"/land.jpg"},{"media_type":"tv","name":"River","poster_path":"/tv.jpg"},{"media_type":"tv","name":"Stars","original_name":"星","poster_path":"/stars.jpg"}]}`))
	}))
	defer srv.Close()
	rows := fillImages(t.Context(), srv.Client(), srv.URL, "test", []store.Airing{
		{Title: "River", Category: "Movie", OriginalAir: "2017"}, {Title: "River", Category: "Series", OriginalAir: "2020-10-01"},
		{Title: "River", Category: "Film"}, {Title: "星", Category: "ドラマ"},
		{Title: "Local news", Category: "Series, News"}, {Title: "Football", Live: true}, {Title: "Other", GameID: "123"}, {Title: "Tournament", Category: "Series, Deportes"},
		{Title: "Unlisted"},
	})
	for i, want := range []string{"/w1280/land.jpg", "/tv.jpg", "", "/stars.jpg", "", "", "", "", ""} {
		if (want == "" && rows[i].ImageURL != "") || !strings.HasSuffix(rows[i].ImageURL, want) {
			t.Errorf("row %d got %q", i, rows[i].ImageURL)
		}
	}
	if calls != 2 {
		t.Errorf("made %d searches", calls)
	}
}

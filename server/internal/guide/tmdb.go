package guide

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"broadwave/internal/fetchguard"
	"broadwave/internal/store"
)

// FillImages adds a poster address to airings that have none.
// An empty key skips the lookup. The key is not written to the log.
func FillImages(ctx context.Context, key string, rows []store.Airing) []store.Airing {
	return fillImages(ctx, fetchguard.Client(15*time.Second), "https://api.themoviedb.org/3", key, rows)
}

func fillImages(ctx context.Context, client *http.Client, base, key string, rows []store.Airing) []store.Airing {
	key = strings.TrimSpace(key)
	if key == "" || client == nil || len(rows) == 0 {
		return rows
	}
	found := map[string][]posterCandidate{}
	lookups := 0
	for i := range rows {
		if strings.TrimSpace(rows[i].ImageURL) != "" {
			continue
		}
		a := rows[i]
		if a.GameID != "" || a.Live || SportsCategory(a.Category) {
			continue
		}
		title := strings.TrimSpace(a.Title)
		kind := posterKind(a)
		if title == "" || kind == "" {
			continue
		}
		cacheKey := strings.ToLower(title)
		candidates, ok := found[cacheKey]
		if !ok {
			if lookups >= 20 {
				continue
			}
			lookups++
			result, err := tmdbResults(ctx, client, base, key, title)
			if err != nil {
				return rows
			}
			candidates = result
			found[cacheKey] = result
		}
		rows[i].ImageURL = choosePoster(a, kind, candidates)
	}
	return rows
}

type posterCandidate struct {
	Kind          string `json:"media_type"`
	Poster        string `json:"poster_path"`
	Backdrop      string `json:"backdrop_path"`
	Title         string `json:"title"`
	Name          string `json:"name"`
	OriginalTitle string `json:"original_title"`
	OriginalName  string `json:"original_name"`
	ReleaseDate   string `json:"release_date"`
	Adult         bool   `json:"adult"`
}

func posterKind(a store.Airing) string {
	kind := ""
	for _, v := range strings.Split(strings.ToLower(a.Category), ",") {
		switch strings.TrimSpace(v) {
		case "news", "current affairs", "noticias", "actualités", "nachrichten", "ニュース", "新闻", "اخبار", "новости", "weather", "paid programming":
			return ""
		case "movie", "movies", "film", "feature film", "película", "filme", "映画", "电影", "電影":
			kind = "movie"
		case "series", "serie", "série", "sitcom", "tv series", "game show", "drama series", "serial", "ドラマ", "电视剧":
			if kind == "" {
				kind = "tv"
			}
		}
	}
	if kind == "" && (a.SeriesID != "" || a.Episode > 0 || a.Season > 0) {
		return "tv"
	}
	return kind
}

// The first search result can be an actor, a different medium, or a remake.
// An episode date is not the year the series began.
func choosePoster(a store.Airing, kind string, results []posterCandidate) string {
	title := strings.TrimSpace(a.Title)
	chosen := ""
	matches := 0
	for _, c := range results {
		if c.Kind != kind || c.Adult {
			continue
		}
		name, original := c.Name, c.OriginalName
		if kind == "movie" {
			name, original = c.Title, c.OriginalTitle
			if len(a.OriginalAir) >= 4 && !strings.HasPrefix(c.ReleaseDate, a.OriginalAir[:4]) {
				continue
			}
		}
		if !strings.EqualFold(title, strings.TrimSpace(name)) && !strings.EqualFold(title, strings.TrimSpace(original)) {
			continue
		}
		matches++
		if picturePath(c.Backdrop) {
			chosen = "https://image.tmdb.org/t/p/w1280" + c.Backdrop
		} else if picturePath(c.Poster) {
			chosen = "https://image.tmdb.org/t/p/w342" + c.Poster
		}
	}
	if matches != 1 {
		return ""
	}
	return chosen
}

func picturePath(path string) bool {
	return len(path) > 1 && path[0] == '/' && !strings.ContainsAny(path[1:], "/?#") && path != "/." && path != "/.."
}

func tmdbResults(ctx context.Context, client *http.Client, base, key, title string) ([]posterCandidate, error) {
	u, err := url.Parse(strings.TrimRight(base, "/") + "/search/multi")
	if err != nil {
		return nil, err
	}
	q := u.Query()
	q.Set("query", title)
	q.Set("api_key", key)
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Broadwave/0.1")
	res, err := client.Do(req)
	if err != nil {
		return nil, dropPoster(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, errStatus(res.StatusCode)
	}
	var body struct {
		Results []posterCandidate `json:"results"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return nil, err
	}
	return body.Results, nil
}

// dropPoster removes the request address. The artwork URL carries the key.
func dropPoster(err error) error {
	var uerr *url.Error
	if errors.As(err, &uerr) && uerr.Err != nil {
		return uerr.Err
	}
	return err
}

type statusError int

func (e statusError) Error() string { return "artwork lookup failed" }

func errStatus(code int) error { return statusError(code) }

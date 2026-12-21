package httpapi

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCheckPublicRoute(t *testing.T) {
	for _, tc := range []struct {
		name           string
		status         int
		info, me, want string
	}{
		{"connected", 200, `{"id":"home"}`, `{"auth":"device"}`, "ready"},
		{"different home", 200, `{"id":"other"}`, "", "wrong_server"},
		{"login page", 200, "<html>", "", "wrong_server"},
		{"open proxy", 200, `{"id":"home"}`, `{"auth":"local-open"}`, "unprotected"},
		{"down", 502, "", "", "origin"},
		{"blocked", 403, "", "", "unreachable"},
		{"redirect", 302, "", "", "redirected"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			transport := roundTripFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.Host != "tv.example.org" || r.URL.Scheme != "https" || r.URL.RawQuery != "" || r.Header.Get("Cookie") != "" || r.Header.Get("Authorization") != "" {
					t.Fatalf("unexpected check at %s", r.URL)
				}
				body := tc.info
				if calls == 1 && r.URL.Path != "/api/v1/server" {
					t.Fatal(r.URL.Path)
				}
				if calls == 2 {
					if r.URL.Path != "/api/v1/clients/me" {
						t.Fatal(r.URL.Path)
					}
					body = tc.me
				}
				if calls > 2 {
					t.Fatal("followed a redirect")
				}
				return &http.Response{StatusCode: tc.status, Header: http.Header{"Location": {"https://another.example.org/"}}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
			})
			if got := checkPublicRoute(t.Context(), "https://tv.example.org", "home", transport); got != tc.want {
				t.Fatalf("got %q want %q", got, tc.want)
			}
		})
	}
}

func TestPublicCheckIsOnlyForHome(t *testing.T) {
	_, h := remoteServer(t)
	for _, away := range []bool{false, true} {
		r := httptest.NewRequest("POST", "http://localhost:8477/api/v1/remote/check", nil)
		r.RemoteAddr = "127.0.0.1:31751"
		if away {
			r.Header.Set("CF-Ray", "test")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if away && w.Code != 401 {
			t.Fatalf("outside got %d", w.Code)
		}
		if !away && (w.Code != 200 || jsonField(t, w.Body.Bytes(), "state") != "missing") {
			t.Fatalf("home got %d %s", w.Code, w.Body.String())
		}
	}
}

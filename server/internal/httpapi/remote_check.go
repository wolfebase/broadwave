package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"time"

	"broadwave/internal/fetchguard"
	"broadwave/internal/store"
)

// A connected cloudflared process alone says nothing about the public hostname,
// which upstream it routes to, or whether an unpaired viewer would get in.
func (s *Server) checkRemote(w http.ResponseWriter, r *http.Request) {
	if !s.homeOnly(w, r) {
		return
	}
	id, err := s.Store.Identity(r.Context(), DefaultServerName())
	if err != nil {
		writeError(w, err)
		return
	}
	base := s.remoteURL(r.Context())
	state := checkPublicRoute(r.Context(), base, id.ID, fetchguard.PublicTransport())
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]string{"remoteUrl": base, "state": state})
}

func checkPublicRoute(ctx context.Context, base, id string, transport http.RoundTripper) string {
	if base == "" {
		return "missing"
	}
	address, err := store.NormalizeRemoteURL(base)
	if err != nil {
		return "unreachable"
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	client := http.Client{Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	get := func(path string, out any) string {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, address+"/api/v1/"+path, nil)
		if err != nil {
			return "unreachable"
		}
		req.Header.Set("Cache-Control", "no-cache")
		resp, err := client.Do(req)
		if err != nil {
			return "unreachable"
		}
		defer resp.Body.Close()
		switch {
		case resp.StatusCode >= 300 && resp.StatusCode < 400:
			return "redirected"
		case resp.StatusCode == 502 || resp.StatusCode == 503 || resp.StatusCode == 504 || resp.StatusCode == 530:
			return "origin"
		case resp.StatusCode != 200:
			return "unreachable"
		}
		if json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(out) != nil {
			return "wrong_server"
		}
		return ""
	}
	var info struct{ ID string }
	if issue := get("server", &info); issue != "" {
		return issue
	}
	if info.ID == "" || info.ID != id {
		return "wrong_server"
	}
	var me struct{ Auth string }
	if issue := get("clients/me", &me); issue != "" {
		return issue
	}
	if me.Auth != "device" {
		return "unprotected"
	}
	return "ready"
}

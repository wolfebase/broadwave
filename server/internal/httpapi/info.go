package httpapi

import (
	"net/http"
	"os"
	"strings"
	"time"

	"broadwave/internal/dvr"
	"broadwave/internal/realtime"
	"broadwave/internal/region"
)

const apiVersion = 1

// minAppVersion is the oldest app this server supports. Clients compare their
// own version. A missing or older client is still served; this is not a 426.
const minAppVersion = "1.0"

func DefaultServerName() string {
	host, err := os.Hostname()
	if err != nil || host == "" {
		return "Broadwave"
	}
	host = strings.TrimSuffix(host, ".local")
	return "Broadwave on " + host
}

func (s *Server) serverInfo(w http.ResponseWriter, r *http.Request) {
	id, err := s.Store.Identity(r.Context(), DefaultServerName())
	if err != nil {
		writeError(w, err)
		return
	}
	// The tuners the planner counts on: a retired or quiet one is not offered
	// to the apps, which budget multiview by this number.
	tuners := 0
	if devices, err := s.Store.Devices(r.Context()); err == nil {
		for _, d := range devices {
			if d.TunerCount > 0 && !d.Retired {
				tuners = dvr.LiveTuners(devices, time.Now())
				break
			}
		}
	}
	encoder := ""
	if s.Hub != nil {
		encoder = s.Hub.Encoder
	}
	version := s.Version
	if version == "" {
		version = "dev"
	}
	body := map[string]any{
		"id":            id.ID,
		"name":          id.Name,
		"version":       version,
		"apiVersion":    apiVersion,
		"encoder":       encoder,
		"tunerCount":    tuners,
		"features":      s.features(),
		"minAppVersion": minAppVersion,
	}
	zone := s.zone()
	body["timeZone"] = zone.Name
	body["timeZoneValid"] = zone.Valid
	body["utcOffsetMinutes"] = zone.Offset
	body["country"] = region.CountryOf(zone.Name)
	if s.DiscoveryKey != "" {
		body["discoveryKey"] = s.DiscoveryKey
	}
	if s.Updates != nil {
		if notice := s.Updates.Visible(r.Context()); notice != nil {
			body["update"] = notice
		}
	}
	if s.Direct != nil {
		if u := s.Direct.URL(); u != "" {
			body["secureUrl"] = u
		}
	}
	if id := publishCastAppID(s.CastAppID); id != "" {
		body["castAppId"] = id
	}
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) renameServer(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(r, &body); err != nil {
		httpError(w, "invalid json", http.StatusBadRequest)
		return
	}
	if _, err := s.Store.Identity(r.Context(), DefaultServerName()); err != nil {
		writeError(w, err)
		return
	}
	if err := s.Store.RenameServer(r.Context(), body.Name); err != nil {
		httpError(w, err.Error(), http.StatusBadRequest)
		return
	}
	s.serverInfo(w, r)
}

// features lets clients light up UI only for what this server build supports.
func (s *Server) features() []string {
	return []string{"live", "renditions", "wholeHomeSync", "events", "dvr", "passes", "virtualChannels", "commercialDetection", "hdhrEmulation", "export", "devicePairing"}
}

// clock gives clients the server time (Unix ms) for a first offset estimate;
// the socket's clock messages refine it.
func (s *Server) clock(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]float64{"serverTime": float64(s.now().UnixNano()) / 1e6})
}

func (s *Server) now() time.Time {
	if s.Clock != nil {
		return s.Clock()
	}
	return time.Now()
}

// groups lists the watch-together groups and who is in each.
func (s *Server) groups(w http.ResponseWriter, r *http.Request) {
	list := []realtime.RoomState{}
	if s.Bus != nil {
		list = append(list, s.Bus.Groups()...)
	}
	writeJSON(w, http.StatusOK, map[string]any{"groups": list})
}

func (s *Server) socket(w http.ResponseWriter, r *http.Request) {
	if s.Bus == nil {
		httpError(w, "Live updates are not available.", http.StatusServiceUnavailable)
		return
	}
	// A page on another site could pause a group room through the socket.
	// -dev still allows the Vite origin, whose port is not this server's.
	if crossSite(r) && !(s.Dev && localDevOrigin(r.Header.Get("Origin"))) {
		httpError(w, "Live updates are only for this server's own pages and apps.", http.StatusForbidden)
		return
	}
	if dev, ok := clientFrom(r.Context()); ok {
		s.Bus.ServeDevice(w, r, dev.ID, func() bool {
			_, active, err := s.deviceByID(r, dev.ID)
			return err == nil && active
		})
		return
	}
	s.Bus.ServeHTTP(w, r)
}

// zone is the server's time zone; tests pin it with Zone.
func (s *Server) zone() region.Zone {
	if s.Zone != nil {
		return s.Zone()
	}
	return region.Local()
}

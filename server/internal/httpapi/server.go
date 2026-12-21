package httpapi

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"broadwave/internal/cloudflare"
	"broadwave/internal/discovery"
	"broadwave/internal/dvr"
	"broadwave/internal/guide"
	"broadwave/internal/hdhr"
	"broadwave/internal/live"
	"broadwave/internal/network"
	"broadwave/internal/realtime"
	"broadwave/internal/region"
	"broadwave/internal/source"
	"broadwave/internal/sports"
	"broadwave/internal/store"
	"broadwave/internal/update"
)

type Server struct {
	// scans holds the base URL of each tuner this server asked to scan until a status read sees it finish.
	scans    sync.Map
	artLoads sync.Map // one in-flight download per guide image and size
	// tickets are the watch requests a leaving page can stop by name.
	tickets ticketBook

	Store   *store.Store
	HDHR    *hdhr.Client
	Hub     *live.Hub
	Assets  fs.FS
	Dev     bool
	Version string
	// Zone is the server's time zone. Nil reads TZ and the host clock.
	Zone func() region.Zone
	// DiscoveryKey is the base64 Ed25519 public key for address follow. Empty omits it.
	DiscoveryKey string
	// CastAppID is the Google Cast application id from BROADWAVE_CAST_APP_ID.
	// Empty, or anything that is not 4 to 32 letters and digits, is omitted.
	CastAppID string
	Bus       *realtime.Bus
	Sports    sports.Provider
	// Clock is the server's idea of now. Tests set it; production leaves it nil.
	Clock    func() time.Time
	signalOn bool
	// Staging forces the tuner emulator off, so Your home must not offer a dead address.
	Staging bool
	// HomeScan replaces the network scan in tests.
	HomeScan func(ctx context.Context) []discovery.Found
	// HomeNets replaces the local subnets in tests.
	HomeNets func() []*net.IPNet
	// LookAt replaces the LAN probe in tests.
	LookAt func(ctx context.Context) []discovery.Found
	// FreeHosts replaces the LAN host list in tests. Nil uses the local subnets.
	FreeHosts func() []string
	// SetupBench and SetupSignal replace the encoder test and the antenna check in tests.
	SetupBench  func(ctx context.Context, ffmpeg, encoder string) (float64, error)
	SetupSignal func(ctx context.Context) (great, ok, weak, lost int, err error)
	// ScanWait is how long setup waits for a channel scan before stopping it.
	// Zero waits 40 seconds. Tests set a short wait.
	ScanWait time.Duration
	// GuidePull replaces the listings pull in tests. Nil calls RefreshGuide.
	// The public XMLTV host is not deterministic, and a failed pull can echo DeviceAuth.
	GuidePull func(ctx context.Context) (int, error)
	// SD replaces the Schedules Direct client in tests. Nil uses the public API.
	SD func(user, pass string) *guide.SD
	// CountFeeds replaces the hub's feed stats in tests. Nil reads the hub.
	CountFeeds func() []live.FeedStat
	// Updates is the daily release check. Nil leaves the server info without an update field.
	Updates *update.Checker
	// BackupDir is the catalog copy folder under the config directory.
	// Empty means the backup list is empty.
	BackupDir string
	// Hosts are public names the server answers to on its own port, such as a
	// reverse proxy's. An entry starting with a dot covers its subdomains.
	Hosts []string

	sportsMu  sync.Mutex
	sportsKey string
	sportsDB  *sports.Cache

	alertMu   sync.Mutex
	alertPrev map[string]sports.Game
	alertSent map[string]bool

	// guideMu lets one guide pull run at a time; guideKick is the pull
	// waiting after a listing source's settings changed.
	guideMu     sync.Mutex
	guideKickMu sync.Mutex
	guideKick   *time.Timer

	// dvbMu lets one DVB listing window fill the guide at a time.
	dvbMu sync.Mutex

	homeMu    sync.Mutex
	finishMu  sync.Mutex
	finishRun *finishStatus
	finishOn  bool
	homeAt    time.Time
	homeFound []discovery.Found
	arrivals  *discovery.Arrivals

	// seenAt limits last-seen writes to one a minute per device.
	seenMu sync.Mutex
	seenAt map[string]time.Time
	// pairHits and pairTokens stay in memory. A catalog backup must not
	// contain a live pairing token.
	pairMu     sync.Mutex
	pairHits   map[string][]time.Time
	pairTokens map[string]heldToken
	// revokeMu keeps two revokes from each passing the last-admin check.
	revokeMu sync.Mutex

	// Tunnel runs cloudflared for a saved token. Nil in tests.
	Tunnel Tunnel
	// Vault keeps the tunnel's token outside the catalog. Nil keeps it in
	// memory, for tests.
	Vault *cloudflare.Vault
	// Cloudflare is Sign in with Cloudflare. Nil makes one on first use.
	Cloudflare *cloudflare.Manager
	// Origin is where cloudflared on this machine reaches the server, such
	// as http://127.0.0.1:8477.
	Origin    string
	cfOnce    sync.Once
	vaultOnce sync.Once
	// Direct is the secure name on the home network. Nil in tests.
	Direct Direct
	// DirectOff says why Direct is nil, for Settings.
	DirectOff string
	remoteMu  sync.Mutex
	remoteVal string
	remoteAt  time.Time

	routes []string

	// bodies caches the encoded guide, channel, and schedule answers.
	bodies bodyCache
	// plan says when the cached schedule goes stale inside its minute.
	plan planEdge

	probeMu      sync.Mutex
	probing      map[int64]bool
	probeJobs    []probeJob
	probeRunning bool
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	api := func(pattern string, h http.HandlerFunc) {
		method, path, _ := strings.Cut(pattern, " ")
		s.routes = append(s.routes, pattern)
		mux.HandleFunc(method+" /api/v1"+path, h)
		mux.HandleFunc(method+" /api"+path, h)
	}
	api("GET /health", s.health)
	api("GET /server", s.serverInfo)
	api("PATCH /server", s.renameServer)
	api("GET /clock", s.clock)
	api("GET /diagnostics", s.diagnostics)
	api("GET /metrics", s.metrics)
	api("GET /runtime", s.runtime)
	api("GET /ws", s.socket)
	api("GET /groups", s.groups)
	api("GET /screens", s.screens)
	api("POST /screens/{id}/watch", s.screenWatch)
	api("POST /screens/{id}/remote", s.screenRemote)
	api("GET /profile", s.profile)
	api("GET /devices", s.devices)
	api("DELETE /devices/{id}", s.removeDevice)
	api("PATCH /devices/{id}", s.patchDevice)
	api("GET /devices/health", s.deviceHealth)
	api("POST /devices/{id}/scan", s.startScan)
	api("GET /devices/{id}/scan", s.scanStatus)
	api("GET /home", s.home)
	api("GET /now", s.nowNext)
	api("POST /sources/discover", s.discover)
	api("POST /sources/look", s.look)
	api("GET /sources/free", s.freeSources)
	api("POST /sources/free", s.freeSources)
	api("GET /sources", s.listSources)
	api("POST /sources", s.addSource)
	api("GET /channels", s.channels)
	api("POST /channels/star", s.starNetworks)
	api("GET /affiliations", s.affiliations)
	api("PATCH /channels/{id}", s.patchChannel)
	api("GET /frames", s.frames)
	api("GET /channels/{id}/frame", s.frame)
	api("GET /settings", s.getSettings)
	api("PUT /settings", s.putSettings)
	api("GET /playback", s.playback)
	api("GET /channels/{id}/reception", s.reception)
	api("POST /pair", s.startPair)
	api("POST /pair/code", s.createPairCode)
	api("POST /pair/approve", s.approvePair)
	api("POST /pair/claim", s.claimPair)
	api("GET /pair/{id}", s.pollPair)
	api("GET /clients", s.listClients)
	api("GET /clients/me", s.clientMe)
	api("DELETE /clients/{id}", s.revokeClient)
	api("GET /remote", s.remoteStatus)
	api("POST /remote/check", s.checkRemote)
	api("GET /remote/cloudflare", s.cloudflareStatus)
	api("DELETE /remote/cloudflare", s.cloudflareRemove)
	api("POST /remote/cloudflare/login", s.cloudflareLogin)
	api("DELETE /remote/cloudflare/login", s.cloudflareCancel)
	api("POST /remote/cloudflare/setup", s.cloudflareSetup)
	api("GET /direct", s.directStatus)
	api("PUT /direct", s.putDirect)
	api("POST /media/link", s.mediaLink)
	api("GET /invites", s.listInvites)
	api("POST /invites", s.createInvite)
	api("DELETE /invites/{id}", s.deleteInvite)
	api("POST /setup/finish", s.postSetupFinish)
	api("GET /setup/finish", s.getSetupFinish)
	api("POST /watch", s.watch)
	api("POST /multiview/plan", s.multiviewPlan)
	api("POST /mosaic", s.watchMosaic)
	api("POST /mosaic/{key}/stop", s.releaseMosaic)
	api("POST /watch/{id}/stop", s.release)
	api("POST /watch/{id}/warm", s.warm)
	api("GET /tuners", s.tuners)
	api("GET /signals", s.signals)
	api("POST /signals/check", s.checkSignals)
	api("POST /recordings", s.startRecording)
	api("POST /recordings/nfo", s.writeNFOs)
	api("POST /recordings/import", s.importFound)
	api("POST /recordings/{id}/stop", s.stopRecording)
	api("GET /recordings", s.recordings)
	api("DELETE /recordings/{id}", s.deleteRecording)
	api("GET /recordings/{id}/file", s.downloadRecording)
	api("GET /recordings/{id}/still", s.recordingStill)
	api("GET /airings", s.airings)
	api("GET /schedule", s.schedule)
	api("POST /schedule/skip", s.skipAiring)
	api("POST /schedule/unskip", s.unskipAiring)
	api("POST /schedule/fix", s.fixSchedule)
	api("GET /events", s.events)
	api("POST /guide/refresh", s.refreshGuide)
	api("GET /guide/sources", s.getGuideSources)
	api("POST /guide/sd/lineups", s.sdLineups)
	api("POST /guide/sd", s.useSDLineup)
	api("POST /guide/xmltv", s.useXMLTV)
	api("GET /search", s.search)
	api("GET /sports/scoreboard", s.scoreboard)
	api("GET /teams", s.teams)
	api("PUT /teams", s.teams)
	api("DELETE /teams/{id}", s.unfollowTeam)
	api("GET /passes", s.passes)
	api("POST /passes", s.addPass)
	api("PUT /passes/order", s.orderPasses)
	api("POST /passes/preview", s.previewPass)
	api("PATCH /passes/{id}", s.updatePass)
	api("DELETE /passes/{id}", s.deletePass)
	api("POST /recordings/{id}/play", s.playRecording)
	api("PUT /recordings/{id}/progress", s.saveProgress)
	api("PUT /recordings/{id}/watched", s.setWatched)
	api("PUT /recordings/{id}/keep", s.setKeep)
	api("POST /recordings/{id}/move", s.moveRecording)
	api("GET /recordings/{id}/markers", s.markers)
	api("GET /recordings/{id}/again", s.recordAgain)
	api("POST /recordings/{id}/markers", s.addMarker)
	api("DELETE /markers/{id}", s.deleteMarker)
	api("POST /recordings/{id}/detect", s.detectBreaks)
	api("GET /virtuals", s.virtuals)
	api("POST /virtuals", s.createVirtual)
	api("PATCH /virtuals/{id}", s.updateVirtual)
	api("GET /virtuals/schedule", s.virtualSchedule)
	api("POST /virtuals/{id}/play", s.playVirtual)
	api("GET /storage", s.storage)
	api("GET /storage/shows", s.storageShows)
	api("GET /storage/plan", s.storagePlan)
	api("GET /backup", s.backup)
	api("POST /backup", s.restore)
	api("GET /backups", s.listBackups)
	api("GET /backups/{name}", s.downloadSavedBackup)
	api("POST /backups/{name}/restore", s.restoreSavedBackup)
	api("GET /support", s.support)
	mux.HandleFunc("GET /export/lineup.m3u", s.exportLineup)
	mux.HandleFunc("GET /export/guide.xml", s.exportGuide)
	mux.HandleFunc("GET /export/stream/{id}", s.exportStream)
	mux.HandleFunc("GET /export/mosaic/{key}", s.exportMosaic)
	mux.HandleFunc("GET /media/live/", s.media)
	mux.HandleFunc("GET /media/mosaic/{key}/{name}", s.mosaicMedia)
	mux.HandleFunc("GET /media/file/", s.fileMedia)
	mux.HandleFunc("GET /media/poster/{id}", s.poster)
	mux.HandleFunc("GET /media/art/{kind}/{id}", s.art)
	// /cast is the receiver page. /cast/receiver.js is a built asset and falls through to ui.
	mux.HandleFunc("GET /cast", s.castPage)
	mux.HandleFunc("GET /", s.ui)
	// An API path nothing serves is a JSON 404, not the web app's page: a
	// client parsing the error envelope got HTML and a 200.
	for _, method := range []string{"GET", "POST", "PUT", "PATCH", "DELETE"} {
		mux.HandleFunc(method+" /api/", func(w http.ResponseWriter, r *http.Request) {
			httpError(w, "No such API path.", http.StatusNotFound)
		})
	}
	var handler http.Handler
	if s.Dev {
		handler = s.withDevCORS(s.withDeviceAuth(mux))
	} else {
		// The LAN API has no sign-in until device sign-in is turned on, so a page
		// on another site must not be able to post to it: a restore from any tab
		// would replace the catalog. The apps and curl send no Origin and pass.
		handler = s.withDeviceAuth(http.NewCrossOriginProtection().Handler(mux))
	}
	return withBrowserHeaders(s.withHostCheck(handler))
}

// withBrowserHeaders stops a response from being sniffed into a page. Framing
// stays allowed: people put the web app in a home dashboard.
func withBrowserHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "service": "broadwave"})
}

func (s *Server) profile(w http.ResponseWriter, r *http.Request) {
	auth := "local-open"
	note := "A password is required before this server is opened beyond your home network. That arrives with accounts."
	if on, err := s.deviceAuthOn(r.Context()); err == nil && (on || s.isRemote(r)) {
		auth = "device"
		note = "Devices sign in with a pairing code."
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":   1,
		"name": "Home",
		"auth": auth,
		"note": note,
	})
}

func (s *Server) devices(w http.ResponseWriter, r *http.Request) {
	devices, err := s.Store.Devices(r.Context())
	if err != nil {
		writeError(w, err)
		return
	}
	if devices == nil {
		devices = []store.Device{}
	}
	type noted struct {
		store.Device
		Note    string `json:"note,omitempty"`
		Offline bool   `json:"offline"`
	}
	now := s.now()
	out := make([]noted, 0, len(devices))
	for _, device := range redactDevices(devices) {
		out = append(out, noted{
			Device: device,
			Note:   hdhr.ModelNote(device.ModelNumber),
			// A retired tuner is away on purpose: no "stopped answering".
			Offline: !device.Retired && deviceOffline(device, now),
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"devices": out})
}

// Discovery refreshes lastSeen every 5 minutes (cmd/broadwave ticker).
// Three missed rounds means the tuner has stopped answering.
func deviceOffline(d store.Device, now time.Time) bool {
	return dvr.DeviceOffline(d, now)
}

func (s *Server) removeDevice(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if s.Hub != nil && s.Hub.StreamsInUse(id) > 0 {
		apiError(w, http.StatusConflict, "device_busy", "Something is playing or recording from it. Stop that first.", nil)
		return
	}
	if err := s.Store.RemoveDevice(r.Context(), id); err != nil {
		if errors.Is(err, store.ErrNoDevice) {
			apiError(w, http.StatusNotFound, "not_found", "That device is not in the list.", nil)
			return
		}
		writeError(w, err)
		return
	}
	slog.Info("removed device", "device", id)
	s.devices(w, r)
}

// patchDevice retires a tuner the owner took away on purpose, or brings it
// back. A retired tuner keeps its channels and recordings, counts toward no
// recording plan, and raises no "stopped answering" note. When it answers
// discovery again the mark clears by itself.
func (s *Server) patchDevice(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Retired *bool `json:"retired"`
	}
	if err := decodeJSON(r, &body); err != nil || body.Retired == nil {
		httpError(w, "Send retired as true or false.", http.StatusBadRequest)
		return
	}
	if err := s.Store.SetDeviceRetired(r.Context(), r.PathValue("id"), *body.Retired); err != nil {
		if errors.Is(err, store.ErrNoDevice) {
			apiError(w, http.StatusNotFound, "not_found", "That device is not in the list.", nil)
			return
		}
		writeError(w, err)
		return
	}
	s.devices(w, r)
}

func (s *Server) deviceBase(r *http.Request) (string, error) {
	id := r.PathValue("id")
	devices, err := s.Store.Devices(r.Context())
	if err != nil {
		return "", err
	}
	for _, device := range devices {
		if device.DeviceID == id && device.BaseURL != "" {
			return device.BaseURL, nil
		}
	}
	return "", fmt.Errorf("no tuner named %s", id)
}

func (s *Server) startScan(w http.ResponseWriter, r *http.Request) {
	base, err := s.deviceBase(r)
	if err != nil {
		httpError(w, "That tuner is not in the lineup.", http.StatusNotFound)
		return
	}
	client := s.HDHR
	if client == nil {
		client = &hdhr.Client{}
	}
	if err := client.StartScan(r.Context(), base); err != nil {
		writeError(w, err)
		return
	}
	s.scans.Store(base, true)
	writeJSON(w, http.StatusOK, map[string]any{"scanning": true})
}

func (s *Server) scanStatus(w http.ResponseWriter, r *http.Request) {
	base, err := s.deviceBase(r)
	if err != nil {
		httpError(w, "That tuner is not in the lineup.", http.StatusNotFound)
		return
	}
	client := s.HDHR
	if client == nil {
		client = &hdhr.Client{}
	}
	prog, err := client.ScanProgress(r.Context(), base)
	if err != nil {
		writeError(w, err)
		return
	}
	if _, started := s.scans.Load(base); started && !prog.Scan {
		s.scans.Delete(base)
		// A finished scan changes the tuner's lineup; read it now rather than on the next discovery pass.
		host := base
		if u, err := url.Parse(base); err == nil && u.Host != "" {
			host = u.Host
		}
		if _, err := source.Sync(r.Context(), s.Store, client, host); err != nil {
			slog.Error(fmt.Sprintf("scan: lineup: %v", err))
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"scanning": prog.Scan, "found": prog.Found, "progress": prog.Progress})
}

func (s *Server) discover(w http.ResponseWriter, r *http.Request) {
	if !jsonRequest(r) {
		httpError(w, "Send the address as JSON.", http.StatusUnsupportedMediaType)
		return
	}
	var body struct {
		IP string `json:"ip"`
	}
	if r.Body != nil {
		dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
		if err := dec.Decode(&body); err != nil && !errors.Is(err, io.EOF) {
			httpError(w, "invalid json", http.StatusBadRequest)
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	n, err := source.Sync(ctx, s.Store, s.HDHR, body.IP)
	if err != nil {
		writeError(w, err)
		return
	}
	devices, err := s.Store.Devices(ctx)
	if err != nil {
		writeError(w, err)
		return
	}
	if devices == nil {
		devices = []store.Device{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"devices": redactDevices(devices), "found": n})
}

func (s *Server) look(w http.ResponseWriter, r *http.Request) {
	if discovery.Quiet() {
		writeJSON(w, http.StatusOK, map[string]any{"found": []discovery.Found{}})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	var found []discovery.Found
	if s.LookAt != nil {
		found = s.LookAt(ctx)
	} else {
		found = discovery.Look(ctx, discovery.LocalHosts())
		browseCtx, stopBrowse := context.WithTimeout(ctx, 2*time.Second)
		for _, service := range []string{"_channels_dvr._tcp", "_htsp._tcp"} {
			extra, _ := discovery.Browse(browseCtx, service)
			found = append(found, extra...)
		}
		stopBrowse()
		if len(found) == 0 {
			found = discovery.ConfirmCloud(ctx)
		}
	}
	if found == nil {
		found = []discovery.Found{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"found": found})
}

func (s *Server) channels(w http.ResponseWriter, r *http.Request) {
	guideOnly := r.URL.Query().Get("guide") == "1"
	// Which twin shows depends on the tuners still answering, so the answer
	// also turns over each minute.
	key := s.versionKey(r.Context(), fmt.Sprintf("channels|%v|%s", guideOnly, s.now().Truncate(time.Minute).Format(time.RFC3339)), "channels", "guide")
	s.serveCached(w, r, key, func(ctx context.Context) (any, error) {
		channels, err := s.Store.Channels(ctx, guideOnly)
		if err != nil {
			return nil, err
		}
		if channels == nil {
			channels = []store.Channel{}
		}
		return map[string]any{
			"channels": withNetworks(channels),
			"listings": "empty",
			"message":  "Listings turn on when you add an XMLTV file. Live picture arrives with the player.",
		}, nil
	})
}

func (s *Server) affiliations(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"calls": network.Calls()})
}

func (s *Server) starNetworks(w http.ResponseWriter, r *http.Request) {
	starred, err := s.starBigFour(r.Context())
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"starred": starred})
}

// withNetworks fills a blank network from the station name, then the call-sign table.
// A value already stored from a guide is kept.
func withNetworks(channels []store.Channel) []store.Channel {
	for i := range channels {
		if channels[i].Network != "" {
			continue
		}
		names := []string{channels[i].GuideName}
		if channels[i].DisplayName != "" && channels[i].DisplayName != channels[i].GuideName {
			names = append(names, channels[i].DisplayName)
		}
		channels[i].Network = network.Of(names)
	}
	return channels
}

func (s *Server) patchChannel(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid channel", http.StatusBadRequest)
		return
	}
	var body struct {
		Favorite     *bool   `json:"favorite"`
		Enabled      *bool   `json:"enabled"`
		Hidden       *bool   `json:"hidden"`
		CustomName   *string `json:"customName"`
		CustomNumber *string `json:"customNumber"`
		GuideKey     *string `json:"guideKey"`
		TwinChoice   *string `json:"twinChoice"`
		SoundSwapped *bool   `json:"soundSwapped"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		httpError(w, "invalid json", http.StatusBadRequest)
		return
	}
	if body.TwinChoice != nil {
		err := s.Store.SetTwinChoice(r.Context(), id, *body.TwinChoice)
		if errors.Is(err, store.ErrNoTwin) {
			httpError(w, err.Error(), http.StatusConflict)
			return
		}
		if errors.Is(err, store.ErrTwinChoice) {
			httpError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err != nil {
			writeError(w, err)
			return
		}
	}
	patch := store.ChannelPatch{
		Favorite: body.Favorite, Enabled: body.Enabled, Hidden: body.Hidden,
		CustomName: body.CustomName, CustomNumber: body.CustomNumber, GuideKey: body.GuideKey,
		SoundSwapped: body.SoundSwapped,
	}
	var ch store.Channel
	if body.TwinChoice != nil && patch == (store.ChannelPatch{}) {
		ch, err = s.Store.Channel(r.Context(), id)
	} else {
		ch, err = s.Store.PatchChannel(r.Context(), id, patch)
	}
	if errors.Is(err, sql.ErrNoRows) {
		httpError(w, "channel not found", http.StatusNotFound)
		return
	}
	if err != nil {
		writeError(w, err)
		return
	}
	// A tune that is up plays the choice now, not on the next watch.
	if body.SoundSwapped != nil && s.Hub != nil {
		s.Hub.ApplySound(id, *body.SoundSwapped, live.SoundCheckedByHand, time.Now())
	}
	writeJSON(w, http.StatusOK, withNetworks([]store.Channel{ch})[0])
}

func (s *Server) playback(w http.ResponseWriter, r *http.Request) {
	values, err := s.settingsValues(r)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"pictureMode": values["pictureMode"],
		"autoplay":    values["autoplay"],
		"layout":      values["layout"],
	})
}

func (s *Server) getSettings(w http.ResponseWriter, r *http.Request) {
	values, err := s.settingsValues(r)
	if err != nil {
		writeError(w, err)
		return
	}
	writeCachedJSON(w, r, values)
}

func (s *Server) settingsValues(r *http.Request) (map[string]string, error) {
	values, err := s.Store.Settings(r.Context())
	if err != nil {
		return nil, err
	}
	if values["layout"] == "" {
		values["layout"] = "auto"
	}
	delete(values, "recordingsPath")
	delete(values, store.SettingGuideSources)
	if values["profile"] != "transparent" && values["profile"] != "balanced" && values["profile"] != "saver" {
		values["profile"] = "transparent"
	}
	if values["audio"] != "stereo" && values["audio"] != "surround" {
		values["audio"] = "stereo"
	}
	if strings.TrimSpace(values["watermarkGB"]) == "" {
		values["watermarkGB"] = "10"
	}
	if strings.TrimSpace(values["bufferMinutes"]) == "" {
		values["bufferMinutes"] = "60"
	}
	if values["writeNfo"] != "1" {
		values["writeNfo"] = "0"
	}
	values["deleteWatchedDays"] = strconv.Itoa(dvr.WatchedDays(values["deleteWatchedDays"]))
	if values["makeRoom"] != "1" {
		values["makeRoom"] = "0"
	}
	if values["protectFavorites"] != "1" {
		values["protectFavorites"] = "0"
	}
	if values["folderLayout"] != "flat" {
		values["folderLayout"] = "shows"
	}
	if values["gameAlerts"] != "teams" && values["gameAlerts"] != "off" {
		values["gameAlerts"] = "all"
	}
	if values["pictureMode"] == "" {
		values["pictureMode"] = "broadcast"
	}
	if values["autoplay"] != "0" && values["autoplay"] != "1" {
		values["autoplay"] = "1"
	}
	if values["hdhrEmulate"] != "0" && values["hdhrEmulate"] != "1" {
		values["hdhrEmulate"] = "0"
	}
	if values[store.SettingDeviceAuth] != "1" {
		values[store.SettingDeviceAuth] = "0"
	}
	if values["hideScores"] == "" {
		values["hideScores"] = "0"
	}
	if values["adaptive"] != "1" {
		values["adaptive"] = "0"
	}
	if values["liveScores"] == "" {
		values["liveScores"] = "1"
	}
	if strings.TrimSpace(values["sdPassword"]) != "" {
		values["sdPasswordSet"] = "1"
	} else {
		values["sdPasswordSet"] = "0"
	}
	delete(values, "sdPassword")
	if v := strings.TrimSpace(values["guideUrl"]); v != "" {
		values["guideUrl"] = redactURL(v)
	}
	if strings.TrimSpace(values["tmdbKey"]) != "" {
		values["tmdbKeySet"] = "1"
	} else {
		values["tmdbKeySet"] = "0"
	}
	delete(values, "tmdbKey")
	if strings.TrimSpace(values["sportsdbKey"]) != "" {
		values["sportsdbKeySet"] = "1"
	} else {
		values["sportsdbKeySet"] = "0"
	}
	delete(values, "sportsdbKey")
	values["tunnelTokenSet"] = "0"
	if saved, err := s.vault().Load(); err == nil && saved.Token != "" {
		values["tunnelTokenSet"] = "1"
	}
	delete(values, store.SettingTunnelToken)
	delete(values, store.SettingUpdateVersion)
	delete(values, store.SettingUpdateNotesURL)
	delete(values, store.SettingUpdateMessage)
	delete(values, store.SettingUpdateChecked)
	needs, err := s.Store.ApplySetupDefault(r.Context(), s.now())
	if err != nil {
		return nil, err
	}
	if values["setupComplete"] != "" && values["setupComplete"] != "0" && values["setupComplete"] != "1" {
		values["setupComplete"] = "0"
	}
	if needs {
		values["needsSetup"] = "1"
	} else {
		values["needsSetup"] = "0"
		values["setupComplete"] = "1"
	}
	delete(values, "deviceToken")
	// A cleared failure is stored as an empty string. That is not a time.
	if _, err := time.Parse(time.RFC3339, values["lastGuideErrorAt"]); err != nil {
		delete(values, "lastGuideErrorAt")
	}
	return values, nil
}

func (s *Server) putSettings(w http.ResponseWriter, r *http.Request) {
	var body map[string]string
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		httpError(w, "invalid json", http.StatusBadRequest)
		return
	}
	prev, err := s.Store.Settings(r.Context())
	if err != nil {
		writeError(w, err)
		return
	}
	wasOn := prev[store.SettingDeviceAuth] == "1"
	if raw, ok := body["exportMosaics"]; ok {
		list, err := mosaicList(raw)
		if err != nil {
			httpError(w, err.Error(), http.StatusBadRequest)
			return
		}
		body["exportMosaics"] = list
	}
	if submitted, ok := body["guideUrl"]; ok {
		stored, err := s.Store.Settings(r.Context())
		if err != nil {
			writeError(w, err)
			return
		}
		// The settings page sends back the address it was shown. That copy
		// has the password removed, so saving it must not replace the stored one.
		if submitted == redactURL(stored["guideUrl"]) {
			delete(body, "guideUrl")
		}
	}
	// The token goes to the secrets file, never the catalog.
	rawToken, tokenSent := body[store.SettingTunnelToken]
	delete(body, store.SettingTunnelToken)
	if tokenSent {
		if _, err := store.CleanTunnelToken(rawToken); err != nil {
			httpError(w, err.Error(), http.StatusBadRequest)
			return
		}
	}
	var minted string
	turningOn := body[store.SettingDeviceAuth] == "1" && !wasOn
	alreadyAdmin := false
	if dev, ok := clientFrom(r.Context()); ok && store.ScopeAllows(dev.Scopes, store.ScopeAdmin) {
		alreadyAdmin = true
	}
	if turningOn && !alreadyAdmin {
		// The setting and the token commit together. A failed mint leaves sign-in off.
		minted, err = s.Store.EnableDeviceAuth(r.Context(), body, s.now())
		if err != nil {
			httpError(w, err.Error(), http.StatusBadRequest)
			return
		}
	} else if err := s.Store.PutSettings(r.Context(), body); err != nil {
		httpError(w, err.Error(), http.StatusBadRequest)
		return
	}
	if tokenSent {
		if err := s.savePastedToken(rawToken); err != nil {
			writeError(w, err)
			return
		}
	}
	_, addressSent := body[store.SettingRemoteURL]
	if tokenSent || addressSent {
		s.forgetRemote()
		s.applyTunnel(r.Context())
		s.RemoteChanged()
	}
	// A listing source that was set up or changed is pulled now, not tomorrow.
	for _, key := range []string{"sdUser", "sdPassword", "sdLineup", "guideUrl"} {
		if _, ok := body[key]; ok {
			s.kickGuide()
			break
		}
	}
	// Turning the check back on looks now. A check that already ran today is reused.
	if body["checkUpdates"] == "1" && s.Updates != nil {
		_, _ = s.Updates.Check(r.Context())
	}
	// Turning sidecars on writes them for the recordings already finished.
	if body["writeNfo"] == "1" && s.Hub != nil && s.Hub.Dir != "" {
		go func() {
			if _, err := s.refreshNFOs(context.WithoutCancel(r.Context())); err != nil {
				slog.Error(fmt.Sprintf("nfo: %v", err))
			}
		}()
	}
	if minted == "" {
		s.getSettings(w, r)
		return
	}
	values, err := s.settingsValues(r)
	if err != nil {
		writeError(w, err)
		return
	}
	values["deviceToken"] = minted
	setDeviceCookie(w, r, minted)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, values)
}

func (s *Server) ui(w http.ResponseWriter, r *http.Request) {
	if s.Assets == nil {
		httpError(w, "site is not built", http.StatusNotFound)
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/")
	if path == "" {
		path = "index.html"
	}
	// Bundles are content-hashed, so they never change; the page that names them always can.
	if strings.HasPrefix(path, "assets/") {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	// The mime table has no .webmanifest, and sniffing the JSON yields text/plain.
	if strings.HasSuffix(path, ".webmanifest") {
		w.Header().Set("Content-Type", "application/manifest+json")
	}
	if serveFile(w, r, s.Assets, path) {
		return
	}
	if strings.Contains(path, ".") {
		// A missing bundle must not keep the immutable header set above.
		// The browser would replay that 404 for a year.
		w.Header().Set("Cache-Control", "no-store")
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	if !serveFile(w, r, s.Assets, "index.html") {
		http.NotFound(w, r)
	}
}

func serveFile(w http.ResponseWriter, r *http.Request, assets fs.FS, path string) bool {
	if enc, ext := compressedEncoding(r); ext != "" {
		if body, err := fs.ReadFile(assets, path+"."+ext); err == nil {
			w.Header().Set("Content-Encoding", enc)
			w.Header().Set("Vary", "Accept-Encoding")
			w.Header().Set("Content-Type", contentType(path))
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(body)
			return true
		}
	}
	f, err := assets.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	stat, err := f.Stat()
	if err != nil || stat.IsDir() {
		return false
	}
	if rs, ok := f.(io.ReadSeeker); ok {
		http.ServeContent(w, r, path, stat.ModTime(), rs)
		return true
	}
	body, err := io.ReadAll(f)
	if err != nil {
		return false
	}
	http.ServeContent(w, r, path, stat.ModTime(), bytes.NewReader(body))
	return true
}

// compressedEncoding prefers brotli, then gzip, when the browser accepts it.
func compressedEncoding(r *http.Request) (encoding, ext string) {
	ae := r.Header.Get("Accept-Encoding")
	if strings.Contains(ae, "br") {
		return "br", "br"
	}
	if strings.Contains(ae, "gzip") {
		return "gzip", "gz"
	}
	return "", ""
}

func contentType(path string) string {
	switch {
	case strings.HasSuffix(path, ".js"):
		return "text/javascript; charset=utf-8"
	case strings.HasSuffix(path, ".css"):
		return "text/css; charset=utf-8"
	case strings.HasSuffix(path, ".html"):
		return "text/html; charset=utf-8"
	case strings.HasSuffix(path, ".svg"):
		return "image/svg+xml"
	case strings.HasSuffix(path, ".json"):
		return "application/json"
	case strings.HasSuffix(path, ".webmanifest"):
		return "application/manifest+json"
	case strings.HasSuffix(path, ".woff2"):
		return "font/woff2"
	default:
		return "application/octet-stream"
	}
}

func (s *Server) withDevCORS(next http.Handler) http.Handler {
	if !s.Dev {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if localDevOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, If-None-Match, Authorization")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Expose-Headers", "ETag")
			w.Header().Set("Vary", "Origin")
		}
		// CORS headers do not stop the request. A page on another site must
		// not post here just because -dev is on. The Vite origin is allowed.
		if r.Method == http.MethodOptions {
			if !localDevOrigin(origin) {
				http.Error(w, "cross-origin request", http.StatusForbidden)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if devCrossSite(r) {
			http.Error(w, "cross-origin request", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// devCrossSite is the dev-server form of the production cross-origin check.
// Safe methods stay open. A localhost origin is the Vite dev server.
func devCrossSite(r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return false
	}
	if localDevOrigin(r.Header.Get("Origin")) {
		return false
	}
	return crossSite(r)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	body, err := marshalJSON(v)
	if err != nil {
		http.Error(w, "json", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// writeCachedJSON sets an ETag and gzips when the client accepts it.
// A matching If-None-Match returns 304. The tag is the body, so gzip and plain share it.
func writeCachedJSON(w http.ResponseWriter, r *http.Request, v any) {
	entry, err := encodeBody(v)
	if err != nil {
		http.Error(w, "json", http.StatusInternalServerError)
		return
	}
	writeEntry(w, r, entry)
}

func marshalJSON(v any) ([]byte, error) {
	body, err := json.Marshal(v)
	if err != nil {
		return nil, err
	}
	return append(body, '\n'), nil
}

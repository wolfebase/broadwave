package httpapi

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"broadwave/internal/disk"
	"broadwave/internal/hdhr"
	"broadwave/internal/live"
	"broadwave/internal/network"
	"broadwave/internal/region"
	"broadwave/internal/source"
	"broadwave/internal/store"
)

type finishStep struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	State  string `json:"state"`
	Detail string `json:"detail"`
}

type finishStatus struct {
	Running   bool         `json:"running"`
	Ready     string       `json:"ready,omitempty"`
	ChannelID int64        `json:"channelId,omitempty"`
	Steps     []finishStep `json:"steps"`
	// NeedsGuide is a setup that ended with no listings; the Ready step
	// offers Schedules Direct or an XMLTV link.
	NeedsGuide bool `json:"needsGuide,omitempty"`
	// TimeZone is the zone the server reads listing days and recording times
	// in; the Ready step compares it with the browser's.
	TimeZone  string `json:"timeZone"`
	UTCOffset int    `json:"utcOffset"`
}

func (st finishStatus) clone() finishStatus {
	out := st
	out.TimeZone, out.UTCOffset = serverZone(time.Now())
	out.Steps = append([]finishStep(nil), st.Steps...)
	return out
}

func newFinishStatus() finishStatus {
	return finishStatus{
		Running: true,
		Steps: []finishStep{
			{ID: "scan", Title: "Channels", State: "waiting"},
			{ID: "guide", Title: "Guide", State: "waiting"},
			{ID: "folder", Title: "Recordings", State: "waiting"},
			{ID: "favorites", Title: "Favorites", State: "waiting"},
			{ID: "encoder", Title: "Picture", State: "waiting"},
			{ID: "signal", Title: "Signal", State: "waiting"},
		},
	}
}

func (s *Server) postSetupFinish(w http.ResponseWriter, r *http.Request) {
	if !jsonRequest(r) {
		httpError(w, "Send setup as JSON.", http.StatusUnsupportedMediaType)
		return
	}
	s.finishMu.Lock()
	if s.finishOn {
		snap := s.finishRun.clone()
		s.finishMu.Unlock()
		writeJSON(w, http.StatusOK, snap)
		return
	}
	run := newFinishStatus()
	s.finishRun = &run
	s.finishOn = true
	snap := run.clone()
	s.finishMu.Unlock()
	go s.runSetupFinish()
	writeJSON(w, http.StatusOK, snap)
}

func (s *Server) getSetupFinish(w http.ResponseWriter, r *http.Request) {
	s.finishMu.Lock()
	defer s.finishMu.Unlock()
	if s.finishRun == nil {
		idle := newFinishStatus().clone()
		idle.Running = false
		writeJSON(w, http.StatusOK, idle)
		return
	}
	snap := s.finishRun.clone()
	if !s.finishOn {
		snap.Running = false
	}
	writeJSON(w, http.StatusOK, snap)
}

func (s *Server) runSetupFinish() {
	defer func() {
		s.finishMu.Lock()
		s.finishOn = false
		if s.finishRun != nil {
			s.finishRun.Running = false
		}
		s.finishMu.Unlock()
	}()
	ctx := context.Background()
	s.stepScan(ctx)
	s.stepGuide(ctx)
	s.stepFolder(ctx)
	s.stepFavorites(ctx)
	s.stepEncoder(ctx)
	s.stepSignal(ctx)
	ready, channelID := s.readyLine(ctx)
	s.finishMu.Lock()
	if s.finishRun != nil {
		s.finishRun.Ready = ready
		s.finishRun.ChannelID = channelID
		s.finishRun.Running = false
	}
	s.finishMu.Unlock()
	slog.Info(fmt.Sprintf("setup: %s", ready))
	// The boot harvest is a single pass. If setup was using the tuner then,
	// that pass returned. Start it again now that the signal check is done.
	// Playback still wins: the harvest stops when a tuner is no longer idle.
	if !s.Staging && s.Hub != nil {
		go s.BroadcastScan(context.Background())
	}
}

func (s *Server) setFinish(id, state, detail string) {
	s.finishMu.Lock()
	defer s.finishMu.Unlock()
	if s.finishRun == nil {
		return
	}
	for i := range s.finishRun.Steps {
		if s.finishRun.Steps[i].ID == id {
			s.finishRun.Steps[i].State = state
			s.finishRun.Steps[i].Detail = detail
			return
		}
	}
}

const setupScanLimit = 40 * time.Second

func (s *Server) setupScanWait() time.Duration {
	if s != nil && s.ScanWait > 0 {
		return s.ScanWait
	}
	return setupScanLimit
}

// The caller's context may already be done. Abort on its own deadline so the tuner still hears it.
func (s *Server) stopSetupScan(client *hdhr.Client, baseURL string) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := client.AbortScan(ctx, baseURL); err != nil {
		slog.Error(fmt.Sprintf("setup: scan abort: %v", err))
	}
}

func (s *Server) stepScan(ctx context.Context) {
	s.setFinish("scan", "running", "Looking at the lineup.")
	devices, err := s.Store.Devices(ctx)
	if err != nil {
		s.setFinish("scan", "check", "The lineup could not be read.")
		return
	}
	channels, err := s.Store.Channels(ctx, false)
	if err != nil {
		s.setFinish("scan", "check", "The lineup could not be read.")
		return
	}
	var tuner *store.Device
	for i := range devices {
		if devices[i].TunerCount > 0 {
			tuner = &devices[i]
			break
		}
	}
	visible := visibleChannels(channels)
	if tuner == nil {
		if len(visible) == 0 {
			s.setFinish("scan", "skipped", "No tuner yet.")
			return
		}
		s.setFinish("scan", "done", countLine(len(visible), "channel", "channels")+" in the lineup.")
		return
	}
	mine := 0
	for _, ch := range channels {
		if ch.DeviceID == tuner.DeviceID && ch.Present {
			mine++
		}
	}
	if mine > 0 {
		s.setFinish("scan", "done", countLine(len(visible), "channel", "channels")+" already in the lineup.")
		return
	}
	if strings.TrimSpace(tuner.BaseURL) == "" {
		s.setFinish("scan", "check", "This tuner has no address to scan.")
		return
	}
	if s.Staging {
		s.setFinish("scan", "skipped", "A test server does not scan the antenna.")
		return
	}
	client := s.HDHR
	if client == nil {
		client = &hdhr.Client{}
	}
	if err := client.StartScan(ctx, tuner.BaseURL); err != nil {
		s.setFinish("scan", "check", "The scan did not start.")
		return
	}
	// scanning stays true until a status read says the tuner is done. A progress
	// error or a cancelled wait never counts as finished.
	scanning := true
	deadline := time.Now().Add(s.setupScanWait())
	for {
		prog, err := client.ScanProgress(ctx, tuner.BaseURL)
		if err != nil {
			if ctx.Err() != nil {
				s.stopSetupScan(client, tuner.BaseURL)
				s.setFinish("scan", "check", "The scan stopped.")
				return
			}
			break
		}
		scanning = prog.Scan
		if prog.Scan {
			s.setFinish("scan", "running", fmt.Sprintf("Scanning for channels. %d found.", prog.Found))
		}
		if !prog.Scan || !time.Now().Before(deadline) {
			break
		}
		wait := time.Second
		if left := time.Until(deadline); left < wait {
			wait = left
		}
		if wait <= 0 {
			break
		}
		select {
		case <-ctx.Done():
			s.stopSetupScan(client, tuner.BaseURL)
			s.setFinish("scan", "check", "The scan stopped.")
			return
		case <-time.After(wait):
		}
	}
	if scanning {
		s.stopSetupScan(client, tuner.BaseURL)
	}
	host := tuner.BaseURL
	if u, err := url.Parse(tuner.BaseURL); err == nil && u.Host != "" {
		host = u.Host
	}
	if _, err := source.Sync(ctx, s.Store, client, host); err != nil {
		slog.Error(fmt.Sprintf("setup: lineup: %v", err))
	}
	channels, _ = s.Store.Channels(ctx, false)
	n := len(visibleChannels(channels))
	if n == 0 {
		s.setFinish("scan", "check", "No channels yet. Check the antenna cable, then scan again in Settings.")
		return
	}
	s.setFinish("scan", "done", countLine(n, "channel", "channels")+".")
}

func (s *Server) stepGuide(ctx context.Context) {
	s.setFinish("guide", "running", "Loading listings.")
	listed := s.listedChannels(ctx)
	if listed == 0 && s.Staging {
		s.setFinish("guide", "skipped", "A test server does not pull the guide.")
		return
	}
	// Only an antenna tuner hears listings in the broadcast. Either way the
	// Ready step offers Schedules Direct or an XMLTV link when nothing loaded.
	antenna := s.hasAntennaTuner(ctx)
	more := ""
	if antenna {
		more = " More listings arrive from the broadcast."
	}
	if listed == 0 {
		// A guide that does not load never stops setup: the channels still play.
		pullCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
		_, err := s.RefreshGuide(pullCtx)
		cancel()
		if err != nil && !errors.Is(err, ErrNoTuner) {
			slog.Warn(fmt.Sprintf("setup: guide: %v", err))
		}
		listed = s.listedChannels(ctx)
		if listed == 0 {
			s.setFinish("guide", "check", "No listings yet. "+s.guideReason(ctx, antenna)+" Add a guide below, or later in Settings › Guide.")
			s.finishMu.Lock()
			if s.finishRun != nil {
				s.finishRun.NeedsGuide = true
			}
			s.finishMu.Unlock()
			return
		}
	}
	s.setFinish("guide", "done", fmt.Sprintf("Listings for %s.", countLine(listed, "channel", "channels"))+more)
}

// guideReason says why the guide is empty, from the sources' last pulls.
func (s *Server) guideReason(ctx context.Context, antenna bool) string {
	if !antenna {
		return "Streamed channels need a guide: Schedules Direct or an XMLTV link."
	}
	states, err := s.Store.GuideSources(ctx)
	if err == nil {
		for _, source := range guideSourceOrder {
			if st := states[source]; st.Error != "" {
				return plainSourceError(errors.New(st.Error))
			}
		}
	}
	return "The guide sources sent nothing for these channels."
}

// hasAntennaTuner reports a device with tuners: a playlist or Xtream source has none.
func (s *Server) hasAntennaTuner(ctx context.Context) bool {
	devices, err := s.Store.Devices(ctx)
	if err != nil {
		return false
	}
	for _, device := range devices {
		if device.TunerCount > 0 {
			return true
		}
	}
	return false
}

func (s *Server) stepFolder(ctx context.Context) {
	s.setFinish("folder", "running", "Checking the recordings folder.")
	devices, _ := s.Store.Devices(ctx)
	for _, note := range s.doctorNotes(devices) {
		if note.ID == "disk" || note.ID == "volume" {
			s.setFinish("folder", "check", note.Message)
			return
		}
	}
	if s.Hub != nil && s.Hub.Dir != "" {
		dir := s.Hub.Recordings()
		if space, err := disk.Stat(dir); err == nil && space.Free > 0 {
			s.setFinish("folder", "done", formatFree(space.Free))
			return
		}
	}
	s.setFinish("folder", "done", "Recordings save in the folder mapped for this server.")
}

func (s *Server) stepFavorites(ctx context.Context) {
	// ABC, CBS, FOX, and NBC mean nothing to a DVB lineup in Europe.
	if region.Abroad(s.zone().Name) {
		s.setFinish("favorites", "skipped", "Star your favorite channels in the guide.")
		return
	}
	country := region.CountryOf(s.zone().Name)
	s.setFinish("favorites", "running", "Picking "+joinAnd(network.Main(country)[:4])+".")
	starred, err := s.starBigFour(ctx)
	if err != nil {
		s.setFinish("favorites", "check", "Favorites could not be saved.")
		return
	}
	state := "done"
	if len(starred) == 0 {
		state = "skipped"
	}
	s.setFinish("favorites", state, favoriteLine(starred, country, s.unknownMainChannels(ctx)))
}

func (s *Server) stepEncoder(ctx context.Context) {
	s.setFinish("encoder", "running", "Checking the picture encoder.")
	encoder, ffmpeg := "libx264", "ffmpeg"
	if s.Hub != nil {
		if s.Hub.Encoder != "" {
			encoder = s.Hub.Encoder
		}
		if s.Hub.FFmpeg != "" {
			ffmpeg = s.Hub.FFmpeg
		}
	}
	bench := s.SetupBench
	if bench == nil {
		bench = live.BenchEncoder
	}
	benchCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
	speed, err := bench(benchCtx, ffmpeg, encoder)
	cancel()
	if err != nil {
		slog.Error(fmt.Sprintf("setup: encoder: %v", err))
	}
	state := "done"
	if err != nil {
		state = "check"
	}
	s.setFinish("encoder", state, live.FormatEncoderLine(encoder, speed, err == nil))
}

func (s *Server) stepSignal(ctx context.Context) {
	if !s.hasAntennaTuner(ctx) {
		s.setFinish("signal", "skipped", "Streamed channels have no antenna signal to check.")
		return
	}
	s.setFinish("signal", "running", "Checking the antenna.")
	if s.SetupSignal != nil {
		great, ok, weak, lost, err := s.SetupSignal(ctx)
		if err != nil {
			s.setFinish("signal", "skipped", err.Error())
			return
		}
		s.setFinish("signal", signalState(great, ok, weak, lost), signalSummary(great, ok, weak, lost))
		return
	}
	var state, detail string
	if s.Staging {
		state, detail = s.storedSignalSummary(ctx)
	} else {
		state, detail = s.measureSetupSignals(ctx)
	}
	s.setFinish("signal", state, detail)
}

// measureSetupSignals returns the step state and its detail line.
func (s *Server) measureSetupSignals(ctx context.Context) (string, string) {
	if s.Hub == nil {
		return "skipped", "No tuner to check."
	}
	if s.recordingSoon(ctx) {
		return "skipped", "A recording is coming up, so the signal check can wait."
	}
	if !s.startSignalScan() {
		return "skipped", "Already checking channels."
	}
	defer s.finishSignalScan()
	// The boot guide harvest only borrows a tuner, and it runs again when setup ends.
	if !s.Hub.IdleWithoutScan(3 * time.Second) {
		return "skipped", "Tuners are busy, so the signal check can wait."
	}
	// A fresh lineup has no stored frequency. Tuning one channel learns the
	// whole mux, so the next pass skips the channels that share it.
	scanCtx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	tried := map[int64]bool{}
	seen := map[int]bool{}
	for scanCtx.Err() == nil {
		if !s.Hub.Idle() || s.recordingSoon(scanCtx) {
			break
		}
		rows, err := s.Store.ChannelSignals(scanCtx)
		if err != nil {
			return "skipped", "The signal check did not start."
		}
		next, ok := nextSignalChannel(rows, tried, seen)
		if !ok {
			if len(rows) == 0 {
				return "skipped", "No antenna channels to check."
			}
			break
		}
		tried[next] = true
		lock, err := s.Hub.Measure(scanCtx, next)
		if err != nil {
			slog.Error(fmt.Sprintf("setup: signal %d: %v", next, err))
			if scanCtx.Err() != nil {
				break
			}
			continue
		}
		full, err := s.Store.SourceChannel(scanCtx, next)
		if err != nil || full.FrequencyHz <= 0 {
			continue
		}
		seen[full.FrequencyHz] = true
		if err := s.Store.SaveFrequencySignal(scanCtx, full.FrequencyHz, lock.Locked, lock.Strength, lock.Quality, lock.Symbol, time.Now()); err != nil {
			slog.Error(fmt.Sprintf("setup: signal save %d: %v", full.FrequencyHz, err))
		}
	}
	return s.storedSignalSummary(ctx)
}

// nextSignalChannel picks one channel that still needs a reading. Channels
// whose frequency was already checked are skipped, including ones that had no
// frequency until a tune filled it in.
func nextSignalChannel(rows []store.ChannelSignal, tried map[int64]bool, seen map[int]bool) (int64, bool) {
	for _, row := range rows {
		if tried[row.ChannelID] {
			continue
		}
		if row.FrequencyHz > 0 && seen[row.FrequencyHz] {
			continue
		}
		return row.ChannelID, true
	}
	return 0, false
}

func (s *Server) storedSignalSummary(ctx context.Context) (string, string) {
	rows, err := s.Store.ChannelSignals(ctx)
	if err != nil {
		return "skipped", "No signal reading."
	}
	var great, ok, weak, lost int
	for _, row := range rows {
		if !row.HasReading {
			continue
		}
		verdict, _ := (hdhr.Lock{Strength: row.Strength, Quality: row.Quality, Symbol: row.Symbol, Locked: row.Locked}).Verdict()
		switch verdict {
		case "Great":
			great++
		case "OK":
			ok++
		case "Weak":
			weak++
		default:
			lost++
		}
	}
	return signalState(great, ok, weak, lost), signalSummary(great, ok, weak, lost)
}

// signalState is done when most read channels come in, and check when
// most readings are poor. Missing measurements tell us nothing about reception.
func signalState(great, ok, weak, lost int) string {
	if great+ok+weak+lost == 0 {
		return "skipped"
	}
	if great+ok == 0 || weak+lost > great+ok {
		return "check"
	}
	return "done"
}

func (s *Server) readyLine(ctx context.Context) (string, int64) {
	channels, err := s.Store.Channels(ctx, true)
	if err != nil {
		return "Ready.", 0
	}
	channels = withNetworks(channels)
	listed := map[int64]bool{}
	now := s.now()
	if ids, err := s.Store.ChannelsListedBetween(ctx, now, now.Add(14*24*time.Hour)); err == nil {
		listed = ids
	}
	withGuide := 0
	var channelID int64
	for _, ch := range channels {
		if listed[ch.ID] {
			withGuide++
		}
		if channelID == 0 && ch.Favorite {
			channelID = ch.ID
		}
	}
	if channelID == 0 && len(channels) > 0 {
		channelID = channels[0].ID
	}
	tuners := 0
	if devices, err := s.Store.Devices(ctx); err == nil {
		for _, device := range devices {
			if device.TunerCount > 0 {
				tuners += device.TunerCount
			}
		}
	}
	encoder := "libx264"
	if s.Hub != nil && s.Hub.Encoder != "" {
		encoder = s.Hub.Encoder
	}
	return readyLine(len(channels), withGuide, tuners, live.EncoderName(encoder)), channelID
}

func (s *Server) listedChannels(ctx context.Context) int {
	channels, err := s.Store.Channels(ctx, true)
	if err != nil {
		return 0
	}
	now := s.now()
	ids, err := s.Store.ChannelsListedBetween(ctx, now, now.Add(14*24*time.Hour))
	if err != nil {
		return 0
	}
	listed := 0
	for _, ch := range channels {
		if ids[ch.ID] {
			listed++
		}
	}
	return listed
}

func (s *Server) starBigFour(ctx context.Context) ([]map[string]any, error) {
	channels, err := s.Store.Channels(ctx, false)
	if err != nil {
		return nil, err
	}
	var starred []map[string]any
	for _, ch := range withNetworks(channels) {
		if ch.Hidden || !network.IsMain(ch.Network) {
			continue
		}
		if !ch.Favorite {
			on := true
			if _, err := s.Store.PatchChannel(ctx, ch.ID, store.ChannelPatch{Favorite: &on}); err != nil {
				return nil, err
			}
		}
		starred = append(starred, map[string]any{
			"id": ch.ID, "guideName": ch.GuideName, "displayNumber": ch.DisplayNumber, "network": ch.Network,
		})
	}
	if starred == nil {
		starred = []map[string]any{}
	}
	return starred, nil
}

func visibleChannels(channels []store.Channel) []store.Channel {
	var out []store.Channel
	for _, ch := range channels {
		if ch.Present && !ch.Hidden {
			out = append(out, ch)
		}
	}
	return out
}

// serverZone is the server's zone name (an IANA name when TZ set one) and
// its offset from UTC in seconds at that time.
func serverZone(at time.Time) (string, int) {
	zone, offset := at.Zone()
	if name := time.Local.String(); name != "Local" {
		zone = name
	}
	return zone, offset
}

func countLine(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %s", n, many)
}

// readyLine leaves the guide out while nothing is listed. The Guide step says why.
func readyLine(channels, listed, tuners int, gpu string) string {
	parts := []string{countLine(channels, "channel", "channels")}
	switch {
	case listed == 0:
	case listed >= channels:
		parts = append(parts, "full guide")
	default:
		parts = append(parts, fmt.Sprintf("guide for %d", listed))
	}
	parts = append(parts, countLine(tuners, "tuner", "tuners"), gpu)
	return "Ready: " + strings.Join(parts, ", ")
}

func signalSummary(great, ok, weak, lost int) string {
	type bucket struct {
		n    int
		word string
	}
	parts := []bucket{{great, "great"}, {ok, "ok"}, {weak, "weak"}, {lost, "lost"}}
	var bits []string
	for _, part := range parts {
		if part.n == 0 {
			continue
		}
		if len(bits) == 0 {
			bits = append(bits, countLine(part.n, "channel", "channels")+" "+part.word)
			continue
		}
		bits = append(bits, fmt.Sprintf("%d %s", part.n, part.word))
	}
	if len(bits) == 0 {
		return "No signal reading."
	}
	return strings.Join(bits, ", ") + "."
}

// favoriteLine names the networks setup starred. With none, it says the
// lineup has none only when every main channel (x.1) has a known network:
// otherwise the networks are just unknown, which is not the same thing.
func favoriteLine(starred []map[string]any, country string, unknown int) string {
	have := map[string]bool{}
	for _, row := range starred {
		name, _ := row["network"].(string)
		if name != "" {
			have[name] = true
		}
	}
	order := append(network.Main(country), network.Main(otherCountry(country))...)
	var names []string
	for _, name := range order {
		if have[name] {
			names = append(names, name)
			have[name] = false
		}
	}
	if len(names) > 0 {
		return joinAnd(names) + "."
	}
	main := orList(network.Main(country)[:4])
	if unknown > 0 {
		return "Couldn't tell which channels are " + main + ". Star them in the guide."
	}
	return "No " + main + " in this lineup."
}

func otherCountry(country string) string {
	if country == "CA" {
		return "US"
	}
	return "CA"
}

func orList(items []string) string {
	if len(items) < 2 {
		return strings.Join(items, "")
	}
	if len(items) == 2 {
		return items[0] + " or " + items[1]
	}
	return strings.Join(items[:len(items)-1], ", ") + ", or " + items[len(items)-1]
}

// unknownMainChannels counts shown x.1 channels whose network nothing names.
func (s *Server) unknownMainChannels(ctx context.Context) int {
	channels, err := s.Store.Channels(ctx, false)
	if err != nil {
		return 0
	}
	n := 0
	for _, ch := range withNetworks(channels) {
		if ch.Hidden || !ch.Present || ch.Network != "" || !strings.HasSuffix(ch.GuideNumber, ".1") {
			continue
		}
		n++
	}
	return n
}

func joinAnd(items []string) string {
	switch len(items) {
	case 0:
		return ""
	case 1:
		return items[0]
	case 2:
		return items[0] + " and " + items[1]
	default:
		return strings.Join(items[:len(items)-1], ", ") + ", and " + items[len(items)-1]
	}
}

func formatFree(bytes uint64) string {
	if bytes >= 1_000_000_000_000 {
		return fmt.Sprintf("%.1f TB free.", float64(bytes)/1e12)
	}
	return fmt.Sprintf("%d GB free.", bytes/1_000_000_000)
}

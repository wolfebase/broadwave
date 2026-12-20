package httpapi

import (
	"broadwave/internal/dvr"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"broadwave/internal/disk"
	"broadwave/internal/guide"
	"broadwave/internal/live"
	"broadwave/internal/nfo"
	"broadwave/internal/store"
)

func (s *Server) playRecording(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	rec, err := s.Store.Recording(r.Context(), id)
	if err != nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	if s.Hub == nil {
		httpError(w, "player is not configured", http.StatusServiceUnavailable)
		return
	}
	var body struct {
		Picture string `json:"pictureMode"`
	}
	_ = decodeJSON(r, &body)
	if _, ok := recordingInside(s.downloadRoots(r.Context()), rec.Path); !ok {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	codec, mode, order := s.playbackChoice(r.Context(), rec.ChannelID, body.Picture)
	position, _ := s.Store.Progress(r.Context(), id)
	var playlist string
	var at float64
	if rec.Status == "recording" {
		rec.Duration = mediaSoFar(rec.Path, rec, time.Now())
		at = live.ResumeAt(position, rec.Duration)
		playlist, err = s.Hub.PlayFollow(id, rec.Path, codec, mode, order, at, func() bool {
			cur, curErr := s.Store.Recording(context.Background(), id)
			return curErr == nil && cur.Status == "recording"
		})
	} else {
		// Zero is unknown, so play measures the file and remembers it. A
		// negative length means a probe already failed; the list stores -1
		// and play must not replace that on the way out.
		if rec.Duration == 0 {
			if dur := recordingDuration(s.Hub, rec); dur > 0 {
				rec.Duration = dur
				_ = s.Store.SetDuration(r.Context(), id, dur)
			}
		}
		at = live.ResumeAt(position, rec.Duration)
		playlist, err = s.Hub.PlayFile(id, rec.Path, codec, mode, order, at)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	markers, _ := s.Store.Markers(r.Context(), id)
	if markers == nil {
		markers = []store.Marker{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"playlist":  playlist,
		"recording": rec,
		"markers":   markers,
		// Where the encode actually started. A saved spot past the end, or
		// inside the first two seconds, plays from the beginning.
		"position": at,
		"growing":  rec.Status == "recording",
	})
}

func (s *Server) saveProgress(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	var body struct {
		Position *float64 `json:"position"`
	}
	if err := decodeJSON(r, &body); err != nil || body.Position == nil || *body.Position < 0 {
		httpError(w, "position required", http.StatusBadRequest)
		return
	}
	if _, err := s.Store.Recording(r.Context(), id); err != nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	if err := s.Store.SaveProgress(r.Context(), id, *body.Position); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"position": *body.Position})
}

// recordAgain names the next airing of a recording's episode in the guide,
// for Record it again on a damaged copy. Airing is null when the guide has
// none, or the episode has no id or name to match.
func (s *Server) recordAgain(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	rec, err := s.Store.Recording(r.Context(), id)
	if err != nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"airing": s.nextAiring(r.Context(), rec, time.Now())})
}

func (s *Server) nextAiring(ctx context.Context, rec store.Recording, now time.Time) *store.Airing {
	key := store.EpisodeKey(rec.ProgramID, rec.Title, rec.Subtitle, rec.ChannelID)
	if key == "" {
		return nil
	}
	airings, err := s.Store.RecordingAirings(ctx, now, now.Add(15*24*time.Hour))
	if err != nil {
		return nil
	}
	chs, err := s.Store.Channels(ctx, false)
	if err != nil {
		return nil
	}
	off := map[int64]bool{}
	for _, ch := range chs {
		off[ch.ID] = !ch.Enabled
	}
	// A subtitle key includes the channel. The channel a simulcast pair records
	// is the copy row's Simulcast.
	title, subtitle := folded(rec.Title), folded(rec.Subtitle)
	onCopy := map[[2]int64]bool{}
	if strings.TrimSpace(rec.ProgramID) == "" && subtitle != "" {
		for _, air := range airings {
			if air.ChannelID == rec.ChannelID && air.Simulcast != 0 && folded(air.Title) == title && folded(air.Subtitle) == subtitle {
				onCopy[[2]int64{air.Simulcast, air.Start.Unix()}] = true
			}
		}
	}
	for i := range airings {
		air := airings[i]
		if !air.Start.After(now) || air.Simulcast != 0 || off[air.ChannelID] {
			continue
		}
		same := store.EpisodeKey(air.ProgramID, air.Title, air.Subtitle, air.ChannelID) == key
		paired := onCopy[[2]int64{air.ChannelID, air.Start.Unix()}] && folded(air.Title) == title && folded(air.Subtitle) == subtitle
		if same || paired {
			return &air
		}
	}
	return nil
}

func folded(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}

func (s *Server) markers(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	list, err := s.Store.Markers(r.Context(), id)
	if err != nil {
		writeError(w, err)
		return
	}
	if list == nil {
		list = []store.Marker{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"markers": list})
}

func (s *Server) addMarker(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	var body struct {
		Start float64 `json:"start"`
		End   float64 `json:"end"`
	}
	if err := decodeJSON(r, &body); err != nil || body.End <= body.Start {
		httpError(w, "start and end required", http.StatusBadRequest)
		return
	}
	marker, err := s.Store.AddMarker(r.Context(), id, body.Start, body.End)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, marker)
	s.writeEDL(r.Context(), id)
}

func (s *Server) deleteMarker(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid marker", http.StatusBadRequest)
		return
	}
	recordingID, err := s.Store.DeleteMarker(r.Context(), id)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	s.writeEDL(r.Context(), recordingID)
}

func (s *Server) detectBreaks(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	rec, err := s.Store.Recording(r.Context(), id)
	if err != nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	if s.Hub == nil {
		httpError(w, "player is not configured", http.StatusServiceUnavailable)
		return
	}
	ctx, release := s.Hub.ReadingRecording(r.Context(), id)
	defer release()
	list, err := dvr.IndexBreaks(ctx, s.Store, s.Hub.FFmpeg, rec, false)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) || errors.Is(ctx.Err(), context.Canceled) {
			httpError(w, "recording not found", http.StatusNotFound)
			return
		}
		writeError(w, err)
		return
	}
	if list == nil {
		list = []store.Marker{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"markers": list})
}

func (s *Server) deletePass(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid pass", http.StatusBadRequest)
		return
	}
	if err := s.Store.DeletePass(r.Context(), id); err != nil {
		httpError(w, "pass not found", http.StatusNotFound)
		return
	}
	s.passes(w, r)
}

func (s *Server) downloadRecording(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	rec, err := s.Store.Recording(r.Context(), id)
	if err != nil || rec.Path == "" {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	// rec.Path is stored data. A ".." or a symlink must not leave the
	// recordings folder or a library folder the owner added.
	path, ok := recordingInside(s.downloadRoots(r.Context()), rec.Path)
	if !ok {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	f, err := os.Open(path)
	if err != nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", downloadTypes[strings.ToLower(filepath.Ext(path))])
	w.Header().Set("Content-Disposition", attachmentDisposition(filepath.Base(path)))
	http.ServeContent(w, r, filepath.Base(path), info.ModTime(), f)
}

// downloadTypes are the files a recording or a library folder item can be.
var downloadTypes = map[string]string{
	".ts":  "video/mp2t",
	".mp4": "video/mp4",
	".m4v": "video/x-m4v",
	".mkv": "video/x-matroska",
	".mov": "video/quicktime",
}

func (s *Server) downloadRoots(ctx context.Context) []string {
	return mediaRoots(ctx, s.Store, s.Hub)
}

// mediaRoots are the folders a recording's file may be opened from: the
// recordings folder, the default one recordings made before it was moved
// stay in, and each library folder source.
func mediaRoots(ctx context.Context, st *store.Store, hub *live.Hub) []string {
	var roots []string
	if hub != nil && hub.Dir != "" {
		roots = append(roots, hub.Recordings())
		if old := filepath.Join(hub.Dir, "recordings"); old != hub.Recordings() {
			roots = append(roots, old)
		}
	}
	sources, _ := st.Sources(ctx)
	for _, src := range sources {
		if src.Kind == "folder" && strings.TrimSpace(src.URL) != "" {
			roots = append(roots, strings.TrimSpace(src.URL))
		}
	}
	return roots
}

// recordingInside is the cleaned path when it is a media file inside one of
// roots. A missing file still counts, so the caller can answer 404. A symlink
// that resolves outside every root does not.
func recordingInside(roots []string, stored string) (string, bool) {
	if stored == "" {
		return "", false
	}
	clean := filepath.Clean(stored)
	if downloadTypes[strings.ToLower(filepath.Ext(clean))] == "" {
		return "", false
	}
	for _, root := range roots {
		if pathInside(root, clean) {
			return clean, true
		}
	}
	return "", false
}

func pathInside(root, candidate string) bool {
	return nfo.Inside(root, candidate)
}

// attachmentDisposition is one header field. A quote or a newline in the
// file name is encoded, so it cannot start a second line or close the name.
func attachmentDisposition(name string) string {
	name = filepath.Base(name)
	if name == "" || name == "." || name == ".." {
		name = "recording.ts"
	}
	if v := mime.FormatMediaType("attachment", map[string]string{"filename": name}); v != "" {
		return v
	}
	return `attachment; filename="recording.ts"`
}

func (s *Server) playVirtual(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid channel", http.StatusBadRequest)
		return
	}
	var body struct {
		Index   int    `json:"index"`
		Picture string `json:"pictureMode"`
	}
	if err := decodeJSON(r, &body); err != nil || body.Index < 0 {
		httpError(w, "index required", http.StatusBadRequest)
		return
	}
	channel, err := s.Store.Virtual(r.Context(), id)
	if err != nil {
		httpError(w, "channel not found", http.StatusNotFound)
		return
	}
	if body.Index >= len(channel.Recordings) {
		httpError(w, "this channel has no recording at that position", http.StatusBadRequest)
		return
	}
	if s.Hub == nil {
		httpError(w, "player is not configured", http.StatusServiceUnavailable)
		return
	}
	rec, err := s.Store.Recording(r.Context(), channel.Recordings[body.Index])
	if err != nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	if _, ok := recordingInside(s.downloadRoots(r.Context()), rec.Path); !ok {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	codec, mode, order := s.playbackChoice(r.Context(), rec.ChannelID, body.Picture)
	playlist, err := s.Hub.PlayFile(rec.ID, rec.Path, codec, mode, order, 0)
	if err != nil {
		writeError(w, err)
		return
	}
	markers, _ := s.Store.Markers(r.Context(), rec.ID)
	if markers == nil {
		markers = []store.Marker{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"usesTuner": false,
		"index":     body.Index,
		"count":     len(channel.Recordings),
		"playlist":  playlist,
		"recording": rec,
		"markers":   markers,
		"number":    channel.Number,
		"name":      channel.Name,
	})
}

func (s *Server) virtuals(w http.ResponseWriter, r *http.Request) {
	list, err := s.Store.Virtuals(r.Context())
	if err != nil {
		writeError(w, err)
		return
	}
	if list == nil {
		list = []store.VirtualChannel{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"virtuals": list})
}

func (s *Server) createVirtual(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Number     string  `json:"number"`
		Name       string  `json:"name"`
		Recordings []int64 `json:"recordings"`
	}
	if err := decodeJSON(r, &body); err != nil || strings.TrimSpace(body.Name) == "" {
		httpError(w, "name required", http.StatusBadRequest)
		return
	}
	if body.Number == "" {
		body.Number = "900"
	}
	created, err := s.Store.CreateVirtual(r.Context(), body.Number, strings.TrimSpace(body.Name), body.Recordings)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, created)
}

func (s *Server) writeEDL(ctx context.Context, recordingID int64) {
	if recordingID == 0 {
		return
	}
	rec, err := s.Store.Recording(ctx, recordingID)
	if err != nil {
		return
	}
	markers, err := s.Store.Markers(ctx, recordingID)
	if err != nil {
		return
	}
	_ = live.WriteEDL(rec.Path, markers)
}

func (s *Server) storage(w http.ResponseWriter, r *http.Request) {
	if s.Hub == nil || s.Hub.Dir == "" {
		httpError(w, "player is not configured", http.StatusServiceUnavailable)
		return
	}
	dir := s.Hub.Recordings()
	if err := s.Hub.RecordingsReady(r.Context()); err != nil {
		writeError(w, err)
		return
	}
	space, err := disk.Stat(dir)
	if err != nil {
		writeError(w, err)
		return
	}
	raw := ""
	if values, err := s.Store.Settings(r.Context()); err == nil {
		raw = values["watermarkGB"]
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"path":        dir,
		"freeBytes":   space.Free,
		"totalBytes":  space.Total,
		"watermarkGB": disk.WatermarkGB(raw),
	})
}

// recordingDuration is the file's length in seconds. A stored length wins.
// Zero means unknown, and a resume then starts at the beginning rather than
// seeking past the end of a short file.
// mediaSoFar is how much of a recording still being written can be played.
// The PCR span is that length. A planned duration stored on the row is the
// slot, not the bytes on disk, so a resume must not seek past the span.
// Until a PCR exists, the time since the recording started is the length.
func mediaSoFar(path string, rec store.Recording, now time.Time) float64 {
	if path != "" {
		if written := live.MediaWritten(path, rec.StartedAt, now); written > 0 {
			return written
		}
	}
	if !rec.StartedAt.IsZero() && now.After(rec.StartedAt) {
		return now.Sub(rec.StartedAt).Seconds()
	}
	return 0
}

func recordingDuration(hub *live.Hub, rec store.Recording) float64 {
	if rec.Duration > 0 {
		return rec.Duration
	}
	if hub == nil || rec.Path == "" || hub.FFmpeg == "" {
		return 0
	}
	tool := live.FFProbePath(hub.FFmpeg)
	if tool == "" {
		return 0
	}
	got, err := live.ProbeDuration(tool, rec.Path)
	if err != nil || got <= 0 {
		return 0
	}
	return got
}

// nullPackets is a short MPEG-TS of nothing. Gap segments are not encoded;
// this answers a player that asks for one anyway.
func nullPackets() []byte {
	pkt := make([]byte, 188)
	pkt[0] = 0x47
	pkt[1] = 0x1F
	pkt[2] = 0xFF
	pkt[3] = 0x10
	out := make([]byte, 0, len(pkt)*8)
	for range 8 {
		out = append(out, pkt...)
	}
	return out
}

func (s *Server) playbackChoice(ctx context.Context, channelID int64, requested string) (codec, mode, order string) {
	mode = live.NormalizeMode(requested)
	if strings.TrimSpace(requested) == "" {
		if values, err := s.Store.Settings(ctx); err == nil {
			mode = live.NormalizeMode(values["pictureMode"])
		}
	}
	if channelID != 0 {
		if ch, err := s.Store.SourceChannel(ctx, channelID); err == nil {
			codec = ch.VideoCodec
			order = ch.FieldOrder
		}
	}
	return codec, mode, order
}

func (s *Server) poster(w http.ResponseWriter, r *http.Request) {
	if s.Hub == nil || s.Hub.FFmpeg == "" {
		http.NotFound(w, r)
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	rec, err := s.Store.Recording(r.Context(), id)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	path, ok := recordingInside(s.downloadRoots(r.Context()), rec.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	growing := rec.Status == "recording"
	width, _ := strconv.Atoi(r.URL.Query().Get("w"))
	opts := live.PosterOptions{Width: width, Pregame: s.posterHidesScore(r, rec)}
	if rec.AiringStart != nil {
		opts.Lead = rec.AiringStart.Sub(rec.StartedAt).Seconds()
	}
	poster, err := s.Hub.RecordingPoster(r.Context(), id, path, growing, opts, func() (float64, []store.Marker) {
		breaks, _ := s.Store.Markers(r.Context(), id)
		if growing {
			return mediaSoFar(path, rec, time.Now()), breaks
		}
		length := recordingDuration(s.Hub, rec)
		if rec.Duration == 0 && length > 0 {
			_ = s.Store.SetDuration(r.Context(), id, length)
		}
		return length, breaks
	})
	if errors.Is(err, live.ErrStillBusy) {
		w.Header().Set("Retry-After", "2")
		http.Error(w, "posters are busy; try again", http.StatusServiceUnavailable)
		return
	}
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	if growing {
		w.Header().Set("Cache-Control", "public, max-age=300")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=3600")
	}
	http.ServeFile(w, r, poster)
}

// posterHidesScore is a game's poster asked for with scores=hide, or with no
// scores=show while the server hides scores: its picture comes from before
// kickoff instead of wherever a scene is.
func (s *Server) posterHidesScore(r *http.Request, rec store.Recording) bool {
	game := rec.GameID != "" || guide.SportsCategory(rec.Category)
	switch r.URL.Query().Get("scores") {
	case "hide":
		return game
	case "show":
		return false
	}
	if !game {
		return false
	}
	values, err := s.Store.Settings(r.Context())
	return err == nil && values["hideScores"] == "1"
}

// recordingStill is one picture of a recording at a time in it, for chapter
// cards. It is made from the file as recorded and kept until the recording
// is removed, so one address is one picture.
func (s *Server) recordingStill(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		httpError(w, "invalid recording", http.StatusBadRequest)
		return
	}
	at, err := strconv.ParseFloat(r.URL.Query().Get("at"), 64)
	if err != nil || at < 0 || math.IsInf(at, 0) || math.IsNaN(at) {
		httpError(w, "at is the seconds from the start of the recording", http.StatusBadRequest)
		return
	}
	width, _ := strconv.Atoi(r.URL.Query().Get("w"))
	if s.Hub == nil || s.Hub.FFmpeg == "" || s.Store == nil {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	rec, err := s.Store.Recording(r.Context(), id)
	if err != nil || rec.Path == "" {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	path, ok := recordingInside(s.downloadRoots(r.Context()), rec.Path)
	if !ok {
		httpError(w, "recording not found", http.StatusNotFound)
		return
	}
	still, err := s.Hub.RecordingStill(r.Context(), id, path, at, width)
	switch {
	case errors.Is(err, live.ErrStillBusy):
		w.Header().Set("Retry-After", "2")
		httpError(w, "stills are busy; try again", http.StatusServiceUnavailable)
		return
	case err != nil:
		httpError(w, "no picture at that time", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeFile(w, r, still)
}

func (s *Server) backup(w http.ResponseWriter, r *http.Request) {
	if s.Hub == nil {
		httpError(w, "player is not configured", http.StatusServiceUnavailable)
		return
	}
	dir := filepath.Join(s.Hub.Dir, "backup")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		writeError(w, err)
		return
	}
	// Each download gets its own copy, so two at once do not overwrite
	// each other's file while it is being sent.
	path := filepath.Join(dir, fmt.Sprintf("broadwave-backup-%d.db", time.Now().UnixNano()))
	defer os.Remove(path)
	if err := s.Store.BackupTo(r.Context(), path); err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", `attachment; filename="broadwave-backup.db"`)
	http.ServeFile(w, r, path)
}

func (s *Server) restore(w http.ResponseWriter, r *http.Request) {
	if s.Hub == nil {
		httpError(w, "player is not configured", http.StatusServiceUnavailable)
		return
	}
	path := filepath.Join(s.Hub.Dir, "backup", "restore.db")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		writeError(w, err)
		return
	}
	_ = os.Remove(path)
	f, err := os.Create(path)
	if err != nil {
		writeError(w, err)
		return
	}
	if _, err := io.Copy(f, io.LimitReader(r.Body, 64<<20)); err != nil {
		f.Close()
		writeError(w, err)
		return
	}
	f.Close()
	defer s.applyTunnel(context.WithoutCancel(r.Context()))
	if err := s.Store.RestoreFrom(r.Context(), path); err != nil {
		writeError(w, err)
		return
	}
	s.afterRestore()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) fileMedia(w http.ResponseWriter, r *http.Request) {
	rel := strings.TrimPrefix(r.URL.Path, "/media/file/")
	id, name, ok := strings.Cut(rel, "/")
	if !ok || strings.Contains(id, "..") || strings.Contains(name, "..") {
		http.NotFound(w, r)
		return
	}
	gap := strings.HasPrefix(name, "gap") && strings.HasSuffix(name, ".ts")
	fill, fillErr := strconv.Atoi(strings.TrimSuffix(strings.TrimPrefix(name, "fill"), ".ts"))
	isFill := strings.HasPrefix(name, "fill") && strings.HasSuffix(name, ".ts") && fillErr == nil
	if name != "index.m3u8" && name != "captions.vtt" && !gap && !isFill && !(strings.HasPrefix(name, "seg") && strings.HasSuffix(name, ".ts")) {
		http.NotFound(w, r)
		return
	}
	if s.Hub == nil {
		http.NotFound(w, r)
		return
	}
	recID, idErr := strconv.ParseInt(id, 10, 64)
	if isFill {
		// The stretch before a resume, encoded when a player asks for it.
		if idErr != nil {
			http.NotFound(w, r)
			return
		}
		made, err := s.Hub.FillSegment(r.Context(), recID, fill)
		switch {
		case errors.Is(err, live.ErrFillGone):
			http.NotFound(w, r)
			return
		case err != nil:
			// Not a few empty packets: a player told this is 2 s of media
			// can stall on them. It asks again.
			w.Header().Set("Retry-After", "1")
			http.Error(w, "not ready", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, made)
		return
	}
	if idErr == nil {
		s.Hub.FileRequested(recID)
	}
	path := filepath.Join(s.Hub.Dir, "file", id, filepath.Base(name))
	switch {
	case gap:
		// The resume point is covered by gap segments the encode never wrote.
		// A player that still asks for one gets empty transport packets, not a 404.
		w.Header().Set("Content-Type", "video/mp2t")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		_, _ = w.Write(nullPackets())
		return
	case strings.HasSuffix(name, ".m3u8"):
		body, err := os.ReadFile(path)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		dir := filepath.Dir(path)
		served := s.recordingPlaylist(r, id, dir, body)
		if len(served) == 0 && waitForSegment(dir, recordingSegmentWait) {
			if again, err := os.ReadFile(path); err == nil {
				served = s.recordingPlaylist(r, id, dir, again)
			}
		}
		if len(served) == 0 {
			// Not a playlist that names a file the encode has not written.
			// A 404 here makes the player give up on the item.
			w.Header().Set("Retry-After", "1")
			http.Error(w, "not ready", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(served)
		return
	case strings.HasSuffix(name, ".vtt"):
		w.Header().Set("Content-Type", "text/vtt")
		if _, err := os.Stat(path); err != nil {
			// A recording without captions, or one whose captions are still
			// being read, has none yet: an empty track, not a 404 the
			// browser logs on every play.
			w.Header().Set("Cache-Control", "no-cache")
			_, _ = io.WriteString(w, "WEBVTT\n\n")
			return
		}
	}
	if strings.HasPrefix(name, "seg") && strings.HasSuffix(name, ".ts") {
		// A new resume replaces seg00000. A cached copy would be the previous picture.
		w.Header().Set("Cache-Control", "no-cache")
		// ffmpeg publishes the playlist line before the file is visible.
		if !waitForFile(path, recordingSegmentWait) {
			w.Header().Set("Retry-After", "1")
			http.Error(w, "not ready", http.StatusServiceUnavailable)
			return
		}
	}
	http.ServeFile(w, r, path)
}

// recordingSegmentWait is how long a player request waits for a segment the
// encode has already named. Longer than this, the segment is not coming.
var recordingSegmentWait = time.Second

func (s *Server) recordingPlaylist(r *http.Request, id, dir string, body []byte) []byte {
	body = live.OffsetPlaylist(body, live.FileOffset(dir))
	if recID, err := strconv.ParseInt(id, 10, 64); err == nil && s.Store != nil {
		if rec, err := s.Store.Recording(r.Context(), recID); err == nil {
			body = stampRecordingPlaylist(body, rec.StartedAt)
		}
	}
	return s.Hub.StableRecordingPlaylist(dir, body)
}

func waitForSegment(dir string, timeout time.Duration) bool {
	return waitUntil(timeout, func() bool {
		matches, err := filepath.Glob(filepath.Join(dir, "seg*.ts"))
		if err != nil {
			return false
		}
		for _, name := range matches {
			if fileReady(name) {
				return true
			}
		}
		return false
	})
}

func waitForFile(path string, timeout time.Duration) bool {
	return waitUntil(timeout, func() bool { return fileReady(path) })
}

func fileReady(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular() && info.Size() > 0
}

func waitUntil(timeout time.Duration, ready func() bool) bool {
	deadline := time.Now().Add(timeout)
	for {
		if ready() {
			return true
		}
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(40 * time.Millisecond)
	}
}

// stampRecordingPlaylist sets EXT-X-PROGRAM-DATE-TIME from the recording's
// start plus each segment's offset. ffmpeg writes the wall clock of the
// transcode (when play was pressed) because PictureArgs asks for
// program_date_time; AVKit reads those tags as the on-screen date.
func stampRecordingPlaylist(body []byte, start time.Time) []byte {
	if start.IsZero() || !strings.Contains(string(body), "#EXTINF:") {
		return body
	}
	lines := strings.Split(strings.ReplaceAll(string(body), "\r\n", "\n"), "\n")
	var out strings.Builder
	at := start.UTC()
	var pending []string
	var dur float64
	writePending := func() {
		for _, l := range pending {
			out.WriteString(l)
			out.WriteByte('\n')
		}
		pending = pending[:0]
		dur = 0
	}
	for _, line := range lines {
		trim := strings.TrimSpace(line)
		if strings.HasPrefix(trim, "#EXT-X-PROGRAM-DATE-TIME:") {
			continue
		}
		if trim == "#EXT-X-GAP" {
			pending = append(pending, line)
			continue
		}
		if strings.HasPrefix(trim, "#EXTINF:") {
			pending = append(pending, line)
			if v, ok := strings.CutPrefix(trim, "#EXTINF:"); ok {
				sec, err := strconv.ParseFloat(strings.SplitN(v, ",", 2)[0], 64)
				if err == nil && sec > 0 {
					dur += sec
				}
			}
			continue
		}
		if trim != "" && !strings.HasPrefix(trim, "#") && len(pending) > 0 {
			out.WriteString("#EXT-X-PROGRAM-DATE-TIME:")
			out.WriteString(at.Format("2006-01-02T15:04:05.000Z"))
			out.WriteByte('\n')
			seg := dur
			writePending()
			out.WriteString(line)
			out.WriteByte('\n')
			at = at.Add(time.Duration(seg * float64(time.Second)))
			continue
		}
		writePending()
		out.WriteString(line)
		out.WriteByte('\n')
	}
	writePending()
	return []byte(out.String())
}

package live

import (
	"os/exec"
	"strings"
	"sync"
)

type RenditionStatus struct {
	AudioWarnings int    `json:"audioWarnings,omitempty"`
	ClockWarnings int    `json:"clockWarnings,omitempty"`
	Key           string `json:"key"`
	Viewers       int    `json:"viewers"`
}

// FeedStatus is one tuned channel as the relay sees it.
type FeedStatus struct {
	ChannelID   int64             `json:"channelId"`
	GuideNumber string            `json:"guideNumber"`
	Name        string            `json:"name"`
	FrequencyHz int               `json:"frequencyHz"`
	Tuner       int               `json:"tuner"`
	Renditions  []RenditionStatus `json:"renditions"`
	Recording   bool              `json:"recording"`
	Exports     int               `json:"exports"`
	FieldOrder  string            `json:"fieldOrder,omitempty"`
	// Buffer is the frequency's ring, when the hub keeps one.
	Buffer *BufferStatus `json:"buffer,omitempty"`
}

// FeedStat is one tuned channel: viewers and the ffmpeg processes on it.
type FeedStat struct {
	ChannelID   int64  `json:"channelId"`
	GuideNumber string `json:"guideNumber"`
	Name        string `json:"name"`
	Viewers     int    `json:"viewers"`
	FFmpeg      int    `json:"ffmpeg"`
	Recording   bool   `json:"recording"`
	Exports     int    `json:"exports"`
}

// FeedStats counts viewers and ffmpeg processes the hub already has.
// It does not tune.
func (h *Hub) FeedStats() []FeedStat {
	if h == nil {
		return []FeedStat{}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	out := []FeedStat{}
	for _, f := range h.feedsLocked() {
		st := FeedStat{
			ChannelID: f.channel.ID, GuideNumber: f.channel.GuideNumber, Name: f.channel.DisplayName,
			Recording: f.recordingNow(), Exports: f.exports,
		}
		for _, r := range f.renditions {
			if r == nil {
				continue
			}
			st.Viewers += r.viewers
			if renditionRunning(r) {
				st.FFmpeg++
			}
		}
		for _, rec := range f.recordings {
			if cmdRunning(rec.cmd) {
				st.FFmpeg++
			}
		}
		out = append(out, st)
	}
	return out
}

func renditionRunning(r *rendition) bool {
	return r != nil && !r.waited.Load() && cmdRunning(r.cmd)
}

func cmdRunning(cmd *exec.Cmd) bool {
	return cmd != nil && cmd.Process != nil
}

func (h *Hub) Status() []FeedStatus {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := []FeedStatus{}
	for _, f := range h.feedsLocked() {
		st := FeedStatus{
			ChannelID: f.channel.ID, GuideNumber: f.channel.GuideNumber, Name: f.channel.DisplayName,
			FrequencyHz: f.channel.FrequencyHz, Tuner: -1, Recording: f.recordingNow(), Exports: f.exports,
			FieldOrder: f.channel.FieldOrder, Renditions: []RenditionStatus{},
		}
		if m := muxOf(h, f); m != nil {
			st.Tuner = m.tuner
			st.Buffer = bufferStatus(m)
		}
		for key, r := range f.renditions {
			if r == nil {
				continue
			}
			audio, clock := r.log.warnings()
			st.Renditions = append(st.Renditions, RenditionStatus{Key: key, Viewers: r.viewers, AudioWarnings: audio, ClockWarnings: clock})
		}
		out = append(out, st)
	}
	return out
}

var (
	versionOnce sync.Once
	versionText string
)

// FFmpegVersion is the first line of `ffmpeg -version`, read once.
func (h *Hub) FFmpegVersion() string {
	versionOnce.Do(func() {
		out, err := exec.Command(h.FFmpeg, "-hide_banner", "-version").Output()
		if err != nil {
			versionText = "not found"
			return
		}
		versionText, _, _ = strings.Cut(string(out), "\n")
	})
	return versionText
}

// Watching reports whether anyone is playing live TV, through the apps or the
// emulated tuner.
func (h *Hub) Watching() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, f := range h.feedsLocked() {
		if f.heldOutside() {
			return true
		}
		for _, r := range f.renditions {
			if r.viewers > 0 {
				return true
			}
		}
	}
	return false
}

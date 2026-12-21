package live

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Audio tracks come from the PMT, not from the order ffmpeg would pick.
// ISO-639 (descriptor 0x0A) gives the language. The AC-3 descriptor (0x81)
// bsmod says whether the track is the main mix or described video.

const (
	streamAC3  = 0x81
	streamEAC3 = 0x87
	streamAAC  = 0x0f
	streamLATM = 0x11
	streamMP3  = 0x04
	streamMP2  = 0x03
	streamPriv = 0x06

	descISO639       = 0x0A
	descAC3          = 0x81
	descEAC3         = 0x7A
	descRegistration = 0x05
	descExtension    = 0x7F
	extAC4           = 0x15
)

// AudioTrack is one elementary audio stream on a program.
type AudioTrack struct {
	PID      int    `json:"pid"`
	Language string `json:"language,omitempty"`
	Role     string `json:"role"` // main, language, described
	Codec    string `json:"codec"`
	Label    string `json:"label"`
	// Channels is the mix width (6 for 5.1). Passthrough prefers the widest main.
	Channels int `json:"-"`
	// Measured is set once an AC-3 frame, not only the PMT, supplied Channels.
	Measured bool `json:"-"`
}

// AudioTracks reads audio elementary streams for one program.
// An empty result means the PMT was not in the buffer yet.
func AudioTracks(data []byte, program int) []AudioTrack {
	pmtPID := 0
	for _, sec := range sections(data, 0) {
		if len(sec) < 12 || sec[0] != 0x00 {
			continue
		}
		pmtPID = patPMT(sec, program)
		if pmtPID != 0 {
			break
		}
	}
	if pmtPID == 0 {
		return nil
	}
	for _, sec := range sections(data, pmtPID) {
		if len(sec) < 12 || sec[0] != 0x02 {
			continue
		}
		if tracks := pmtAudio(sec); len(tracks) > 0 {
			measureAC3(data, tracks)
			return assignRoles(tracks)
		}
	}
	return nil
}

// descCaptionService is the ATSC caption_service_descriptor (A/65): a
// program that carries closed captions names them in its PMT.
const descCaptionService = 0x86

// HasCaptions reports a caption service descriptor in a program's PMT, in
// its program loop or on any of its streams.
func HasCaptions(data []byte, program int) bool {
	pmtPID := 0
	for _, sec := range sections(data, 0) {
		if len(sec) < 12 || sec[0] != 0x00 {
			continue
		}
		if pmtPID = patPMT(sec, program); pmtPID != 0 {
			break
		}
	}
	if pmtPID == 0 {
		return false
	}
	for _, sec := range sections(data, pmtPID) {
		if len(sec) < 12 || sec[0] != 0x02 {
			continue
		}
		info := int(sec[10]&0x0f)<<8 | int(sec[11])
		end := sectionEnd(sec)
		if 12+info > end {
			return false
		}
		if hasDesc(sec[12:12+info], descCaptionService) {
			return true
		}
		off := 12 + info
		for off+5 <= end {
			esLen := int(sec[off+3]&0x0f)<<8 | int(sec[off+4])
			es := off + 5
			if es+esLen > end {
				break
			}
			if hasDesc(sec[es:es+esLen], descCaptionService) {
				return true
			}
			off = es + esLen
		}
		return false
	}
	return false
}

// AudioLayout is the main sound's layout: surround (four channels or more:
// an AC-3 descriptor's 3/2 counts five, its LFE unsaid), stereo, mono, or
// empty when its width is unknown.
func AudioLayout(tracks []AudioTrack) string {
	main, ok := PickTrack(tracks, "main")
	if !ok {
		return ""
	}
	switch {
	case main.Channels >= 4:
		return "surround"
	case main.Channels >= 2:
		return "stereo"
	case main.Channels == 1:
		return "mono"
	}
	return ""
}

type rawAudio struct {
	pid       int
	codec     string
	lang      string
	audioType int // ISO-639 audio_type, -1 if absent
	bsmod     int // AC-3 bitstream mode, -1 if absent
	channels  int // mix width, 0 if unknown
	measured  bool
}

func pmtAudio(sec []byte) []rawAudio {
	info := int(sec[10]&0x0f)<<8 | int(sec[11])
	off := 12 + info
	end := sectionEnd(sec)
	var out []rawAudio
	for off+5 <= end {
		streamType := int(sec[off])
		pid := int(sec[off+1]&0x1f)<<8 | int(sec[off+2])
		esLen := int(sec[off+3]&0x0f)<<8 | int(sec[off+4])
		es := off + 5
		if es+esLen > end {
			break
		}
		desc := sec[es : es+esLen]
		off = es + esLen
		codec, ok := audioCodecOf(streamType, desc)
		if !ok {
			continue
		}
		lang, audioType := iso639(desc)
		bsmod, channels := ac3Meta(desc)
		out = append(out, rawAudio{
			pid: pid, codec: codec, lang: lang, audioType: audioType, bsmod: bsmod, channels: channels,
		})
	}
	return out
}

func audioCodecOf(streamType int, desc []byte) (string, bool) {
	switch streamType {
	case streamAC3:
		return "ac3", true
	case streamEAC3:
		return "eac3", true
	case streamLATM:
		return "aac_latm", true
	case streamAAC:
		return "aac", true
	case streamMP2, streamMP3:
		return "mp2", true
	case streamPriv:
		if hasDesc(desc, descEAC3) {
			return "eac3", true
		}
		if hasDesc(desc, descAC3) {
			return "ac3", true
		}
		if ac4Desc(desc) {
			return "ac4", true
		}
	}
	return "", false
}

// ac4Desc finds AC-4 by its registration ("AC-4", as an HDHomeRun sends
// ATSC 3.0) or by the DVB extension descriptor.
func ac4Desc(b []byte) bool {
	for off := 0; off+2 <= len(b); {
		t := int(b[off])
		n := int(b[off+1])
		off += 2
		if off+n > len(b) {
			return false
		}
		body := b[off : off+n]
		off += n
		if t == descRegistration && len(body) >= 4 && string(body[:4]) == "AC-4" {
			return true
		}
		if t == descExtension && len(body) > 0 && body[0] == extAC4 {
			return true
		}
	}
	return false
}

func hasDesc(b []byte, tag int) bool {
	for off := 0; off+2 <= len(b); {
		t := int(b[off])
		n := int(b[off+1])
		off += 2
		if off+n > len(b) {
			return false
		}
		if t == tag {
			return true
		}
		off += n
	}
	return false
}

func iso639(b []byte) (lang string, audioType int) {
	audioType = -1
	for off := 0; off+2 <= len(b); {
		tag := int(b[off])
		n := int(b[off+1])
		off += 2
		if off+n > len(b) {
			return "", -1
		}
		body := b[off : off+n]
		off += n
		if tag != descISO639 || len(body) < 4 {
			continue
		}
		return cleanLanguage(body[0:3]), int(body[3])
	}
	return "", -1
}

// cleanLanguage keeps an ISO 639-2 code a player can match. Stations send
// upper case, NUL padding, "und", and reserved codes.
func cleanLanguage(raw []byte) string {
	code := strings.ToLower(string(raw))
	for _, c := range code {
		if c < 'a' || c > 'z' {
			return ""
		}
	}
	switch {
	case code == "und", code == "zxx", code == "mis", code == "mul", code >= "qaa" && code <= "qtz":
		return ""
	}
	return code
}

// ac3Meta reads bitstream_mode and mix width from an AC-3 descriptor (tag 0x81).
// The third payload byte is bsmod (top 3 bits) then num_channels (A/52 Annex A).
func ac3Meta(b []byte) (bsmod, channels int) {
	bsmod = -1
	for off := 0; off+2 <= len(b); {
		tag := int(b[off])
		n := int(b[off+1])
		off += 2
		if off+n > len(b) {
			return -1, 0
		}
		body := b[off : off+n]
		off += n
		if tag == descAC3 && len(body) >= 3 {
			return int(body[2] >> 5), ac3ChannelCount(int(body[2]>>1) & 0x0f)
		}
	}
	return -1, 0
}

// ac3ChannelCount maps A/52 num_channels onto a mix width.
// 7 is 3/2 (the 5.1 bed without the LFE bit) and 13 is a service of up to 6 channels.
func ac3ChannelCount(code int) int {
	switch code {
	case 0, 2, 9:
		return 2
	case 1, 8:
		return 1
	case 3, 4, 10:
		return 3
	case 5, 6, 11:
		return 4
	case 7, 12:
		return 5
	case 13:
		return 6
	default:
		return 0
	}
}

// measureAC3 replaces descriptor mix info with the AC-3 frame header.
// A station can copy one descriptor onto every audio stream, so num_channels
// then says both mixes are 5.1. The frame's bsmod and acmod are the mix.
func measureAC3(data []byte, tracks []rawAudio) {
	index := map[int]int{}
	for i, t := range tracks {
		if t.codec == "ac3" {
			index[t.pid] = i
		}
	}
	if len(index) == 0 || len(data) < 188 {
		return
	}
	votes := map[int]map[[2]int]int{}
	for off := 0; off+188 <= len(data); {
		if !tsAligned(data, off) {
			off++
			continue
		}
		pid := int(data[off+1]&0x1f)<<8 | int(data[off+2])
		start := 4
		if data[off+3]&0x10 == 0 {
			off += 188
			continue
		}
		if data[off+3]&0x20 != 0 {
			start += 1 + int(data[off+4])
		}
		if _, ok := index[pid]; ok && start < 188 {
			pay := data[off+start : off+188]
			for i := 0; i+7 <= len(pay); i++ {
				bsmod, channels, ok := ac3Frame(pay[i:])
				if !ok {
					continue
				}
				if votes[pid] == nil {
					votes[pid] = map[[2]int]int{}
				}
				votes[pid][[2]int{bsmod, channels}]++
				i++
			}
		}
		off += 188
	}
	for pid, idx := range index {
		bsmod, channels, n, ok := majorityAC3(votes[pid])
		if !ok || n < 2 {
			continue
		}
		tracks[idx].bsmod = bsmod
		tracks[idx].channels = channels
		tracks[idx].measured = true
	}
}

func majorityAC3(votes map[[2]int]int) (bsmod, channels, n int, ok bool) {
	best, second := 0, 0
	var key [2]int
	for k, c := range votes {
		if c > best {
			second = best
			best = c
			key = k
			continue
		}
		if c > second {
			second = c
		}
	}
	if best < 2 || best <= second {
		return 0, 0, best, false
	}
	return key[0], key[1], best, true
}

func tsAligned(data []byte, off int) bool {
	if off+188 > len(data) || data[off] != 0x47 {
		return false
	}
	// A following packet that is not sync means this 0x47 was payload.
	if off+376 <= len(data) && data[off+188] != 0x47 {
		return false
	}
	return true
}

// ac3Frame reads bsmod and mix width from an AC-3 sync header at p.
// bsid above 10 is E-AC-3 and uses a different header.
func ac3Frame(p []byte) (bsmod, channels int, ok bool) {
	if len(p) < 7 || p[0] != 0x0b || p[1] != 0x77 {
		return 0, 0, false
	}
	bsid := int(p[5] >> 3)
	if bsid == 0 || bsid > 10 {
		return 0, 0, false
	}
	bsmod = int(p[5] & 0x07)
	acmod := int(p[6] >> 5)
	bit := 3
	if acmod&0x01 != 0 && acmod != 0x01 {
		bit += 2
	}
	if acmod&0x04 != 0 {
		bit += 2
	}
	if acmod == 0x02 {
		bit += 2
	}
	lfe := 0
	if bit <= 7 {
		lfe = int(p[6]>>(7-bit)) & 1
	}
	width := [...]int{2, 1, 2, 3, 3, 4, 4, 5}
	return bsmod, width[acmod] + lfe, true
}

// audioReady is false while two mains still share an unmeasured descriptor.
func audioReady(tracks []AudioTrack) bool {
	mains, measured := 0, 0
	for _, t := range tracks {
		if t.Role != "main" {
			continue
		}
		mains++
		if t.Measured {
			measured++
		}
	}
	if mains < 2 {
		return true
	}
	return measured == mains
}

func assignRoles(in []rawAudio) []AudioTrack {
	primary := ""
	for _, t := range in {
		if completeMain(t) && t.lang == "eng" {
			primary = "eng"
			break
		}
	}
	if primary == "" {
		for _, t := range in {
			if completeMain(t) {
				primary = t.lang
				break
			}
		}
	}
	mainAt := fullestMain(in, primary)
	out := make([]AudioTrack, 0, len(in))
	for i, t := range in {
		role := ""
		switch {
		case describedAudio(t):
			role = "described"
		case i == mainAt:
			role = "main"
		case fullMix(t) && sameMix(t, primary):
			// A second complete main is still a full mix. 41.1's unlabeled
			// extra English stereo is not one of these: it has no bsmod.
			role = "main"
		case t.lang != "" && t.lang != primary:
			role = "language"
		default:
			role = "described"
		}
		out = append(out, AudioTrack{
			PID: t.pid, Language: t.lang, Role: role, Codec: t.codec,
			Label: audioLabel(role, t.lang), Channels: t.channels, Measured: t.measured,
		})
	}
	if mainAt < 0 && len(out) > 0 {
		for i := range out {
			if out[i].Role != "described" {
				out[i].Role = "main"
				out[i].Label = audioLabel("main", out[i].Language)
				break
			}
		}
	}
	return out
}

func sameMix(t rawAudio, primary string) bool {
	return primary == "" || t.lang == primary || t.lang == ""
}

func describedAudio(t rawAudio) bool {
	return t.bsmod == 2 || t.audioType == 3
}

// fullMix is an AC-3 complete main (bsmod 0). An absent bsmod is not one.
func fullMix(t rawAudio) bool {
	return t.bsmod == 0 && !describedAudio(t)
}

// fullestMain is the complete main passthrough should keep. Among same-language
// complete mains, the widest mix wins, so a stereo bed does not take 5.1's place.
// With no complete main, the first unlabeled main is used.
func fullestMain(in []rawAudio, primary string) int {
	best, bestCh := -1, -1
	for i, t := range in {
		if !fullMix(t) || !sameMix(t, primary) {
			continue
		}
		if best < 0 || t.channels > bestCh {
			best, bestCh = i, t.channels
		}
	}
	if best >= 0 {
		return best
	}
	for i, t := range in {
		if describedAudio(t) || !completeMain(t) || !sameMix(t, primary) {
			continue
		}
		return i
	}
	return -1
}

func completeMain(t rawAudio) bool {
	return t.bsmod <= 0 && !describedAudio(t)
}

func audioLabel(role, lang string) string {
	name := languageName(lang)
	switch role {
	case "language":
		if name != "" {
			return name
		}
		return "Second language"
	case "described":
		return "Described video"
	default:
		if name != "" {
			return name
		}
		return "Main"
	}
}

func languageName(code string) string {
	switch code {
	case "eng":
		return "English"
	case "spa":
		return "Spanish"
	case "fra", "fre":
		return "French"
	case "deu", "ger":
		return "German"
	case "zho", "chi":
		return "Chinese"
	case "kor":
		return "Korean"
	case "jpn":
		return "Japanese"
	default:
		return ""
	}
}

// swapSounds is tracks for a station that labels its two languages the wrong
// way round (the stored SoundSwapped choice): the second-language track takes
// the main track's place, language, and label, and the main one takes its.
// A program without both keeps its tracks.
func swapSounds(tracks []AudioTrack) []AudioTrack {
	main := slices.IndexFunc(tracks, func(t AudioTrack) bool { return t.Role == "main" })
	other := slices.IndexFunc(tracks, func(t AudioTrack) bool { return t.Role == "language" })
	if main < 0 || other < 0 {
		return tracks
	}
	out := slices.Clone(tracks)
	a, b := out[main], out[other]
	out[main].PID, out[main].Codec, out[main].Channels, out[main].Measured = b.PID, b.Codec, b.Channels, b.Measured
	out[other].PID, out[other].Codec, out[other].Channels, out[other].Measured = a.PID, a.Codec, a.Channels, a.Measured
	return out
}

// channelTracks reads a program's audio as this feed's channel plays it.
// The caller holds h.mu: a sound check can change the choice.
func (f *feed) channelTracks(data []byte, program int) []AudioTrack {
	return f.viewTracks(AudioTracks(data, program))
}

// viewTracks is tracks as the PMT labels them, as the channel plays them.
// The caller holds h.mu.
func (f *feed) viewTracks(tracks []AudioTrack) []AudioTrack {
	if f.channel.SoundSwapped {
		return swapSounds(tracks)
	}
	return tracks
}

// PickTrack returns the track with the requested role.
// role is main, language, or described. An unknown role picks main.
// Main prefers the widest mix, so passthrough keeps a 5.1 complete main
// when a stereo complete main is also present.
func PickTrack(tracks []AudioTrack, role string) (AudioTrack, bool) {
	if role == "" || role == "auto" {
		role = "main"
	}
	found := false
	var best AudioTrack
	for _, t := range tracks {
		if t.Role != role {
			continue
		}
		if !found || (role == "main" && t.Channels > best.Channels) {
			best = t
			found = true
		}
	}
	if found {
		return best, true
	}
	if role != "main" {
		return AudioTrack{}, false
	}
	if len(tracks) > 0 {
		return tracks[0], true
	}
	return AudioTrack{}, false
}

func trackLog(tracks []AudioTrack) string {
	parts := make([]string, len(tracks))
	for i, t := range tracks {
		if t.Channels > 0 {
			parts[i] = fmt.Sprintf("%s pid %d %s %dch", t.Role, t.PID, t.Label, t.Channels)
			continue
		}
		parts[i] = fmt.Sprintf("%s pid %d %s", t.Role, t.PID, t.Label)
	}
	return strings.Join(parts, ", ")
}

func trackRole(want Rendition) string {
	switch want.Track {
	case "lang":
		return "language"
	case "vi":
		return "described"
	}
	return "main"
}

// soundPID is the PID of the sound an encode of want maps, or 0 when the
// program map has not been read.
func (f *feed) soundPID(want Rendition) int {
	if src := f.sourceFor(want); src.AudioPID > 0 {
		return src.AudioPID
	}
	if t, ok := PickTrack(f.tracks, trackRole(want)); ok {
		return t.PID
	}
	return 0
}

func (f *feed) sourceFor(want Rendition) Source {
	src := f.source
	// Before this tune's PMT is read, the tracks stored from the last tune
	// pick the stream, so the first encode already names the right PID and
	// the PMT that agrees does not restart it.
	tracks := f.tracks
	if len(tracks) == 0 {
		tracks = f.stored
	}
	if t, ok := PickTrack(tracks, trackRole(want)); ok {
		// Always name the chosen stream's PID. ffmpeg's first audio stream
		// (0:a:0) is not always the PMT's first track, so on a channel with a
		// second-language track it could play the Spanish commentary.
		src.AudioPID = t.PID
		if f.channel.SoundSwapped {
			src.AudioLang = t.Language
		}
		if t.Codec != "" {
			src.AudioCodec = strings.ToUpper(t.Codec)
		}
	}
	return src
}

// extrasLocked lists the sound tracks an encode carries after its main one.
// A 540 or 360 picture is a tile or data saver and carries one sound. A track
// goes in only once an AC-3 frame measured it, on this tune or the last one:
// a listed stream that never sends a packet can stop ffmpeg.
func (h *Hub) extrasLocked(f *feed, want Rendition) []AudioTrack {
	want = want.normalized()
	if !h.Alternates || f.plain || want.Audio == "none" || want.Video == "540" || want.Video == "360" {
		return nil
	}
	// A playlist or URL source has no PMT of ours to map by PID.
	if m := muxOf(h, f); m == nil || m.input != "" {
		return nil
	}
	tracks := f.tracks
	if len(tracks) == 0 {
		tracks = f.stored
	}
	if len(tracks) == 0 {
		return nil
	}
	// Without a PID the encode maps the program's first audio stream.
	main := f.sourceFor(want).AudioPID
	if main == 0 {
		main = tracks[0].PID
	}
	var out []AudioTrack
	for _, t := range tracks {
		if t.PID == main {
			continue
		}
		if !t.Measured {
			i := slices.IndexFunc(f.stored, func(s AudioTrack) bool {
				return s.PID == t.PID && s.Codec == t.Codec && s.Measured
			})
			if i < 0 {
				continue
			}
			t.Channels = f.stored[i].Channels
			t.Measured = true
		}
		out = append(out, t)
	}
	return out
}

// mainServesLocked reports whether the main encode serves a player that
// switches sound in place and asked for a rendition track ("lang", "vi"): the
// encode carries that track among its extras, or the channel's known tracks
// have none in that role, so a separate encode would play the main sound too.
// A running encode keeps the extras it started with.
func (h *Hub) mainServesLocked(f *feed, main Rendition, track string) bool {
	role := map[string]string{"lang": "language", "vi": "described"}[track]
	if role == "" {
		return false
	}
	known := f.tracks
	if len(known) == 0 {
		known = f.stored
	}
	if _, ok := PickTrack(known, role); len(known) > 0 && !ok {
		return true
	}
	extras := h.extrasLocked(f, main)
	if r := f.renditions[main.Key()]; r != nil {
		extras = r.extras
	}
	_, ok := PickTrack(extras, role)
	return ok
}

// trackWindow is how long a tune reads its audio before storing it.
var trackWindow = 8 * time.Second

// keptExtras is the part of r's extras that the PMT, once read, still lists
// as the same track and not as the main. The first encode of a tune maps
// stored PIDs, and a station can renumber them.
func keptExtras(f *feed, r *rendition) []AudioTrack {
	if len(f.tracks) == 0 || len(r.extras) == 0 {
		return r.extras
	}
	main := f.sourceFor(r.spec).AudioPID
	if main == 0 {
		main = f.tracks[0].PID
	}
	var out []AudioTrack
	for _, t := range r.extras {
		same := slices.ContainsFunc(f.tracks, func(p AudioTrack) bool {
			return p.PID == t.PID && p.Codec == t.Codec && p.Language == t.Language && p.Role == t.Role
		})
		if same && t.PID != main {
			out = append(out, t)
		}
	}
	return out
}

// savedTrack is AudioTrack as stored. The API hides the measured width.
type savedTrack struct {
	PID      int    `json:"pid"`
	Language string `json:"language,omitempty"`
	Role     string `json:"role"`
	Codec    string `json:"codec"`
	Label    string `json:"label"`
	Channels int    `json:"channels,omitempty"`
	Measured bool   `json:"measured,omitempty"`
}

func loadTracks(raw string) []AudioTrack {
	var saved []savedTrack
	if raw == "" || json.Unmarshal([]byte(raw), &saved) != nil {
		return nil
	}
	out := make([]AudioTrack, len(saved))
	for i, t := range saved {
		out[i] = AudioTrack{PID: t.PID, Language: t.Language, Role: t.Role, Codec: t.Codec, Label: t.Label, Channels: t.Channels, Measured: t.Measured}
	}
	return out
}

func encodeTracks(tracks []AudioTrack) string {
	saved := make([]savedTrack, len(tracks))
	for i, t := range tracks {
		saved[i] = savedTrack{PID: t.PID, Language: t.Language, Role: t.Role, Codec: t.Codec, Label: t.Label, Channels: t.Channels, Measured: t.Measured}
	}
	b, _ := json.Marshal(saved)
	return string(b)
}

// ac4Widths reads each AC-4 track's width with ffprobe. The PMT does not say
// it, and only a decoder reads AC-4's table of contents. An ffmpeg without
// the decoder reports nothing, and the tracks stay unmeasured.
func ac4Widths(tool string, tracks []AudioTrack, data []byte) map[int]int {
	if tool == "" || len(data) == 0 || !slices.ContainsFunc(tracks, func(t AudioTrack) bool { return t.Codec == "ac4" && !t.Measured }) {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, tool, "-v", "error", "-probesize", "8000000", "-analyzeduration", "3000000",
		"-f", "mpegts", "-show_entries", "stream=id,codec_name,channels", "-of", "json", "-i", "pipe:0")
	cmd.Stdin = bytes.NewReader(data)
	out, err := cmd.Output()
	if err != nil {
		return nil
	}
	return ac4WidthsFrom(out)
}

func ac4WidthsFrom(raw []byte) map[int]int {
	var rep struct {
		Streams []struct {
			ID       string `json:"id"`
			Codec    string `json:"codec_name"`
			Channels int    `json:"channels"`
		} `json:"streams"`
	}
	if json.Unmarshal(raw, &rep) != nil {
		return nil
	}
	out := map[int]int{}
	for _, s := range rep.Streams {
		pid, err := strconv.ParseInt(s.ID, 0, 32)
		if err != nil || s.Codec != "ac4" || s.Channels <= 0 {
			continue
		}
		out[int(pid)] = s.Channels
	}
	return out
}

// savePictureHeight stores the tune's picture height so the next watch can
// tell whether a player can show the broadcast as sent.
func (h *Hub) savePictureHeight(m *mux, f *feed) {
	p, ok := m.picture(f.program)
	if !ok || p.Height == f.channel.PictureHeight || h.Store == nil {
		return
	}
	if err := h.Store.SetChannelPictureHeight(context.Background(), f.channel.ID, p.Height); err != nil {
		slog.Warn(fmt.Sprintf("store picture height for %s: %v", f.channel.GuideNumber, err))
	}
}

// allMeasured is true once every AC-3 track has had a frame read.
func allMeasured(tracks []AudioTrack) bool {
	for _, t := range tracks {
		if t.Codec == "ac3" && !t.Measured {
			return false
		}
	}
	return len(tracks) > 0
}

// saveTracks stores the program's audio once every AC-3 track is measured,
// or what was measured when the window ends, so the next tune's first encode
// can carry the other tracks at once. A track that sent nothing is stored
// unmeasured and stops vouching for itself. Running encodes are left alone.
func (h *Hub) saveTracks(m *mux, f *feed, window time.Duration) {
	deadline := time.Now().Add(window)
	id := f.channel.ID
	var tracks []AudioTrack
	for time.Now().Before(deadline) {
		h.mu.Lock()
		gone := h.channels[id] != f
		h.mu.Unlock()
		if gone {
			return
		}
		full := m.pictureFull()
		tracks = AudioTracks(m.pictureBytes(), f.program)
		// AC-4 is measured by a decoder, which wants more than the PMT.
		ac4 := slices.ContainsFunc(tracks, func(t AudioTrack) bool { return t.Codec == "ac4" })
		if allMeasured(tracks) && !ac4 || full {
			break
		}
		time.Sleep(250 * time.Millisecond)
	}
	h.savePictureHeight(m, f)
	if len(tracks) == 0 {
		return
	}
	if widths := ac4Widths(FFProbePath(h.FFmpeg), tracks, m.pictureBytes()); len(widths) > 0 {
		for i, t := range tracks {
			if n := widths[t.PID]; n > 0 && t.Codec == "ac4" {
				tracks[i].Channels = n
				tracks[i].Measured = true
			}
		}
	}
	// The view and the stored copy are set together: a sound check can
	// trade the tracks meanwhile.
	h.mu.Lock()
	tracks = f.viewTracks(tracks)
	raw := encodeTracks(tracks)
	same := h.channels[id] == f && encodeTracks(f.stored) == raw
	if h.channels[id] == f {
		f.stored = tracks
	}
	h.mu.Unlock()
	if err := h.Store.SetChannelStreamInfo(context.Background(), id, HasCaptions(m.pictureBytes(), f.program), AudioLayout(tracks)); err != nil {
		slog.Warn(fmt.Sprintf("store stream info for %s: %v", f.channel.GuideNumber, err))
	}
	if same {
		return
	}
	if err := h.Store.SetChannelAudioTracks(context.Background(), id, raw); err != nil {
		slog.Warn(fmt.Sprintf("store audio tracks for %s: %v", f.channel.GuideNumber, err))
	}
}

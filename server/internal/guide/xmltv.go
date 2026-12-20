package guide

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os/exec"
	"strconv"
	"strings"
	"time"

	"broadwave/internal/fetchguard"
	"broadwave/internal/hdhr"
	"broadwave/internal/store"
)

type tv struct {
	XMLName    xml.Name    `xml:"tv"`
	Channels   []channel   `xml:"channel"`
	Programmes []programme `xml:"programme"`
}

type iconEl struct {
	Src    string `xml:"src,attr"`
	Width  string `xml:"width,attr"`
	Height string `xml:"height,attr"`
}

type channel struct {
	ID    string   `xml:"id,attr"`
	Names []string `xml:"display-name"`
	Icons []iconEl `xml:"icon"`
}

type episodeNum struct {
	System string `xml:"system,attr"`
	Value  string `xml:",chardata"`
}

type programme struct {
	Start   string           `xml:"start,attr"`
	Stop    string           `xml:"stop,attr"`
	Channel string           `xml:"channel,attr"`
	Title   []string         `xml:"title"`
	Sub     []string         `xml:"sub-title"`
	Desc    []string         `xml:"desc"`
	Cats    []string         `xml:"category"`
	EpNums  []episodeNum     `xml:"episode-num"`
	Icons   []iconEl         `xml:"icon"`
	Images  []programmeImage `xml:"image"`
	Date    string           `xml:"date"`
	Series  string           `xml:"series-id"`
	Rating  *struct {
		Value string `xml:"value"`
	} `xml:"rating"`
	Credits *struct {
		Actors []string `xml:"actor"`
	} `xml:"credits"`
	New      *struct{} `xml:"new"`
	Shown    *struct{} `xml:"previously-shown"`
	Live     *struct{} `xml:"live"`
	Premiere *struct{} `xml:"premiere"`
	Finale   *struct{} `xml:"finale"`
	Video    *struct {
		Quality string `xml:"quality"`
	} `xml:"video"`
	Audio *struct {
		Stereo string `xml:"stereo"`
	} `xml:"audio"`
	Subtitles []struct {
		Type string `xml:"type,attr"`
	} `xml:"subtitles"`
}

// features reads a programme's picture, sound, and closed captions. Captions
// are subtitles of type teletext, or of no type; onscreen subtitles are part
// of the picture, and deaf-signed is sign language.
func (p programme) features() (video, audio string, cc bool) {
	if p.Video != nil {
		video = VideoQuality(p.Video.Quality)
	}
	if p.Audio != nil {
		audio = AudioLayout(p.Audio.Stereo)
	}
	for _, sub := range p.Subtitles {
		switch strings.ToLower(strings.TrimSpace(sub.Type)) {
		case "", "teletext":
			cc = true
		}
	}
	return video, audio, cc
}

// PullURL reads an XMLTV document from an http address the user supplied.
func PullURL(ctx context.Context, rawURL string) ([]byte, error) {
	rawURL = strings.TrimSpace(rawURL)
	if !strings.HasPrefix(rawURL, "https://") && !strings.HasPrefix(rawURL, "http://") {
		return nil, fmt.Errorf("the guide address needs to start with http")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Broadwave/0.1")
	req.Header.Set("Accept-Encoding", "gzip")
	res, err := fetchguard.Do(req, 0)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("guide returned %s", res.Status)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, int64(maxGuide)))
	if err != nil {
		return nil, err
	}
	return inflateGuide(body, res.Header.Get("Content-Encoding"), rawURL)
}

func inflateGuide(body []byte, encoding, rawURL string) ([]byte, error) {
	gzipped := strings.EqualFold(encoding, "gzip") || strings.HasSuffix(strings.ToLower(rawURL), ".gz")
	if !gzipped && len(body) >= 2 && body[0] == 0x1f && body[1] == 0x8b {
		gzipped = true
	}
	if xzCompressed(body, encoding, rawURL) {
		return inflateXZ(body)
	}
	if !gzipped {
		return body, nil
	}
	gz, err := gzip.NewReader(bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	defer gz.Close()
	return readCapped(gz, maxGuide)
}

// maxGuide is the largest guide text kept after decompression. Two weeks of
// listings for 500 channels is well under it; a compression bomb is not.
var maxGuide = 512 << 20

func readCapped(r io.Reader, n int) ([]byte, error) {
	out, err := io.ReadAll(io.LimitReader(r, int64(n)+1))
	if err != nil {
		return nil, err
	}
	if len(out) > n {
		return nil, fmt.Errorf("this guide is too large")
	}
	return out, nil
}

func xzCompressed(body []byte, encoding, rawURL string) bool {
	if strings.EqualFold(encoding, "xz") || strings.HasSuffix(strings.ToLower(rawURL), ".xz") {
		return true
	}
	return len(body) >= 6 && body[0] == 0xfd && body[1] == 0x37 && body[2] == 0x7a && body[3] == 0x58 && body[4] == 0x5a && body[5] == 0x00
}

func inflateXZ(body []byte) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "xz", "--memlimit-decompress=256MiB", "-dc")
	cmd.Stdin = bytes.NewReader(body)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, fmt.Errorf("this guide is xz compressed and xz is not available")
	}
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("this guide is xz compressed and xz is not available")
	}
	out, readErr := io.ReadAll(io.LimitReader(stdout, int64(maxGuide)+1))
	tooBig := len(out) > maxGuide
	if tooBig && cmd.Process != nil {
		_ = cmd.Process.Kill()
	}
	waitErr := cmd.Wait()
	if tooBig {
		return nil, fmt.Errorf("this guide is too large")
	}
	if readErr != nil || waitErr != nil {
		return nil, fmt.Errorf("this guide is xz compressed and xz is not available")
	}
	return out, nil
}

// Pull asks SiliconDust for XMLTV. DeviceAuth is read for this call and not returned.
// requestError drops the address from a failed request: it carries the DeviceAuth,
// and the error is logged and stored.
func requestError(err error) error {
	var uerr *url.Error
	if errors.As(err, &uerr) {
		err = uerr.Err
	}
	return fmt.Errorf("guide request: %w", err)
}

// deviceAuth asks each tuner in turn and keeps the first DeviceAuth offered,
// so one tuner that is unplugged or gone does not leave the guide empty.
func deviceAuth(ctx context.Context, client *hdhr.Client, bases []string) (string, error) {
	if client == nil {
		client = &hdhr.Client{}
	}
	err := errors.New("no tuner")
	for _, base := range bases {
		auth, askErr := client.DeviceAuth(ctx, base)
		switch {
		case askErr != nil:
			err = askErr
		case auth == "":
			err = fmt.Errorf("tuner did not offer guide access")
		default:
			return auth, nil
		}
	}
	return "", err
}

func Pull(ctx context.Context, client *hdhr.Client, bases ...string) ([]byte, error) {
	auth, err := deviceAuth(ctx, client, bases)
	if err != nil {
		return nil, err
	}
	u := "https://api.hdhomerun.com/api/xmltv?DeviceAuth=" + url.QueryEscape(auth)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Broadwave/0.1")
	req.Header.Set("Accept-Encoding", "gzip")
	var res *http.Response
	for attempt := 0; attempt < 2; attempt++ {
		res, err = fetchguard.Do(req, 0)
		if err != nil {
			return nil, requestError(err)
		}
		if res.StatusCode == http.StatusOK {
			break
		}
		res.Body.Close()
		if attempt == 1 {
			return nil, fmt.Errorf("guide returned %s", res.Status)
		}
		req, err = http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", "Broadwave/0.1")
		req.Header.Set("Accept-Encoding", "gzip")
	}
	defer res.Body.Close()
	var reader io.Reader = res.Body
	if res.Header.Get("Content-Encoding") == "gzip" {
		gz, err := gzip.NewReader(res.Body)
		if err != nil {
			return nil, err
		}
		defer gz.Close()
		reader = gz
	}
	body, err := readCapped(reader, maxGuide)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("guide returned %s", res.Status)
	}
	return body, nil
}

// ErrNoPrograms is a guide document that read without error but listed no
// program with a time that could be read: an empty feed, or one in a format
// this reader does not know. The listings it would replace stay.
var ErrNoPrograms = errors.New("the XMLTV link gave no programs")

// Parse reads an XMLTV document into rows for the lineup channels it matches.
// A document with no readable program is ErrNoPrograms, even when it
// matches no channel, so a broken feed is not mistaken for a quiet one.
func Parse(data []byte, channels []store.Channel) ([]store.Airing, map[int64]string, error) {
	var doc tv
	if err := unmarshalXMLTV(data, &doc); err != nil {
		return nil, nil, err
	}
	xmlToChannel := assign(doc.Channels, channels)
	art := map[int64]string{}
	for _, ch := range doc.Channels {
		id := xmlToChannel[ch.ID]
		if id == 0 || art[id] != "" {
			continue
		}
		if src := iconURL(ch.Icons); src != "" {
			art[id] = src
		}
	}
	var out []store.Airing
	readable := 0
	for _, p := range doc.Programmes {
		start, err1 := parseWhen(p.Start)
		end, err2 := parseWhen(p.Stop)
		if err1 != nil || err2 != nil || !end.After(start) {
			continue
		}
		readable++
		channelID := xmlToChannel[p.Channel]
		if channelID == 0 {
			continue
		}
		programID, label, season, episode := episodeDetail(p.EpNums)
		imageURL, imageW, imageH := p.picture()
		video, audio, cc := p.features()
		out = append(out, store.Airing{
			Video: video, Audio: audio, CC: cc,
			ChannelID: channelID, Title: first(p.Title), Subtitle: first(p.Sub),
			Description: first(p.Desc), Category: joinCats(p.Cats), ProgramID: programID,
			ImageURL: imageURL, ImageWidth: imageW, ImageHeight: imageH, Season: season, Episode: episode, EpisodeLabel: label,
			OriginalAir: originalAir(p.Date), SeriesID: strings.TrimSpace(p.Series),
			New: p.New != nil && p.Shown == nil, Live: p.Live != nil, Premiere: p.Premiere != nil, Finale: p.Finale != nil,
			Rating: ratingValue(p.Rating), Cast: castList(p.Credits), Start: start, End: end,
		})
	}
	if readable == 0 {
		return nil, art, ErrNoPrograms
	}
	return out, art, nil
}

func iconURL(icons []iconEl) string {
	src, _, _ := PickIcon(icons)
	return src
}

func cleanIcon(src string) string {
	src = strings.TrimSpace(src)
	if len(src) > 500 {
		return ""
	}
	if strings.HasPrefix(src, "https://") || strings.HasPrefix(src, "http://") {
		return src
	}
	return ""
}

func joinCats(cats []string) string {
	var parts []string
	for _, cat := range cats {
		cat = strings.TrimSpace(cat)
		if cat != "" {
			parts = append(parts, cat)
		}
	}
	return strings.Join(parts, ", ")
}

func episodeDetail(nums []episodeNum) (programID, label string, season, episode int) {
	for _, num := range nums {
		value := strings.TrimSpace(num.Value)
		if value == "" {
			continue
		}
		switch strings.ToLower(num.System) {
		case "dd_progid", "":
			if programID == "" {
				programID = value
			}
		case "onscreen":
			label = value
		case "xmltv_ns":
			season, episode = xmltvNS(value)
		}
	}
	return programID, label, season, episode
}

// xmltvNS is zero-based season.episode.part. Empty parts stay unknown.
func xmltvNS(value string) (int, int) {
	parts := strings.Split(value, ".")
	read := func(i int) int {
		if i >= len(parts) {
			return 0
		}
		n, err := strconv.Atoi(strings.TrimSpace(parts[i]))
		if err != nil || n < 0 {
			return 0
		}
		return n + 1
	}
	return read(0), read(1)
}

func originalAir(value string) string {
	value = strings.TrimSpace(value)
	digits := 0
	for _, r := range value {
		if r < '0' || r > '9' {
			break
		}
		digits++
	}
	if digits >= 8 {
		return value[:4] + "-" + value[4:6] + "-" + value[6:8]
	}
	if digits >= 4 {
		return value[:4]
	}
	return ""
}

func ratingValue(r *struct {
	Value string `xml:"value"`
}) string {
	if r == nil {
		return ""
	}
	return strings.TrimSpace(r.Value)
}

func castList(c *struct {
	Actors []string `xml:"actor"`
}) string {
	if c == nil {
		return ""
	}
	var names []string
	for _, name := range c.Actors {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		names = append(names, name)
		if len(names) == 8 {
			break
		}
	}
	return strings.Join(names, ", ")
}

// parseWhen reads an XMLTV time: YYYYMMDDhhmm with optional seconds, then
// an optional offset written +hhmm or +hh:mm, with or without a space before
// it. No offset is UTC, as the XMLTV format says.
func parseWhen(value string) (time.Time, error) {
	value = strings.TrimSpace(value)
	digits := 0
	for digits < len(value) && value[digits] >= '0' && value[digits] <= '9' {
		digits++
	}
	var layout string
	switch digits {
	case 14:
		layout = "20060102150405"
	case 12:
		layout = "200601021504"
	default:
		return time.Time{}, fmt.Errorf("guide time %q", value)
	}
	at, err := time.Parse(layout, value[:digits])
	if err != nil {
		return time.Time{}, err
	}
	zone := strings.TrimSpace(value[digits:])
	if zone == "" || zone == "Z" || strings.EqualFold(zone, "UTC") || strings.EqualFold(zone, "GMT") {
		return at, nil
	}
	zone = strings.Replace(zone, ":", "", 1)
	if len(zone) != 5 || (zone[0] != '+' && zone[0] != '-') {
		return time.Time{}, fmt.Errorf("guide time %q", value)
	}
	hours, err1 := strconv.Atoi(zone[1:3])
	mins, err2 := strconv.Atoi(zone[3:5])
	if err1 != nil || err2 != nil || hours > 14 || mins > 59 {
		return time.Time{}, fmt.Errorf("guide time %q", value)
	}
	offset := hours*3600 + mins*60
	if zone[0] == '-' {
		offset = -offset
	}
	return time.Date(at.Year(), at.Month(), at.Day(), at.Hour(), at.Minute(), at.Second(), 0, time.FixedZone("", offset)), nil
}

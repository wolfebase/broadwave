package live

import (
	"strings"
	"testing"
)

func TestLATMRequiresDecoding(t *testing.T) {
	codec, ok := audioCodecOf(streamLATM, nil)
	if !ok || lineupCodec(codec) != "AAC_LATM" {
		t.Fatalf("PMT LATM: %q", codec)
	}
	caps := Caps{Audio: []string{"ac3", "aac"}}
	for _, name := range []string{codec, "AAC-LATM", "AAC_LATM"} {
		src := Source{VideoCodec: "MPEG2", AudioCodec: name}
		if got := Decide(src, caps, Prefs{}).Rendition.Audio; got != "aac2" {
			t.Fatalf("%s picked %s", name, got)
		}
		args := strings.Join(RenditionArgs(0, src, Rendition{Audio: "copy", Video: "1080"}, "libx264", ""), " ")
		if strings.Contains(args, "aac_adtstoasc") || !strings.Contains(args, "-c:a aac") {
			t.Fatal(args)
		}
	}
	if causeOf([]string{"[out#0/mp4] Error initializing bitstream filter: aac_adtstoasc"}) != causeParams {
		t.Fatal("stale AAC copy must retry with conversion")
	}
	if c, _ := audioCodecOf(streamAAC, nil); c != "aac" {
		t.Fatalf("ADTS changed to %s", c)
	}
}

func TestEvenVolumeKeepsBroadcastSampleRateAndMix(t *testing.T) {
	for width, want := range map[int]string{1: "aac2", 2: "aac2", 6: "aac6"} {
		src := Source{VideoCodec: "MPEG2", AudioCodec: "AC3", AudioChannels: width}
		r := Decide(src, Caps{Audio: []string{"ac3", "aac"}}, Prefs{Even: true}).Rendition
		args := strings.Join(RenditionArgs(0, src, r, "libx264", ""), " ")
		if r.Audio != want || !strings.Contains(args, "-ar 48000") || !strings.Contains(args, "loudnorm=") {
			t.Fatalf("width %d: %v, %s", width, r, args)
		}
	}
}

func TestTVRetainsMeasuredSurroundOnConversion(t *testing.T) {
	src := Source{VideoCodec: "H264", AudioChannels: 6, AudioCodec: "AAC_LATM"}
	caps := Caps{Platform: "tvos", Audio: []string{"aac", "ac3"}}
	for _, test := range []struct {
		p    Prefs
		want string
	}{{Prefs{}, "aac6"}, {Prefs{Quality: "saver"}, "aac2"}, {Prefs{Audio: "stereo"}, "aac2"}} {
		if got := Decide(src, caps, test.p).Rendition.Audio; got != test.want {
			t.Fatalf("%+v: %s", test.p, got)
		}
	}
}

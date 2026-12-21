package realtime

import (
	"encoding/json"
	"testing"
	"time"
)

func TestTimingNeedsCurrentPlaybackFromEveryMember(t *testing.T) {
	b := NewBus()
	now := time.Now()
	b.SetClock(func() time.Time { return now })
	const room = "channel:73"
	add := func(id string) *client {
		c := &client{rooms: map[string]bool{room: true}, send: make(chan []byte, 10), here: Presence{ID: id, Kind: "appletv"}}
		b.clients[c] = struct{}{}
		b.Rooms.Join(room, 73, 0)
		return c
	}
	a := add("aaaaaaaa1")
	z := add("bbbbbbbb2")
	st, _ := b.Rooms.State(room)
	pulse := func(c *client, state string, ms int) {
		now = now.Add(250 * time.Millisecond)
		msg, _ := json.Marshal(reading{Room: room, Version: st.Version, Mode: "auto", State: state, Drift: &ms, Correction: "none"})
		b.pulse(c, msg)
	}
	check := func(want bool) {
		t.Helper()
		got := b.timingLocked(st, now)
		if got.Aligned != want || len(got.Screens) != 2 || got.Screens[0].ID != "aaaaaaaa" {
			t.Fatalf("want aligned %t, got %+v", want, got)
		}
	}
	pulse(a, "locked", 20)
	check(false)
	for _, state := range []string{"manual", "lost", "paused", "rewound", "waiting", "syncing"} {
		pulse(z, state, 0)
		check(false)
	}
	pulse(z, "locked", -30)
	check(false)
	pulse(z, "locked", -29)
	check(true)
	now = now.Add(readingLifetime)
	check(false)
	pulse(a, "locked", 10)
	pulse(z, "locked", 10)
	check(true)
	st, _ = b.Rooms.Apply(room, Command{Action: "syncall"})
	check(false)
	b.setMember(z, room, false)
	pulse(z, "locked", 20)
	if len(z.readings) != 0 {
		t.Fatal("reading survived leaving")
	}
}

func TestJoinPreservesPlayingClockAndBoundsLateCorrection(t *testing.T) {
	r, _ := fixedRooms(time.Now())
	const room = "channel:4"
	st := r.Join(room, 4, 0)
	now := st.AnchorServer
	st, _ = r.Apply(room, Command{Action: "ahead", MediaTime: now - 4300})
	drift := int(now - 4300 - st.Target(now))
	fixed, ok := r.followSolo(room, st.Version, drift)
	if !ok || fixed.Target(now) != now-4300 {
		t.Fatal(fixed, drift)
	}
	st = r.Join(room, 4, 0)
	if st.Target(now) != fixed.Target(now) {
		t.Fatal("join moved the playing TV")
	}
	if _, ok := r.followSolo(room, st.Version, 300); ok {
		t.Fatal("shared clock moved")
	}
	settle := func(v int, gap float64) {
		st, _ = r.Apply(room, Command{Action: "settle", MediaTime: st.Target(now) - gap, Version: v})
	}
	settle(st.Version-1, 200)
	settle(st.Version, 9655)
	if st.Version != fixed.Version {
		t.Fatal("stale or excessive change")
	}
	settle(st.Version, 350)
	settle(st.Version, 300)
	if st.Target(now) != now-4650 {
		t.Fatal("second step", st)
	}
}

func TestTimingLogExcludesMediaAndScreenNames(t *testing.T) {
	for _, k := range []string{"name", "error", "url", "screen", "token"} {
		if reportField(k) {
			t.Fatal(k)
		}
	}
}

func TestNegotiatingRequiresTwoPlayableBuffers(t *testing.T) {
	b := NewBus()
	now := time.Now()
	b.SetClock(func() time.Time { return now })
	const room = "channel:5"
	peer := func(status string, drift int) *client {
		c := &client{rooms: map[string]bool{room: true}, readings: map[string]reading{room: {State: status, Version: 5, Drift: &drift, at: now, Buffer: 900}}}
		b.clients[c] = struct{}{}
		return c
	}
	a, z := peer("locked", 0), peer("syncing", -220)
	if !b.canSettleLocked(z, room, 5) || b.canSettleLocked(a, room, 5) || b.canSettleLocked(z, room, 6) {
		t.Fatal("incorrect negotiation")
	}
	p := a.readings[room]
	p.Buffer = 100
	a.readings[room] = p
	if b.canSettleLocked(z, room, 5) {
		t.Fatal("unplayable")
	}
	p.Buffer = 1200
	a.readings[room] = p
	now = now.Add(5 * time.Second)
	if b.canSettleLocked(z, room, 5) {
		t.Fatal("stale")
	}
}

func TestMeasuredScreensCanAgreeBehindTheClock(t *testing.T) {
	r, _ := fixedRooms(time.Now())
	const room = "channel:32"
	st := r.Join(room, 32, 0)
	st, _ = r.Apply(room, Command{Action: "ahead", MediaTime: st.AnchorServer - 6100})
	if _, ok := r.followSolo(room, st.Version, -700); ok {
		t.Fatal("followed an unbounded solo delay")
	}
	if _, ok := r.followSolo(room, st.Version, -79); !ok {
		t.Fatal("ignored a small delay on a solo measured screen")
	}
	b := NewBus()
	first, other := -79, -63
	a := &client{rooms: map[string]bool{room: true}, readings: map[string]reading{room: {Version: 2, State: "syncing", Buffer: 2100, Drift: &first, at: b.now()}}}
	z := &client{rooms: map[string]bool{room: true}, readings: map[string]reading{room: {Version: 2, State: "syncing", Buffer: 2100, Drift: &other, at: b.now()}}}
	b.clients[a] = struct{}{}
	b.clients[z] = struct{}{}
	if !b.canSettleLocked(a, room, 2) || !b.canSettleLocked(z, room, 2) {
		t.Fatal("two near screens waited for one another to lock")
	}
	other = -205
	if b.canSettleLocked(a, room, 2) {
		t.Fatal("unsettled pair moved the clock")
	}
}

func TestLowDelayRequiresEveryApplePlayerAndAChannel(t *testing.T) {
	b := NewBus()
	ch := "channel:73"
	tv := &client{rooms: map[string]bool{}, send: make(chan []byte, 32)}
	b.clients[tv] = struct{}{}
	b.handle(tv, Message{Type: "here", Data: json.RawMessage(`{"kind":"appletv","name":"TV","lowLatency":true}`)})
	b.handle(tv, Message{Type: "sync.join", Data: json.RawMessage(`{"room":"channel:73","channelId":73,"latency":"lowest"}`)})
	first, _ := b.Rooms.State(ch)
	if first.Latency != "lowest" || first.LatencyMS != 6000 {
		t.Fatalf("fast room: %+v", first)
	}
	if b.appleLatencyFor("group:ch73") != "balanced" {
		t.Fatal("groups still need the segment margin")
	}
	b.LongHold = func(id int64) bool { return id == 73 }
	if b.appleLatencyFor(ch) != "stable" {
		t.Fatal("long groups need the stable target")
	}
	b.LongHold = nil
	phone := &client{rooms: map[string]bool{}, send: make(chan []byte, 32)}
	b.clients[phone] = struct{}{}
	b.handle(phone, Message{Type: "here", Data: json.RawMessage(`{"kind":"iphone","name":"Phone"}`)})
	b.handle(phone, Message{Type: "sync.join", Data: json.RawMessage(`{"room":"channel:73","channelId":73,"latency":"lowest"}`)})
	b.handle(tv, Message{Type: "sync.command", Data: json.RawMessage(`{"room":"channel:73","action":"latency","latency":"lowest"}`)})
	if got, _ := b.Rooms.State(ch); got.Latency != "balanced" {
		t.Fatalf("legacy viewer lost safety margin: %+v", got)
	}
}

func TestLowDelaySoloClockFollowsPlaybackWithoutMovingPeers(t *testing.T) {
	b := NewBus()
	const room = "channel:25"
	st := b.Rooms.JoinAt(room, 25, 0, "lowest")
	if _, ok := b.Rooms.followSolo(room, st.Version, -18000); ok {
		t.Fatal("accepted stale frame")
	}
	measured, ok := b.Rooms.followSolo(room, st.Version, -2300)
	if !ok || measured.AnchorMedia != st.AnchorMedia-2300 {
		t.Fatalf("did not adapt to playable edge: %+v", measured)
	}
	b.Rooms.JoinAt(room, 25, 0, "lowest")
	if _, ok := b.Rooms.followSolo(room, measured.Version, -1500); ok {
		t.Fatal("changed shared clock")
	}
}

package realtime

import (
	"encoding/json"
	"slices"
	"strings"
	"time"
)

// A reading belongs to one socket and one incarnation of a room. Only the
// server supplies the screen identity. Never store a history of what was on.
type reading struct {
	Room       string `json:"room"`
	Version    int    `json:"version"`
	State      string `json:"state"`
	Drift      *int   `json:"drift"`
	Delay      int    `json:"delay"`
	Buffer     int    `json:"buffer"`
	Correction string `json:"correction"`
	Mode       string `json:"mode"`
	at         time.Time
}

type screenTiming struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	State      string `json:"state"`
	Drift      *int   `json:"drift,omitempty"`
	Delay      int    `json:"delay"`
	Buffer     int    `json:"buffer"`
	Correction string `json:"correction"`
	Mode       string `json:"mode"`
}

type roomTiming struct {
	Room    string         `json:"room"`
	Version int            `json:"version"`
	Aligned bool           `json:"aligned"`
	Screens []screenTiming `json:"screens"`
}

const readingLifetime = 4 * time.Second

func (b *Bus) pulse(c *client, data json.RawMessage) {
	var p reading
	if json.Unmarshal(data, &p) != nil || !strings.HasPrefix(p.Room, "channel:") || p.Drift == nil ||
		!slices.Contains([]string{"locked", "syncing", "manual", "paused", "rewound", "lost", "waiting"}, p.State) ||
		!slices.Contains([]string{"auto", "request"}, p.Mode) ||
		!slices.Contains([]string{"none", "hold", "seek", "slow", "fast"}, p.Correction) ||
		p.Buffer < 0 || p.Buffer > 86400000 || p.Delay < -300 || p.Delay > 300 {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if !c.rooms[p.Room] {
		return
	}
	st, ok := b.Rooms.State(p.Room)
	if !ok || st.Version != p.Version {
		return
	}
	p.at = b.now()
	if c.readings == nil {
		c.readings = make(map[string]reading)
	}
	if last := c.readings[p.Room]; p.at.Sub(last.at) < 150*time.Millisecond {
		return
	}
	c.readings[p.Room] = p
	// The first presentation can differ from the measured frame in either
	// direction. Near live a running player may be unable to speed up.
	following := p.State == "locked" || (p.State == "syncing" && (*p.Drift < 0 || st.Latency == "lowest") && p.Buffer >= 500)
	if st.Members == 1 && appleKind(c.here.Kind) && following && p.Correction == "none" {
		if fixed, moved := b.Rooms.followSolo(st.Room, p.Version, *p.Drift); moved {
			b.publishRoomLocked(fixed)
			return
		}
	}
	if st.Members > 1 {
		// Reply only to the sender. A pulse must never drive another player's clock.
		c.offer(frame("sync.health", b.timingLocked(st, p.at)))
	}
}

func (b *Bus) timingLocked(st RoomState, now time.Time) roomTiming {
	out := roomTiming{Room: st.Room, Version: st.Version, Aligned: st.Members > 1}
	lo, hi := 50, -50
	for peer := range b.clients {
		if !peer.rooms[st.Room] {
			continue
		}
		p := peer.readings[st.Room]
		s := screenTiming{ID: shortID(peer.here.ID), Name: peer.here.Name, State: "unknown"}
		if p.Version == st.Version && p.Drift != nil && now.Sub(p.at) < readingLifetime {
			s.State, s.Drift, s.Delay, s.Buffer, s.Correction, s.Mode = p.State, p.Drift, p.Delay, p.Buffer, p.Correction, p.Mode
			lo, hi = min(lo, *p.Drift), max(hi, *p.Drift)
		}
		if s.State != "locked" {
			out.Aligned = false
		}
		out.Screens = append(out.Screens, s)
	}
	out.Aligned = out.Aligned && len(out.Screens) == st.Members && lo >= -50 && hi <= 50 && hi-lo < 50
	slices.SortFunc(out.Screens, func(a, b screenTiming) int { return strings.Compare(a.ID, b.ID) })
	return out
}

func (r *Rooms) followSolo(room string, version, drift int) (RoomState, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	st := r.rooms[room]
	if st == nil || st.Mode != "follow" || st.Members != 1 || st.Version != version || st.Rate != 1 {
		return RoomState{}, false
	}
	// A single low-delay player can be further from live than requested.
	// Move its clock to the playing frame instead of seeking or rate-shifting
	// sound before there is another screen to match.
	if (st.Latency != "lowest" && (!r.measured[room] || drift < -500)) || (drift > -25 && drift < 25) || drift > 20000 {
		return RoomState{}, false
	}
	now := r.now()
	frame := st.Target(unixMS(now)) + float64(drift)
	if frame > unixMS(now) || frame < unixMS(now.Add(-latencies["stable"]-measureMargin)) {
		return RoomState{}, false
	}
	st.AnchorMedia += float64(drift)
	r.measured[room] = true
	st.Version++
	return *st, true
}

// Older clients include an AVPlayer error that can contain a signed media URL.
func reportField(key string) bool {
	switch key {
	case "room", "build", "drift", "rate", "state", "pauses", "seeks", "rateSets", "stalls", "dropped", "buffer", "status", "detached", "members", "model", "os", "secure", "lead", "giveUps", "cause", "mode", "version", "delay", "correction":
		return true
	}
	return false
}

// A room may give up a little latency for a late screen only once it can
// actually play, and only while another screen is still following the clock.
// A detached, paused or stale player cannot negotiate for either side.
func (b *Bus) canSettleLocked(c *client, room string, version int) bool {
	now := b.now()
	valid := func(p reading) bool {
		return p.Version == version && p.Drift != nil && now.Sub(p.at) < readingLifetime && p.Buffer >= 500
	}
	late := c.readings[room]
	if !valid(late) || late.State != "syncing" || *late.Drift >= -20 {
		return false
	}
	for peer := range b.clients {
		if peer == c || !peer.rooms[room] {
			continue
		}
		p := peer.readings[room]
		if !valid(p) {
			continue
		}
		// Two screens can already agree with each other, but both sit
		// behind the target. Requiring one to lock first deadlocks them.
		near := p.State == "syncing" && *p.Drift >= -250 && *p.Drift < 0 &&
			*late.Drift > *p.Drift-50 && *late.Drift < *p.Drift+50
		if p.State == "locked" || near {
			return true
		}
	}
	return false
}

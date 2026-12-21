import type { RoomTiming } from "../api/generated.ts";
import type Hls from "hls.js";
import { events, type RoomState } from "./events.ts";
import { holeEnd } from "./bufferHole.ts";
import { fragTime, roomTarget, type Frag } from "./roomStart.ts";
import { nextSeekLead } from "./seekLead.ts";
import { PauseHold } from "./pauseHold.ts";
import { SETTLE_MS, newSettle, settleDue } from "./settle.ts";
import { readSoundDelay } from "./soundDelay.ts";

export type SyncStatus = {
  state: "off" | "waiting" | "syncing" | "locked";
  /** Local minus target, in ms. Positive means this screen is ahead. */
  drift: number;
  members: number;
  room?: RoomState;
  timing?: RoomTiming;
  /** Only engine-initiated corrections have progress. A pending seek has no ETA. */
  adjustment?: { kind: "hold" | "trim"; fraction: number } | { kind: "seek" };
};

const TRIM_MS = 20;
// Chrome loses 15-20 ms of playback when it leaves 1x. Trimming from 20 ms
// paid that back on every change and trimmed forever, dropping 4 % of frames;
// a trim now starts past TRIM_START_MS and holds one rate until the drift has
// crossed back within TRIM_STOP_MS.
const TRIM_START_MS = 25;
const TRIM_STOP_MS = 5;
const SEEK_MS = 400;
const MAX_TRIM = 0.03;
// Speeding up, or seeking forward, with less media than this underruns the live edge.
const CUSHION_S = 1.5;
// Safari stops the picture for about a quarter second on every rate change. A
// player that loses this much after one is corrected by seeking instead, from a
// smaller drift.
const RATE_STALL_S = 0.12;
const STALL_SEEK_MS = 120;
/** Ahead of a group room by more than this is a rewind by another screen, not drift. */
const GROUP_REWIND_MS = 2000;
// WebKit resumes about a tenth of a second late after a pause. Learned per screen.
const MAX_RESUME_LAG_S = 0.5;

/** What the engine needs from the page: the room socket and the clocks. Tests pass their own. */
export type SyncEnv = {
  bus: Pick<ReturnType<typeof events>, "on" | "join" | "leave" | "command" | "roomState" | "serverNow"> & Partial<Pick<ReturnType<typeof events>, "pulse" | "connected">>;
  /** Monotonic ms, as performance.now. */
  now: () => number;
  /** Unix ms on this device. */
  wall: () => number;
  every: (fn: () => void, ms: number) => number;
  cancelEvery: (id: number) => void;
  after: (fn: () => void, ms: number) => number;
  cancelAfter: (id: number) => void;
  /** This screen's sound delay in ms (soundDelay.ts). It plays that far ahead of the room. */
  soundDelay?: () => number;
};

function pageEnv(): SyncEnv {
  return {
    bus: events(),
    now: () => performance.now(),
    wall: () => Date.now(),
    every: (fn, ms) => window.setInterval(fn, ms),
    cancelEvery: (id) => window.clearInterval(id),
    after: (fn, ms) => window.setTimeout(fn, ms),
    cancelAfter: (id) => window.clearTimeout(id),
    soundDelay: readSoundDelay,
  };
}

// Pauses an engine made, by video. Kept outside the engine: a room change
// starts a new engine before the old one's pause event arrives.
const ownPauses = new WeakSet<HTMLVideoElement>();

/**
 * Holds a live <video> on a room's shared timeline. Every rendition stamps
 * segments with the same program date-time, so the target is the same frame on
 * every screen. Position is mapped through the playlist's segments in both
 * directions; small drift is corrected by rate, large drift by seeking.
 */
export class SyncEngine {
  private state: RoomState | null = null;
  private timer = 0;
  private offHealth?: () => void;
  private health?: RoomTiming;
  private heardAt = -Infinity;
  private sentAt = -Infinity;
  private lastState = "";
  private unsubscribe: (() => void) | null = null;
  private status: SyncStatus = { state: "off", drift: 0, members: 0 };
  private lastSeek = 0;
  private holdUntil = 0;
  private holdDuration = 0;
  private trimPeak = 0;
  private seekLead = 0;
  private usedLead = 0;
  private leadCheck = false;
  private rateProbe: { at: number; t: number; rate: number } | null = null;
  private rateStalls = 0;
  // The rate a trim holds, relative to the room's own rate. Zero when not trimming.
  private trimBy = 0;
  private settle = newSettle();
  private resumeLag = 0;
  private resumeAt = 0;
  // Drift (ms) the last resume should land on. A step lands behind on purpose.
  private resumeExpect = 0;
  private stepped = false;
  private lastStallReport = 0;
  private pauses: PauseHold;
  private env: SyncEnv;
  private video: HTMLVideoElement;
  private hls: Hls | null;
  private room: string;
  private channelId: number;
  private onStatus: (s: SyncStatus) => void;
  private onViewerPause: (() => void) | null;

  /**
   * onViewerPause hears a pause this engine did not make: picture in picture,
   * a media key, the system. Without it the engine plays the picture again.
   */
  constructor(
    video: HTMLVideoElement,
    hls: Hls | null,
    room: string,
    channelId: number,
    onStatus: (s: SyncStatus) => void,
    onViewerPause?: () => void,
    env?: SyncEnv,
  ) {
    this.env = env ?? pageEnv();
    this.pauses = new PauseHold(this.env.after, this.env.cancelAfter);
    this.video = video;
    this.hls = hls;
    this.room = room;
    this.channelId = channelId;
    this.onStatus = onStatus;
    this.onViewerPause = onViewerPause ?? null;
  }

  start() {
    const bus = this.env.bus;
    this.unsubscribe = bus.on("sync.state", (data) => {
      const st = data as RoomState;
      if (st.room !== this.room) return;
      if (this.state?.version !== st.version || this.state?.members !== st.members) {
        this.health = undefined;
        this.sentAt = -Infinity;
      }
      this.state = st;
      // A hold skips the tick; who is in the room shows now anyway.
      this.setStatus({ ...this.status, members: st.members, room: st });
      this.apply();
    });
    if (bus.pulse) {
      this.offHealth = bus.on("sync.health", (data) => {
        const health = data as RoomTiming;
        if (health.room !== this.room || health.version !== this.state?.version || health.screens.length !== this.state.members) return;
        this.heardAt = this.env.now();
        this.health = health;
      });
    }
    bus.join(this.room, this.channelId);
    const cached = bus.roomState(this.room) as RoomState | undefined;
    if (cached?.room === this.room) this.state = cached;
    this.setStatus({ state: "waiting", drift: 0, members: this.state?.members ?? 0 });
    this.timer = this.env.every(() => this.apply(), 250);
    this.video.addEventListener("waiting", this.onWaiting);
    this.video.addEventListener("pause", this.onPause);
  }

  /** Every pause the engine makes goes through here, so its pause event is told apart from the viewer's. */
  private pause() {
    if (this.video.paused) return;
    ownPauses.add(this.video);
    this.video.pause();
  }

  private onPause = () => {
    const video = this.video;
    if (ownPauses.delete(video)) return;
    // A picture that ended, lost its source, or left the page did not pause for the viewer.
    if (!this.onViewerPause || video.ended || video.readyState < 2 || video.isConnected === false) return;
    if (this.state?.rate === 0) return;
    this.onViewerPause();
  };

  /** Out of picture while playing: the room sits too close to this channel's live edge. */
  private onWaiting = () => {
    const video = this.video;
    if (video.seeking || !this.state || this.state.rate === 0 || this.forwardMedia() > 0.5) return;
    // A hole at a timestamp break is not the edge. Step over it now; hls.js
    // would too, but only after the room had stepped every screen back.
    const ranges: [number, number][] = [];
    for (let i = 0; i < video.buffered.length; i++) ranges.push([video.buffered.start(i), video.buffered.end(i)]);
    const past = holeEnd(video.currentTime, ranges);
    if (past != null) {
      video.currentTime = past;
      return;
    }
    const now = this.env.now();
    if (now - this.lastStallReport < 3000) return;
    this.lastStallReport = now;
    this.env.bus.command(this.room, "stalled");
  };

  stop() {
    this.pauses.stop();
    this.env.cancelEvery(this.timer);
    this.video.removeEventListener("waiting", this.onWaiting);
    this.video.removeEventListener("pause", this.onPause);
    this.unsubscribe?.();
    this.offHealth?.();
    this.health = undefined;
    this.env.bus.leave(this.room);
    this.setRate(1);
    this.setStatus({ state: "off", drift: 0, members: 0 });
  }

  /** mediaTime is a frame on this screen; the room's frame is that less this screen's sound delay. */
  command(action: "play" | "pause" | "seek" | "live", mediaTime?: number) {
    this.env.bus.command(this.room, action, mediaTime ? { mediaTime: mediaTime - this.soundDelay() } : {});
  }

  private soundDelay(): number {
    return this.env.soundDelay?.() ?? 0;
  }

  private frags(): Frag[] {
    const h = this.hls as unknown as { levels?: { details?: { fragments?: Frag[] } }[]; currentLevel?: number; loadLevel?: number } | null;
    if (!h?.levels?.length) return [];
    const level = h.levels[Math.max(0, h.currentLevel ?? h.loadLevel ?? 0)] ?? h.levels[0];
    return level?.details?.fragments ?? [];
  }

  /** Program date-time (Unix ms) of the frame on screen. */
  mediaNow(): number | null {
    const t = this.video.currentTime;
    const frags = this.frags();
    if (frags.length) {
      for (const f of frags) {
        if (f.programDateTime == null || f.duration <= 0 || f.duration > 30) continue;
        if (t >= f.start && t < f.start + f.duration) return f.programDateTime + (t - f.start) * 1000;
      }
      return null;
    }
    const native = (this.video as HTMLVideoElement & { getStartDate?: () => Date }).getStartDate?.();
    if (native && !Number.isNaN(native.getTime())) return native.getTime() + t * 1000;
    return null;
  }

  /** Playhead position for a program date-time, or null when the playlist does not hold it yet. */
  private timeFor(media: number): number | null {
    const frags = this.frags().filter((f) => f.programDateTime != null && f.duration > 0 && f.duration <= 30);
    if (frags.length) return fragTime(frags, media);
    const native = (this.video as HTMLVideoElement & { getStartDate?: () => Date }).getStartDate?.();
    if (native && !Number.isNaN(native.getTime())) return (media - native.getTime()) / 1000;
    return null;
  }

  /** Seconds of media buffered past the playhead. Zero when the playhead is already past it. */
  private forwardMedia(): number {
    const t = this.video.currentTime;
    const ranges = this.video.buffered;
    let ahead = 0;
    for (let i = 0; i < ranges.length; i++) {
      const end = ranges.end(i);
      if (t >= ranges.start(i) - 0.05 && t <= end) ahead = Math.max(ahead, end - t);
    }
    return ahead;
  }

  /**
   * Moves this screen onto the target. Ahead: pause for exactly the drift while the
   * buffer keeps filling (backward seeks in a live buffer are fragile). Behind: seek forward.
   */
  private correct(drift: number, target: number) {
    // Another screen rewound the group. The frame is behind this playhead, in
    // the window; pausing for the whole rewind froze every browser for 15 s.
    // A frame from before this screen's stream began (joining a group from a
    // fresh tune) cannot be sought to, and the pause below lines it up.
    const back = this.timeFor(target);
    const seekable = this.video.seekable;
    if (drift > GROUP_REWIND_MS && this.room.startsWith("group:") && back != null && seekable.length && back >= seekable.start(0)) {
      this.seekTo(target, !this.video.paused);
      return;
    }
    if (drift > 0) {
      const now = this.env.now();
      if (now < this.holdUntil) return;
      // The resume costs its own lag, so the pause is that much shorter. A
      // lead under that lag cannot be paused away: step behind with the resume
      // alone, then seek forward. A large lead pauses in full, since landing
      // behind is corrected and staying ahead is not.
      const lag = this.resumeLag * 1000;
      // During a gradual delay change the room clock runs slower than real
      // time. A wall-time hold of just the drift leaves a second audible trim.
      const rate = this.state?.rate || 1;
      const gap = drift / rate;
      let hold = gap - lag;
      if (hold < TRIM_MS) {
        hold = drift > STALL_SEEK_MS ? gap : 0;
        this.stepped = hold === 0;
      }
      this.resumeExpect = drift - (hold + lag) * rate;
      this.holdDuration = hold;
      this.holdUntil = now + hold;
      this.rateProbe = null;
      this.pause();
      this.pauses.arm(hold, () => {
        this.holdUntil = 0;
        this.resumeAt = this.env.now();
        void this.video.play().catch(() => undefined);
      });
      return;
    }
    this.seekTo(target, true);
  }

  /** Seeks sparingly: every seek flushes the player, and seeking into data it does not have stalls it. */
  private seekTo(media: number, playing: boolean): boolean {
    const now = this.env.now();
    if (now - this.lastSeek < 2000) return false;
    let lead = playing ? this.seekLead : 0;
    let t = lead > 0 ? this.timeFor(media + lead * 1000) : null;
    if (t != null && !this.buffered(t, CUSHION_S / 2)) t = null;
    if (t == null) {
      lead = 0;
      t = this.timeFor(media);
    }
    if (t == null) return false;
    // The playlist can name a frame the buffer has not reached. The seconds
    // buffered past the playhead are not that landing. Seeking there while
    // playing stalls on the live edge. A rewind lands behind the playhead.
    if (playing && t > this.video.currentTime && !this.buffered(t, 0.25)) return false;
    this.lastSeek = now;
    this.usedLead = lead;
    this.leadCheck = playing;
    this.rateProbe = null;
    this.video.currentTime = t;
    return true;
  }

  /** Changes speed and notes the playhead, so the next tick can tell whether the change stalled the picture. */
  private setRate(rate: number) {
    // Some engines round the assigned rate to float precision. Rewriting
    // that same speed every tick repeatedly reconfigures the audio clock.
    if (Math.abs(this.video.playbackRate - rate) < 0.00001) return;
    this.video.playbackRate = rate;
    this.rateProbe = { at: this.env.now(), t: this.video.currentTime, rate };
  }

  /** Whether t and the next margin seconds are in one buffered range. */
  private buffered(t: number, margin: number): boolean {
    const ranges = this.video.buffered;
    for (let i = 0; i < ranges.length; i++) if (t >= ranges.start(i) && t + margin <= ranges.end(i)) return true;
    return false;
  }

  private adjustment(s: SyncStatus, now: number): SyncStatus["adjustment"] {
    const moving = s.room && s.room.rate > 0 && s.state === "syncing";
    // Ordinary clock trims should stay invisible. Show larger ones until
    // aligned, measuring against the largest actual gap during this trim.
    const trimming = moving && this.trimBy && s.members > 1 && !this.video.paused;
    this.trimPeak = trimming ? Math.max(this.trimPeak, Math.abs(s.drift)) : 0;
    if (moving && this.holdUntil > now && this.holdDuration > 0) {
      return { kind: "hold", fraction: 1 - (this.holdUntil - now) / this.holdDuration };
    }
    if (this.trimPeak >= 120) {
      return { kind: "trim", fraction: 1 - Math.abs(s.drift) / this.trimPeak };
    }
    if (s.room && s.room.rate > 0 && s.state === "waiting" && this.leadCheck && this.video.seeking && now - this.lastSeek >= 250 && !this.video.paused) {
      return { kind: "seek" };
    }
  }

  private setStatus(s: SyncStatus) {
    const now = this.env.now();
    const bus = this.env.bus;
    if (now - this.heardAt >= 4000 || bus.connected === false) this.health = undefined;
    this.status = { ...s, timing: this.health, adjustment: this.adjustment(s, now) };
    this.onStatus(this.status);
    if (!s.room?.timing || !bus.pulse || s.state === "off" || s.members < 2 || bus.connected === false) return;
    const v = this.video;
    const state = v.paused || v.seeking || v.readyState < 2 ? "waiting" : s.state;
    if (now - this.sentAt < 1000 && state === this.lastState) return;
    this.lastState = state;
    this.sentAt = now;
    let ahead = 0;
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) ahead = v.buffered.end(i) - v.currentTime;
    }
    bus.pulse({
      room: this.room, version: s.room.version, state, mode: "auto", drift: Math.round(s.drift),
      delay: Math.round(this.soundDelay()), buffer: Math.round(ahead * 1000),
      correction: v.seeking ? "seek" : v.paused ? "hold" : v.playbackRate > 1 ? "fast" : v.playbackRate < 1 ? "slow" : "none",
    });
  }

  private apply() {
    const st = this.state;
    if (!st) return;
    const video = this.video;
    const now = this.env.now();
    const local = this.mediaNow();
    const ready = local != null && video.readyState >= 2 && !video.seeking;
    // A screen whose sound arrives late plays that much ahead of the room.
    const target = ready ? roomTarget(st, this.env.bus.serverNow()) + this.soundDelay() : null;
    const drift = target != null && local != null ? local - target : null;
    const groupRewind = drift != null && drift > GROUP_REWIND_MS && this.room.startsWith("group:");
    // The resume timer calls play() when the hold ends. A group pause, or a
    // rewind by another screen, has to cancel that and be handled on this tick.
    if (now < this.holdUntil) {
      // Re-time a changed delay without briefly restarting the audio.
      // Go Live can also eliminate a pending hold altogether.
      const remaining = this.holdUntil - now + this.resumeLag * 1000;
      const moved = drift != null && Math.abs(drift - remaining * st.rate) > SEEK_MS;
      if (st.rate === 0 || groupRewind || moved || (drift != null && drift <= 0)) {
        this.pauses.stop();
        this.holdUntil = 0;
        if (st.rate > 0 && !groupRewind && drift != null && drift > 0 && target != null) {
          this.correct(drift, target);
          this.setStatus({ state: "syncing", drift, members: st.members, room: st });
          return;
        }
      } else {
        this.setStatus({ state: "syncing", drift: drift ?? this.status.drift, members: st.members, room: st });
        return;
      }
    }
    if (local == null || target == null || drift == null) {
      this.setStatus({ ...this.status, state: "waiting", members: st.members, room: st });
      return;
    }
    video.dataset.syncOffset = String(Math.round(local - this.env.wall()));
    video.dataset.syncDrift = String(Math.round(drift));
    if (st.rate === 0) {
      this.rateProbe = null;
      this.trimBy = 0;
      this.pause();
      if (Math.abs(drift) > TRIM_MS * 2) this.seekTo(target, false);
      this.setStatus({ state: "locked", drift, members: st.members, room: st });
      return;
    }
    if (video.paused) void video.play().catch(() => undefined);
    // A resume has not shown its lag yet. A group rewind in that window is not lag.
    if (this.resumeAt) {
      if (now - this.resumeAt < 1000) {
        if (!groupRewind) {
          this.setStatus({ state: "syncing", drift, members: st.members, room: st });
          return;
        }
        this.resumeAt = 0;
        this.stepped = false;
      } else {
        this.resumeAt = 0;
        this.resumeLag = Math.min(MAX_RESUME_LAG_S, nextSeekLead(this.resumeLag, drift - this.resumeExpect));
        if (this.stepped) {
          this.stepped = false;
          const ahead = this.forwardMedia();
          if (drift < -SETTLE_MS && this.timeFor(target) != null && ahead >= CUSHION_S) {
            video.dataset.syncFix = `step ${Math.round(drift)} lag ${Math.round(this.resumeLag * 1000)} lead ${Math.round(this.seekLead * 1000)}`;
            this.correct(drift, target);
            this.setStatus({ state: "syncing", drift, members: st.members, room: st });
            return;
          }
        }
      }
    }
    // A seek has not paid its cost yet; correcting now would chase the landing.
    if (this.leadCheck) {
      if (now - this.lastSeek < 1000) {
        this.setStatus({ state: "syncing", drift, members: st.members, room: st });
        return;
      }
      this.leadCheck = false;
      this.seekLead = nextSeekLead(this.usedLead, drift);
    }
    const probe = this.rateProbe;
    if (probe && now - probe.at >= 200) {
      this.rateProbe = null;
      // Only a clean window counts: playing, with data, and short enough that
      // an underrun or a background tab cannot pass for a rate change.
      if (!video.paused && video.readyState >= 3 && now - probe.at <= 500) {
        const lost = ((now - probe.at) / 1000) * probe.rate - (video.currentTime - probe.t);
        if (lost > RATE_STALL_S) this.rateStalls++;
        else if (this.rateStalls < 2) this.rateStalls = 0;
      }
    }
    const trims = this.rateStalls < 2;
    // The room's own speed: 1, or slower while it eases back to its latency.
    // Trimming around it keeps a screen on the target instead of 50 ms off it.
    const base = st.rate;
    const ahead = this.forwardMedia();
    if (Math.abs(drift) > (trims ? SEEK_MS : STALL_SEEK_MS)) {
      this.trimBy = 0;
      this.setRate(base);
      // The target is not buffered, or the cushion is too thin to chase it.
      // Hold the room's rate; a seek past the edge stalls the picture.
      if (drift < 0 && (this.timeFor(target) == null || ahead < CUSHION_S)) {
        this.setStatus({ state: "syncing", drift, members: st.members, room: st });
        return;
      }
      this.correct(drift, target);
      this.setStatus({ state: "syncing", drift, members: st.members, room: st });
      return;
    }
    if (trims && (this.trimBy || Math.abs(drift) > TRIM_START_MS)) {
      // Steps of 0.5%: every new rate is a rate change, which Safari pays for.
      const want = Math.round(Math.max(-MAX_TRIM, Math.min(MAX_TRIM, -drift / 2000)) / 0.005) * 0.005;
      const crossed = this.trimBy > 0 ? drift >= -TRIM_STOP_MS : this.trimBy < 0 && drift <= TRIM_STOP_MS;
      if (!this.trimBy || (Math.sign(want) === Math.sign(this.trimBy) && Math.abs(want) > Math.abs(this.trimBy))) this.trimBy = want;
      if (crossed || (this.trimBy > 0 && ahead < CUSHION_S)) this.trimBy = 0;
      if (this.trimBy) {
        this.setRate(base + this.trimBy);
        this.setStatus({ state: "syncing", drift, members: st.members, room: st });
        return;
      }
    }
    this.trimBy = 0;
    this.setRate(base);
    // No trims: a drift under the seek threshold would stay for good.
    if (!trims && settleDue(this.settle, drift, now)) {
      const thin = drift < 0 && (this.timeFor(target) == null || ahead < CUSHION_S);
      video.dataset.syncFix = `${thin ? "thin" : drift > 0 ? "pause" : "seek"} ${Math.round(drift)} lag ${Math.round(this.resumeLag * 1000)} lead ${Math.round(this.seekLead * 1000)}`;
      if (!thin) {
        this.correct(drift, target);
        this.setStatus({ state: "syncing", drift, members: st.members, room: st });
        return;
      }
    }
    this.setStatus({ state: "locked", drift, members: st.members, room: st });
  }
}

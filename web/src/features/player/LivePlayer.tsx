import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKey, type ReactNode, type RefObject } from "react";
import { useData } from "../../app/data";
import { useLayout } from "../../app/layout";
import { focusRing } from "../../app/remote";
import { navigate } from "../../app/router";
import { actionName } from "../../lib/actionName";
import { channelName } from "../../lib/channelName";
import { isTextField } from "../../lib/dialogFocus";
import { airingAt, categoryOf, minutesLeft, nextAfter, progress, timeLabel } from "../../lib/guide";
import { channelNumberContinues, typedChannel } from "../../lib/remote";
import { canonicalKey } from "../../lib/tvKey";
import type { SyncStatus } from "../../lib/sync";
import { events, saveLiveDelay, type LiveDelay } from "../../lib/events";
import { playerUiMessages } from "../../i18n/messages/playerUi.ts";
import { bind } from "../../i18n/runtime.ts";
import { readZoom, saveZoom, subscribeZoom, type PictureMode } from "../../picture";
import { copy } from "../../strings";
import type { Channel } from "../../types";
import { saveSound, sleepDue, sleepSentence, sleepUntilFrom } from "./extras";
import { goLiveAction } from "./goLive";
import { escapeAction, guideListAction, guideRowOnFocus, ignoreHeldKey, liveArrowActs, pendingTuneFires } from "./keys";
import { nextPicturePick, shownPicture, visitSync } from "./livePref";
import { CastButton } from "../../cast/CastButton";
import { ChevronIcon, InfoIcon, ListIcon, RecordIcon, SideBySideIcon, SyncIcon } from "../../ui/icons";
import { Progress } from "../../ui/primitives";
import { useDialogFocus } from "../../ui/useDialogFocus";
import { independent, screenState, syncLiveText, syncPillText } from "./syncStatus";
import { isLayout, multiviewPath } from "../multiview/storage";
import { useScoreMap } from "../sports/scores";
import { movedTo, onSentHere, type SentNote } from "./moved";
import { MovePanel } from "./MovePanel";
import { listingNote } from "./outage";
import { streamAudioLabel } from "./audioLabel";
import { soundFor } from "./sounds";
import { recordingHoldingStart, scrubHold, startOverChoice } from "./startOver";
import { SyncProgress } from "./SyncProgress";
import { Stage } from "./Stage";
import { groupRoom, peopleSentence, personLabel, useGroup } from "./together";
import { useLiveStream } from "./useLiveStream";
import { neighbourIds, warmIds } from "./warmPlan";
import { tuneStepId } from "./tuneSteps";
import { noteHandoff } from "../multiview/handoff";
import { readCaptionStyle, saveCaptionStyle, type CaptionStyle } from "./captionStyle";
import { recordingOn } from "../../lib/recordingOn";

const t = bind(playerUiMessages);

type Quality = "auto" | "original" | "high" | "medium" | "saver";
type Sound = "auto" | "surround" | "stereo";
type Track = "main" | "language" | "described";
type Options = { quality: Quality; audio: Sound; track: Track; even: boolean; sync: boolean; captions: boolean };

function readOptions(): Options {
  try {
    return { quality: "auto", audio: "auto", track: "main", even: false, sync: true, captions: false, ...JSON.parse(localStorage.getItem("ota-live") || "{}") };
  } catch {
    return { quality: "auto", audio: "auto", track: "main", even: false, sync: true, captions: false };
  }
}

function qualityLabels(): Record<Options["quality"], string> {
  return { auto: t("player.auto"), original: t("player.original"), high: t("player.high"), medium: t("player.medium"), saver: t("player.dataSaver") };
}

function delayLabels(): Record<LiveDelay, string> {
  return { lowest: t("player.lowest"), balanced: t("player.balanced"), stable: t("player.stable") };
}

function channelsNamed(root: ParentNode | null | undefined, selector: string): HTMLElement | null {
  const label = t("player.channels");
  return root?.querySelector<HTMLElement>(`${selector}[aria-label="${label}"]`) ?? null;
}

export function LivePlayer({
  channel,
  mode,
  onChannel,
  onMinimize,
  onClose,
  onExpand,
  notice,
}: {
  channel: Channel;
  mode: "full" | "mini";
  /** A short note over the picture, such as why another channel is playing. */
  notice?: string;
  onChannel: (channel: Channel) => void;
  onMinimize: () => void;
  onClose: () => void;
  onExpand: () => void;
}) {
  const { channels, index, now, recordings, settings, saveSettings, record, stopRecord, refresh, server } = useData();
  const layout = useLayout();
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const [opts, setOpts] = useState<Options>(readOptions);
  const [cc, setCc] = useState<CaptionStyle>(readCaptionStyle);
  function styleCaptions(next: Partial<CaptionStyle>) {
    const style = { ...cc, ...next };
    setCc(style);
    saveCaptionStyle(style);
  }
  // Pause and seek drop sync for this visit only. The checkbox stays in opts.
  const [detached, setDetached] = useState(false);
  const [picturePick, setPicturePick] = useState<PictureMode | null>(null);
  const [pictureBase, setPictureBase] = useState(settings);
  const nextPick = nextPicturePick(picturePick, settings.pictureMode, settings !== pictureBase);
  if (nextPick !== picturePick) setPicturePick(nextPick);
  const picture = shownPicture(nextPick, settings.pictureMode);
  // Watching together is this channel, this visit: a new channel or a reload
  // starts alone instead of opening a group of one there.
  const [togetherOn, setTogetherOn] = useState<number | null>(null);
  const syncing = visitSync(opts.sync, detached);
  const together = syncing && togetherOn === channel.id;
  const room = together ? groupRoom(channel.id) : `channel:${channel.id}`;
  const group = useGroup(channel.id);
  const pauseHeard = useRef(() => {});
  const stream = useLiveStream(videoRef, {
    channelId: channel.id,
    quality: opts.quality,
    audio: opts.audio,
    track: opts.track,
    even: opts.even,
    picture,
    room,
    sync: syncing,
    profile: mode === "mini" ? "tile" : layout,
    audible: true,
    remember: channel,
    captions: opts.captions,
    alternates: true,
    onViewerPause: () => pauseHeard.current(),
  });
  useEffect(() => {
    events().watching(channel.id);
    return () => events().watching(0);
  }, [channel.id]);
  const session = stream.session;
  const error = stream.error;
  // Side by side takes over the screen. Its tile for this channel joins the
  // rendition playing here, so the picture does not start over cold.
  const handing = useRef({ id: channel.id, rendition: "" });
  useEffect(() => {
    handing.current = { id: channel.id, rendition: session?.rendition ?? "" };
  });
  useEffect(
    () => () => {
      if (window.location.pathname === "/multiview") noteHandoff(handing.current.id, handing.current.rendition);
    },
    [],
  );
  const sync: SyncStatus = stream.syncStatus;
  const adjustment = syncing && !error && !stream.reconnecting && sync.room?.room === room ? sync.adjustment : undefined;
  const syncHolding = adjustment?.kind === "hold";
  const [panel, setPanel] = useState<"none" | "guide" | "info" | "sync" | "help" | "move">("none");
  const moveButton = useRef<HTMLButtonElement>(null);
  // Options comes back when the move panel closes; focus goes to the button that opened it.
  const backToMove = useRef(false);
  useEffect(() => {
    if (panel !== "none" || !backToMove.current) return;
    backToMove.current = false;
    focusRing(moveButton.current);
  }, [panel]);
  const [listing, setListing] = useState({ id: channel.id, checks: 0, checking: false });
  if (listing.id !== channel.id) setListing({ id: channel.id, checks: 0, checking: false });
  const playback = usePlaybackStats(videoRef, panel === "info");
  const [behind, setBehind] = useState(0);
  // The broadcast's own clock at the playhead (Unix ms), for the scrubber's time.
  const [programAt, setProgramAt] = useState<number | null>(null);
  // The broadcast time the live window starts at, for Start over.
  const [windowFrom, setWindowFrom] = useState<number | null>(null);
  const [span, setSpan] = useState({ at: 0, len: 1 });
  const matchedRow = Math.max(0, channels.findIndex((c) => c.id === channel.id));
  const [guideRow, setGuideRow] = useState(matchedRow);
  const [rowFor, setRowFor] = useState(`${channel.id}:${channels.map((c) => c.id).join(",")}`);
  const rowKey = `${channel.id}:${channels.map((c) => c.id).join(",")}`;
  if (rowFor !== rowKey) {
    setRowFor(rowKey);
    setGuideRow(matchedRow);
  }
  // A row the viewer rests on is the likely next channel. Its picture starts
  // now when that costs nothing, so the change that follows is instant.
  const warm = stream.warm;
  const restingOn = panel === "guide" ? channels[guideRow]?.id : undefined;
  useEffect(() => {
    if (!restingOn || restingOn === channel.id) return;
    const t = window.setTimeout(() => warm(restingOn), 300);
    return () => window.clearTimeout(t);
  }, [restingOn, channel.id, warm]);
  const zoom = useSyncExternalStore(subscribeZoom, readZoom);
  // Only a pick made on this channel explains itself: a room someone else
  // started at balanced is not a refusal.
  const [asked, setAsked] = useState<{ channel: number; delay: LiveDelay } | null>(null);
  const [sleepUntil, setSleepUntil] = useState<number | null>(null);
  const [sleepFor, setSleepFor] = useState(0);
  const [theater, setTheater] = useState(false);
  const typed = useRef("");
  const typedTimer = useRef(0);
  const modeRef = useRef(mode);
  const [entry, setEntry] = useState("");
  const [entryMode, setEntryMode] = useState(mode);
  if (entryMode !== mode) {
    setEntryMode(mode);
    if (!pendingTuneFires(mode)) setEntry("");
  }
  const previous = useRef<Channel | null>(null);
  const shown = useRef(channel.id);
  useEffect(() => {
    if (shown.current === channel.id) return;
    previous.current = channels.find((c) => c.id === shown.current) ?? previous.current;
    shown.current = channel.id;
  }, [channel.id, channels]);

  const airing = airingAt(index, channel.id, now);
  const [flash, setFlash] = useState<{ id: number; dir: 1 | -1; n: number } | null>(null);
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 1600);
    return () => window.clearTimeout(timer);
  }, [flash]);

  // The window names the channel, so a tab or a task switcher says what is on.
  useEffect(() => {
    if (mode !== "full") return;
    const show = airing?.title && airing.title !== channel.displayName ? ` · ${airing.title}` : "";
    document.title = `${channel.displayNumber} ${channel.displayName}${show} · Broadwave`;
  }, [mode, channel.displayNumber, channel.displayName, airing?.title]);
  // A master switches sound without a new picture.
  const tuning = useFirstFrame(videoRef, `${channel.id}:${opts.quality}:${opts.audio}:${stream.sounds ? "" : opts.track}:${opts.even}:${picture}`);
  // Once the picture moves, start the likely next changes (channel up and
  // channel down) and fetch the art of those and the last channel, so the
  // change that follows is instant.
  // Once per picture: a sound switched in place on a master, or a guide
  // refresh, is not a new picture and asks the server for nothing.
  const warmNext = stream.warm;
  const warmRef = useRef(warmNext);
  warmRef.current = warmNext;
  const guideNow = useRef(index);
  guideNow.current = index;
  useEffect(() => {
    if (tuning || mode !== "full") return;
    const order = channels.map((c) => c.id);
    const neighbours = neighbourIds(order, channel.id, previous.current?.id);
    if (neighbours.length === 0) return;
    const timer = window.setTimeout(() => {
      // Up, then down: the server keeps both, so either direction starts warm.
      for (const id of warmIds(order, channel.id)) warmRef.current(id);
      for (const id of neighbours) {
        const a = airingAt(guideNow.current, id, Date.now());
        if (a?.imageUrl) new Image().src = `/media/art/airing/${a.id}?w=960`;
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [tuning, mode, channels, channel.id]);

  // Who sent this channel here. Its 6 s start once the picture moves; a cold tune would use them up.
  const [sent, setSent] = useState<SentNote | null>(null);
  useEffect(() => onSentHere(setSent), []);
  const sentText = sent?.id === channel.id ? sent.text : undefined;
  // Leaving the channel drops it. The note can land a render before its channel does.
  const [sentOn, setSentOn] = useState(channel.id);
  if (sentOn !== channel.id) {
    setSentOn(channel.id);
    if (sent && sent.id !== channel.id) setSent(null);
  }
  useEffect(() => {
    if (tuning || !sentText) return;
    const t = window.setTimeout(() => setSent(null), 6_000);
    return () => window.clearTimeout(t);
  }, [tuning, sentText]);
  const scores = useScoreMap();
  const active = recordingOn(recordings, channel.id, airing);
  const { mediaNow } = stream;
  const held = airing ? recordingHoldingStart(airing, recordings) : undefined;
  const startOverFrom = startOverChoice(airing ? Date.parse(airing.start) : undefined, windowFrom, held ? Date.parse(held.startedAt) : undefined);

  // Held while a drag is ahead of the playhead. The ref is what the tick reads.
  const [scrubAt, setScrubAt] = useState<number | null>(null);
  const scrubAtRef = useRef<number | null>(null);
  const scrubTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(scrubTimer.current), []);
  function holdScrub(value: number | null) {
    if (scrubAtRef.current === value) return;
    scrubAtRef.current = value;
    setScrubAt(value);
  }

  useEffect(() => localStorage.setItem("ota-live", JSON.stringify(opts)), [opts]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const tick = () => {
      const end = video.seekable.length ? video.seekable.end(video.seekable.length - 1) : video.currentTime;
      const start = video.seekable.length ? video.seekable.start(0) : 0;
      const at = Math.max(0, video.currentTime - start);
      setBehind(Math.max(0, end - video.currentTime));
      setSpan({ at, len: Math.max(1, end - start) });
      const media = mediaNow();
      setProgramAt(media ?? (video.seekable.length ? Date.now() - Math.max(0, end - video.currentTime) * 1000 : null));
      setWindowFrom(media === null || !video.seekable.length ? null : Math.round((media - (video.currentTime - start) * 1000) / 1000) * 1000);
      // A timeupdate while the seek is still behind keeps the drag. Arriving drops it.
      holdScrub(scrubHold(scrubAtRef.current, at));
    };
    // A paused video fires no timeupdate, and live moves on without it.
    const paused = window.setInterval(() => {
      if (video.paused) tick();
    }, 1000);
    video.addEventListener("timeupdate", tick);
    video.addEventListener("seeked", tick);
    return () => {
      window.clearInterval(paused);
      video.removeEventListener("timeupdate", tick);
      video.removeEventListener("seeked", tick);
    };
  }, [channel.id, mediaNow]);

  useEffect(() => {
    if (!sleepUntil) return;
    const id = window.setInterval(() => {
      if (sleepDue(sleepUntil, Date.now())) onClose();
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepUntil, onClose]);

  useEffect(() => {
    const root = document.documentElement;
    if (theater && layout === "desktop") root.dataset.theater = "1";
    else delete root.dataset.theater;
    return () => {
      delete root.dataset.theater;
    };
  }, [theater, layout]);

  useEffect(() => {
    if (mode !== "full") return;
    const root = rootRef.current;
    if (!root) return;
    // On a TV the chrome takes the keys until the viewer moves to the picture.
    // A channel change must not pull focus off a control they are already on.
    if (layout === "tv") {
      const active = document.activeElement;
      if (active instanceof HTMLElement && root.contains(active)) return;
      const channelsBtn = channelsNamed(root, "button");
      focusRing(channelsBtn ?? root);
      return;
    }
    // A mouse or touch viewer gets no ring around the picture. After a key,
    // the browser carries the ring over on its own.
    root.focus({ preventScroll: true });
  }, [channel.id, mode, layout]);

  // The selected row keeps the keys and stays in view. A row the pointer
  // rests on is selected too, but it must not take focus from the keys.
  const hoverRow = useRef(false);
  useEffect(() => {
    if (panel !== "guide") return;
    const row = document.querySelectorAll<HTMLElement>(".mini-guide [role='option']")[guideRow];
    if (hoverRow.current) {
      hoverRow.current = false;
      return;
    }
    focusRing(row);
  }, [panel, guideRow]);

  function openGuide() {
    hoverRow.current = false;
    setGuideRow(matchedRow);
    setPanel("guide");
  }

  useEffect(() => {
    modeRef.current = mode;
    if (pendingTuneFires(mode)) return;
    window.clearTimeout(typedTimer.current);
    typed.current = "";
  }, [mode]);
  useEffect(() => () => window.clearTimeout(typedTimer.current), []);

  function detachSync() {
    if (!syncing || together) return;
    // The engine seeks forward on its next tick. Stop it before the playhead
    // moves, or a rewind is put back before React turns sync off.
    stream.releaseSync();
    setDetached(true);
  }

  function jump(delta: number) {
    const video = videoRef.current;
    if (!video) return;
    if (together) {
      seekTogether(video.currentTime + delta);
      return;
    }
    detachSync();
    video.currentTime = Math.max(0, video.currentTime + delta);
  }

  // Moves the group to this screen's time t, kept inside this screen's
  // playlist window: a frame no screen holds would leave every screen waiting.
  function seekTogether(t: number) {
    const video = videoRef.current;
    const media = stream.mediaNow();
    if (!video || !media || !video.seekable.length) return;
    const first = Math.min(video.seekable.start(0) + 1, video.currentTime);
    stream.command("seek", media + (Math.max(first, t) - video.currentTime) * 1000);
  }

  // A drag on the scrubber is one seek for the group, sent when it rests.
  function scrubTogether(value: number) {
    holdScrub(value);
    window.clearTimeout(scrubTimer.current);
    scrubTimer.current = window.setTimeout(() => {
      const video = videoRef.current;
      if (video?.seekable.length) seekTogether(video.seekable.start(0) + value);
      scrubTimer.current = window.setTimeout(() => holdScrub(null), 1000);
    }, 250);
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused && !syncHolding) playLive();
    else pauseLive();
  }

  // Pause drops sync for this visit; together, it pauses the group.
  function pauseLive() {
    const video = videoRef.current;
    if (!video) return;
    if (together) return stream.command("pause");
    detachSync();
    video.pause();
  }

  function playLive() {
    const video = videoRef.current;
    if (!video) return;
    if (together) return stream.command("play");
    void video.play();
  }

  // Sync heard a pause from outside the player: picture in picture, a media
  // key, the system. The picture is already paused.
  function viewerPaused() {
    if (together) stream.command("pause");
    else detachSync();
  }

  function goLive() {
    const video = videoRef.current;
    if (!video) return;
    const action = goLiveAction(together, syncing);
    if (action === "group") return stream.command("live");
    if (action === "arm") {
      setDetached(false);
      if (!opts.sync) setOpts((o) => ({ ...o, sync: true }));
      return;
    }
    void video.play();
  }

  // Plays the show on now from its start: in the live window when it still
  // holds it, else from a recording of this showing.
  function startOver() {
    if (!airing) return;
    if (startOverFrom === "recording" && held) {
      navigate(`/play?recording=${held.id}`);
      return;
    }
    const video = videoRef.current;
    const media = stream.mediaNow();
    if (startOverFrom !== "live" || !video || media === null || !video.seekable.length) return;
    // Read before detaching: the sync engine holds the broadcast clock.
    const target = Math.max(video.seekable.start(0) + 0.5, video.currentTime + (Date.parse(airing.start) - media) / 1000);
    if (together) return seekTogether(target);
    detachSync();
    video.currentTime = target;
    void video.play();
  }

  function stepTarget(dir: number): Channel | undefined {
    const i = channels.findIndex((c) => c.id === channel.id);
    return channels[(i + dir + channels.length) % channels.length];
  }

  function step(dir: number) {
    const next = stepTarget(dir);
    if (!next) return;
    setFlash({ id: next.id, dir: dir > 0 ? 1 : -1, n: (flash?.n ?? 0) + 1 });
    onChannel(next);
  }

  async function toggleRecord() {
    if (active) await stopRecord(active.id);
    else await record(channel, airing?.title || channel.displayName);
  }

  function tuneTyped(number: string) {
    typed.current = "";
    setEntry("");
    const hit = typedChannel(channels, number, true);
    if (hit && hit.id !== channel.id) onChannel(hit);
  }

  function lastChannel() {
    const prior = previous.current;
    if (!prior || prior.id === channel.id) return;
    onChannel(prior);
  }

  function onKey(event: ReactKey) {
    const k = canonicalKey(event);
    const target = event.target;
    const arrows = k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown";
    if (isTextField(target)) {
      if (k === "Escape" && target instanceof HTMLElement) {
        target.blur();
        event.preventDefault();
      }
      return;
    }
    // A slider keeps the arrows. Back and Escape still leave.
    if (target instanceof HTMLInputElement && target.type === "range" && arrows) return;
    if (target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio") && (k === " " || k === "Enter")) return;
    if (panel === "help" || panel === "sync") {
      // Enter, Space, Tab, and the arrows belong to the dialog. Everything else stays here.
      if (k === "Enter" || k === " " || k === "Tab" || arrows) return;
      if (k === "Escape" || k === "Backspace" || (panel === "help" && k === "?")) setPanel("none");
      event.preventDefault();
      return;
    }
    if (k === "Backspace" && typed.current) {
      event.preventDefault();
      window.clearTimeout(typedTimer.current);
      const next = typed.current.slice(0, -1);
      typed.current = next;
      setEntry(next);
      if (next) typedTimer.current = window.setTimeout(() => {
        if (pendingTuneFires(modeRef.current)) tuneTyped(typed.current);
      }, 1500);
      return;
    }
    // Wait for the whole number: tuning on each digit would take a tuner for 4.1 on the way to 41.1.
    // "51" is 5.1. The dot can be skipped; the echo stays up for 1.5 s.
    if (/^[0-9.]$/.test(k)) {
      event.preventDefault();
      const next = channelNumberContinues(channels, typed.current + k) ? typed.current + k : k;
      window.clearTimeout(typedTimer.current);
      if (typedChannel(channels, next, false)) return tuneTyped(next);
      typed.current = next;
      setEntry(next);
      typedTimer.current = window.setTimeout(() => {
        if (pendingTuneFires(modeRef.current)) tuneTyped(typed.current);
      }, 1500);
      return;
    }
    if (k === "Enter" && typed.current) {
      event.preventDefault();
      window.clearTimeout(typedTimer.current);
      tuneTyped(typed.current);
      return;
    }
    if (panel === "guide") {
      const backToChannels = () => {
        // The list is about to unmount with the focus in it. On a TV the button
        // (also named Channels) keeps the keys; elsewhere the picture does.
        if (layout === "tv") focusRing(channelsNamed(document, ".stage:not(.mini) button"));
        else focusRing(rootRef.current);
      };
      const action = guideListAction(k, event.repeat);
      if (action === "ignore") return;
      if (action === "close") {
        setPanel("none");
        backToChannels();
      } else if (action === "down") setGuideRow((r) => Math.min(channels.length - 1, r + 1));
      else if (action === "up") setGuideRow((r) => Math.max(0, r - 1));
      else if (action === "tune" && channels[guideRow]) {
        setPanel("none");
        onChannel(channels[guideRow]);
        backToChannels();
      } else return;
      event.preventDefault();
      return;
    }
    // On a TV the arrows walk the page and the buttons, the center Play button
    // included. The picture still seeks and changes channel when it has the
    // keys. A mini player must not take those keys from the page underneath it.
    const onPicture = target instanceof Element && target.matches("section.stage:not(.mini)");
    if (arrows && !liveArrowActs(layout === "tv", k, onPicture)) return;
    const actions: Record<string, () => void> = {
      Escape: () => {
        const action = escapeAction(document.fullscreenElement != null, panel !== "none");
        if (action === "exit-fullscreen") {
          void document.exitFullscreen();
          return;
        }
        if (action === "close-panel") setPanel("none");
        else onMinimize();
      },
      // A TV remote's Back arrives as Backspace, so it leaves the player like Escape.
      Backspace: () => (panel !== "none" ? setPanel("none") : onMinimize()),
      " ": togglePlay,
      ArrowLeft: () => jump(-15),
      ArrowRight: () => jump(30),
      // Channel up is the next number, as on a remote.
      ArrowUp: () => step(1),
      ArrowDown: () => step(-1),
      g: openGuide,
      m: () => {
        const stored = localStorage.getItem("broadwave-mv-layout");
        navigate(multiviewPath([channel.id], isLayout(stored) ? stored : "2up", channel.id, true));
      },
      i: () => setPanel((p) => (p === "info" ? "none" : "info")),
      r: () => void toggleRecord(),
      l: lastChannel,
      t: () => setTheater((on) => !on),
      "?": () => setPanel("help"),
      c: () => setOpts((o) => ({ ...o, captions: !o.captions })),
    };
    const fn = actions[k] ?? actions[k.toLowerCase()];
    if (!fn) return;
    if (ignoreHeldKey(k, event)) return;
    event.preventDefault();
    fn();
  }

  // A remote on another screen (a watch, or a phone working a TV) presses the
  // same buttons as the keys: up and down change channel like the arrows.
  const remoteRef = useRef({ step, togglePlay, toggleRecord, pauseLive, playLive, jump });
  useEffect(() => {
    remoteRef.current = { step, togglePlay, toggleRecord, pauseLive, playLive, jump };
    pauseHeard.current = viewerPaused;
  });
  // Picture in picture, media keys, headphones, and the system's controls
  // pause and play through the player, as its own buttons do.
  useEffect(() => {
    const media = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
    if (!media) return;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => remoteRef.current.playLive()],
      ["pause", () => remoteRef.current.pauseLive()],
      ["seekbackward", () => remoteRef.current.jump(-15)],
      ["seekforward", () => remoteRef.current.jump(30)],
    ];
    const set = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        media.setActionHandler(action, fn);
      } catch {
        // An action this browser does not know.
      }
    };
    for (const [action, fn] of handlers) set(action, fn);
    return () => {
      for (const [action] of handlers) set(action, null);
    };
  }, []);
  useEffect(() => {
    const off = events().on("screen.remote", (data) => {
      const { action } = (data ?? {}) as { action?: string };
      const paused = videoRef.current?.paused ?? false;
      const r = remoteRef.current;
      if (action === "up") r.step(-1);
      else if (action === "down") r.step(1);
      else if (action === "pause") r.pauseLive();
      else if (action === "play" && paused) r.playLive();
      else if (action === "record") void r.toggleRecord();
    });
    return () => {
      off();
    };
  }, []);

  // Nothing else on the page takes focus under the full player. A key that
  // lands on the page itself (focus lost to a remount or a click on nothing)
  // is the player's, or every key would go dead.
  const keyRef = useRef(onKey);
  useEffect(() => {
    keyRef.current = onKey;
  });
  useEffect(() => {
    if (mode !== "full") return;
    const onStray = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target !== document.body && event.target !== document.documentElement)) return;
      const root = rootRef.current;
      if (!root) return;
      focusRing(root);
      keyRef.current(event as unknown as ReactKey);
    };
    window.addEventListener("keydown", onStray);
    return () => window.removeEventListener("keydown", onStray);
  }, [mode]);

  const liveLabel = livePillLabel(syncing && sync.state !== "off", behind);
  const atLive = liveLabel === t("player.live");
  const flashChannel = flash ? channels.find((c) => c.id === flash.id) : undefined;
  const upNext = airing ? nextAfter(index, channel.id, Date.parse(airing.end)) : undefined;
  // The scrubber reads the broadcast's clock: 9:12 PM · 14s behind, and a way back to live.
  const liveTime = programAt ? (
    <span className="live-time">
      <span>{t("player.programAt", { time: timeLabel(programAt), state: liveLabel })}</span>
      {atLive ? null : (
        <button type="button" className="go-live" onClick={goLive}>
          {t("player.goLiveShort")}
        </button>
      )}
    </span>
  ) : undefined;

  function warmStep(dir: number) {
    const target = stepTarget(dir);
    if (target && target.id !== channel.id) warmNext(target.id);
  }
  const title = airing?.title || channel.displayName;
  const eyebrow = useMemo(
    () => (
      <>
        <span className="eyebrow-num">{channel.displayNumber}</span> {channelName(channel)}
        {airing ? <span className="eyebrow-dim">{t("player.sep")}{minutesLeft(airing, now)}</span> : null}
      </>
    ),
    [channel, airing, now],
  );

  const aligned = !together && sync.members > 1 && sync.state === "locked" && sync.timing?.aligned && Math.abs(sync.drift) <= 50;
  const syncLabel = !together && sync.members > 1 && independent(sync.timing)
    ? t("player.sync.separate", sync.members)
    : syncPillText(sync.state, together, sync.members);
  // Set before the text is chosen, so a later off still says sync was on.
  const syncWasOn = useRef(false);
  if (sync.state !== "off") syncWasOn.current = true;
  const syncSpoken = syncLiveText(sync.state, together, sync.members, syncWasOn.current, Math.abs(sync.drift) <= 50 ? sync.timing : undefined);
  // Sync trims flip the state several times a second. A screen reader hears
  // the first state at once and a change once it has held, from the full player only.
  const [syncHeard, setSyncHeard] = useState("");
  useEffect(() => {
    if (syncSpoken === syncHeard) return;
    const timer = window.setTimeout(() => setSyncHeard(syncSpoken), syncHeard ? 4000 : 0);
    return () => window.clearTimeout(timer);
  }, [syncSpoken, syncHeard]);
  const syncBadge =
    syncing && sync.state !== "off" ? (
      <button type="button" className={`sync-pill ${aligned ? "locked" : sync.state === "locked" ? "waiting" : sync.state}`} onClick={() => setPanel((p) => (p === "sync" ? "none" : "sync"))} aria-label={`${t("player.wholeHome")}, ${syncSpoken}`}>
        <SyncIcon />
        {syncLabel}
      </button>
    ) : null;

  return (
    <Stage
      videoRef={videoRef}
      rootRef={rootRef}
      mode={mode}
      onKeyDown={onKey}
      videoClass={zoom === "fit" ? "stage-video" : `stage-video ${zoom}`}
      eyebrow={eyebrow}
      title={title}
      score={airing?.gameId ? scores.get(airing.gameId) : undefined}
      onBack={onMinimize}
      backLabel={t("player.backBrowsing")}
      onExpand={onExpand}
      onClose={onClose}
      hold={panel !== "none"}
      liveLabel={liveLabel}
      onLive={goLive}
      position={scrubAt ?? span.at}
      // At live the playhead sits a few seconds short of the playlist's edge by design;
      // the bar ends at the playhead so Live reads as the end of the bar.
      duration={atLive && scrubAt === null ? Math.max(1, span.at) : span.len}
      onSeek={(value) => {
        const video = videoRef.current;
        if (!video || !video.seekable.length) return;
        if (together) return scrubTogether(value);
        holdScrub(value);
        detachSync();
        video.currentTime = video.seekable.start(0) + value;
      }}
      onJump={jump}
      onSwipe={step}
      timeText={liveTime}
      valueText={programAt ? t("player.programAt", { time: timeLabel(programAt), state: liveLabel }) : undefined}
      // The tuning card already names the channel; the note is for a change that is instant.
      syncHolding={syncHolding}
      flash={adjustment && !tuning && mode === "full" ? (
        <SyncProgress adjustment={adjustment} members={sync.members} />
      ) : flashChannel && !tuning ? (
        <p className="channel-flash" role="status" aria-label={t(flash!.dir > 0 ? "player.flashUp" : "player.flashDown", { channel: `${flashChannel.displayNumber} ${flashChannel.displayName}` })}>
          <span aria-hidden="true">{flash!.dir > 0 ? "▲" : "▼"}</span>
          <strong>{flashChannel.displayNumber}</strong>
          <span>{airingAt(index, flashChannel.id, now)?.title ?? flashChannel.displayName}</span>
        </p>
      ) : null}
      below={
        <>
          <section className="pb-now" aria-label={title}>
            <p className="pb-eyebrow">{eyebrow}</p>
            <h2 className="pb-title">{title}</h2>
            {airing?.subtitle ? <p className="pb-sub">{airing.subtitle}</p> : null}
            {airing ? <Progress value={progress(airing, now)} category={categoryOf(airing)} /> : null}
            {upNext ? (
              <p className="pb-next">
                {t("player.nextAt", { time: timeLabel(upNext.start) })} · <strong>{upNext.title}</strong>
              </p>
            ) : null}
          </section>
          <h3 className="pb-head">{t("player.channels")}</h3>
          <ul className="pb-list">
            {channels.map((c) => {
              const a = airingAt(index, c.id, now);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className={c.id === channel.id ? "pb-row current" : "pb-row"}
                    aria-current={c.id === channel.id ? "true" : undefined}
                    onPointerDown={() => c.id !== channel.id && warmNext(c.id)}
                    onClick={() => c.id !== channel.id && onChannel(c)}
                  >
                    <span className="pb-num">{c.displayNumber}</span>
                    <span className="pb-body">
                      <span className="pb-name">{channelName(c)}</span>
                      <span className="pb-show">{a?.title ?? t("player.noListingShort")}</span>
                      <Progress value={progress(a, now)} category={categoryOf(a)} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      }
      onTogglePlay={togglePlay}
      onSound={() => {
        const video = videoRef.current;
        if (video) saveSound(video);
      }}
      error={error}
      errorAction={
        stream.needsConfirm ? (
          <button type="button" className="btn small" onClick={stream.confirm}>
            {t("player.watchAnyway")}
          </button>
        ) : error ? (
          <button type="button" className="btn small" onClick={stream.retry}>
            {t("player.tryAgain")}
          </button>
        ) : null
      }
      note={error ? undefined : stream.reconnecting ? t("player.reconnecting") : notice ? notice : sentText ? sentText : !airing ? listingNote(listing.checks > 0) : undefined}
      noteAction={
        !error && !stream.reconnecting && !notice && !sentText && !airing ? (
          <button
            type="button"
            className="btn small"
            disabled={listing.checking}
            onClick={() => {
              const id = channel.id;
              setListing((row) => ({ ...row, checking: true }));
              void refresh(["airings"]).finally(() => {
                setListing((row) => (row.id === id ? { id, checks: row.checks + 1, checking: false } : row));
              });
            }}
          >
            {listing.checking ? t("player.checking") : t("player.checkListings")}
          </button>
        ) : null
      }
      badge={syncBadge}
      moreAside={panel === "move"}
      announce={
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-sync-live="">
          {mode === "full" ? syncHeard : ""}
        </span>
      }
      loading={tuning ? <TuningCard channel={channel} show={airing?.title} art={airing?.imageUrl ? `/media/art/airing/${airing.id}?w=960` : ""} mini={mode === "mini"} adjustment={adjustment} members={sync.members} /> : null}
      tools={
        <>
          <CastButton appId={server?.castAppId ?? ""} channelId={channel.id} playlist={stream.session?.playlist ?? ""} room={room} title={airing?.title || channel.displayName} subtitle={channel.displayName} />
          {layout === "phone" ? (
            <span className="channel-step">
              <button type="button" className="glass-icon" aria-label={t("player.nextChannel")} onPointerDown={() => warmStep(1)} onClick={() => step(1)}>
                <ChevronIcon style={{ transform: "rotate(-90deg)" }} />
              </button>
              <button type="button" className="glass-icon" aria-label={t("player.prevChannel")} onPointerDown={() => warmStep(-1)} onClick={() => step(-1)}>
                <ChevronIcon style={{ transform: "rotate(90deg)" }} />
              </button>
            </span>
          ) : null}
          <button type="button" className={panel === "guide" ? "glass-icon on" : "glass-icon"} onClick={() => (panel === "guide" ? setPanel("none") : openGuide())} aria-label={t("player.channels")} data-channels="">
            <ListIcon />
          </button>
          <button
            type="button"
            className="glass-icon"
            aria-label={t("player.sideBySide")}
            onClick={() => {
              const stored = localStorage.getItem("broadwave-mv-layout");
              navigate(multiviewPath([channel.id], isLayout(stored) ? stored : "2up", channel.id, true));
            }}
          >
            <SideBySideIcon />
          </button>
          {startOverFrom ? (
            <button type="button" className="text-btn" onClick={startOver}>
              {t("player.startOver")}
            </button>
          ) : null}
          <button type="button" className={active ? "record-btn on" : "record-btn"} onClick={() => void toggleRecord()} aria-pressed={!!active} aria-label={actionName(active ? t("player.stopRecording") : t("player.record"), airing?.title || channel.displayName)}>
            <RecordIcon />
            {active ? t("player.recording") : t("player.record")}
          </button>
          <button type="button" className={panel === "info" ? "glass-icon on" : "glass-icon"} onClick={() => setPanel((p) => (p === "info" ? "none" : "info"))} aria-label={copy.player.stats}>
            <InfoIcon />
          </button>
        </>
      }
      more={
        <div className="options-grid">
          <OptionRow label={t("player.quality")} value={opts.quality} options={Object.keys(qualityLabels()) as Options["quality"][]} labels={qualityLabels()} onChange={(quality) => setOpts((o) => ({ ...o, quality }))} />
          <OptionRow label={copy.player.sound} value={opts.audio} options={["auto", "surround", "stereo"]} labels={{ auto: t("player.auto"), surround: t("player.surround"), stereo: t("player.stereo") }} onChange={(audio) => setOpts((o) => ({ ...o, audio }))} />
          {stream.sounds ? (
            <OptionRow
              label={t("player.audio")}
              value={soundFor(stream.sounds, opts.track)?.role ?? "main"}
              options={stream.sounds.map((s) => s.role)}
              labels={Object.fromEntries(stream.sounds.map((s) => [s.role, s.name]))}
              onChange={(track) => setOpts((o) => ({ ...o, track }))}
            />
          ) : (
            <OptionRow label={t("player.audio")} value={opts.track} options={["main", "language", "described"]} labels={{ main: t("player.main"), language: t("player.secondLanguage"), described: t("player.described") }} onChange={(track) => setOpts((o) => ({ ...o, track }))} />
          )}
          {stream.canCaption ? (
            <OptionRow
              label={t("player.captions")}
              value={opts.captions ? "on" : "off"}
              options={["off", "on"]}
              labels={{ off: t("player.off"), on: t("player.on") }}
              onChange={(v) => setOpts((o) => ({ ...o, captions: v === "on" }))}
            />
          ) : null}
          {stream.canCaption && opts.captions ? (
            <>
              <OptionRow label={t("player.ccSize")} value={cc.size} options={["small", "medium", "large"]} labels={{ small: t("player.ccSmall"), medium: t("player.ccMedium"), large: t("player.ccLarge") }} onChange={(size) => styleCaptions({ size })} />
              <OptionRow label={t("player.ccBack")} value={cc.back} options={["none", "box", "solid"]} labels={{ none: t("player.ccNone"), box: t("player.ccBox"), solid: t("player.ccSolid") }} onChange={(back) => styleCaptions({ back })} />
              <OptionRow label={t("player.ccColor")} value={cc.color} options={["white", "yellow"]} labels={{ white: t("player.ccWhite"), yellow: t("player.ccYellow") }} onChange={(color) => styleCaptions({ color })} />
            </>
          ) : null}
          <OptionRow label={t("player.evenVolume")} value={opts.even ? "on" : "off"} options={["off", "on"]} labels={{ off: t("player.off"), on: t("player.on") }} onChange={(v) => setOpts((o) => ({ ...o, even: v === "on" }))} />
          <OptionRow
            label={t("player.motion")}
            value={picture}
            options={["broadcast", "smooth", "film"]}
            labels={{ broadcast: t("player.broadcast60"), smooth: t("player.smooth"), film: t("player.film24") }}
            onChange={(p) => {
              setPictureBase(settings);
              setPicturePick(p);
              void saveSettings({ pictureMode: p });
            }}
          />
          {sync.room ? (
            <OptionRow
              label={t("player.liveDelay")}
              value={sync.room.latency}
              options={["lowest", "balanced", "stable"]}
              labels={delayLabels()}
              onChange={(latency) => {
                setAsked({ channel: channel.id, delay: latency });
                saveLiveDelay(latency);
                events().command(room, "latency", { latency });
              }}
            />
          ) : null}
          {asked?.channel === channel.id && asked.delay === "lowest" && sync.room && sync.room.latency !== "lowest" ? (
            <p className="option-note" role="status">
              {copy.player.delayApple}
            </p>
          ) : null}
          <OptionRow
            label={t("player.pictureLabel")}
            value={zoom}
            options={["fit", "fill", "zoom"]}
            labels={{ fit: t("player.fit"), fill: t("player.fill"), zoom: t("player.zoom") }}
            onChange={(z) => {
              saveZoom(z);
            }}
          />
          <OptionRow
            label={copy.player.sleep}
            value={sleepFor ? String(sleepFor) : "off"}
            options={["off", "30", "60", "90"]}
            labels={{ off: t("player.off"), "30": t("player.min30"), "60": t("player.hr1"), "90": t("player.min90") }}
            onChange={(v) => {
              const minutes = v === "off" ? 0 : Number(v);
              setSleepFor(minutes);
              setSleepUntil(sleepUntilFrom(minutes, Date.now()));
            }}
          />
          <VolumeRow videoRef={videoRef} />
          {sleepFor ? (
            <p className="option-note" role="status">
              {sleepSentence(sleepFor)}
            </p>
          ) : null}
          <div className="option-actions">
            <button type="button" className="text-btn" onClick={() => setPanel((p) => (p === "info" ? "none" : "info"))}>
              {copy.player.stats}
            </button>
            {together ? null : (
              // The other screen would join the channel at live, not this group's moment.
              <button ref={moveButton} type="button" className={panel === "move" ? "text-btn on" : "text-btn"} onClick={() => setPanel((p) => (p === "move" ? "none" : "move"))} aria-expanded={panel === "move"}>
                {t("player.move")}
              </button>
            )}
          </div>
        </div>
      }
    >
      {entry ? (
        <p className="typed-number glass" role="status" aria-label={t("player.channelEntry", { entry })}>
          {entry}
        </p>
      ) : null}
      {panel === "guide" ? (
        <div className="mini-guide glass" role="listbox" aria-label={t("player.channels")} data-channels="">
          {channels.map((c, i) => {
            const a = airingAt(index, c.id, now);
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === guideRow}
                className={c.id === channel.id ? "mg-row current" : i === guideRow ? "mg-row on" : "mg-row"}
                onMouseEnter={() => {
                  if (i === guideRow) return;
                  hoverRow.current = true;
                  setGuideRow(i);
                }}
                onFocus={() => setGuideRow((current) => guideRowOnFocus(i, channels.length, current))}
                onClick={() => {
                  setPanel("none");
                  onChannel(c);
                }}
              >
                <span className="mg-num">{c.displayNumber}</span>
                <span className="mg-body">
                  <span className="mg-name">{c.displayName}</span>
                  <span className="mg-title">{a?.title ?? t("player.noListingShort")}</span>
                  <Progress value={progress(a, now)} category={categoryOf(a)} />
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      {panel === "info" ? (
        <div className="info-panel glass" role="dialog" aria-label={copy.player.stats}>
          <h3>{copy.player.stats}</h3>
          {session ? (
            <dl>
              <dt>{copy.player.playing}</dt>
              <dd>{session.stream.reason}</dd>
              <dt>{copy.player.source}</dt>
              <dd>{sourceLine(session.stream)}</dd>
              <dt>{copy.player.output}</dt>
              <dd>{outputLine(session.stream, playback)}</dd>
              <dt>{copy.player.bitrate}</dt>
              <dd>{bitrateText(session.stream.bitrate) || copy.player.waiting}</dd>
              <dt>{copy.player.dropped}</dt>
              <dd>{playback.total > 0 ? t("player.droppedOf", { dropped: playback.dropped, total: playback.total }) : "0"}</dd>
              <dt>{copy.player.buffer}</dt>
              <dd>{t("player.seconds", { n: playback.buffer.toFixed(1) })}</dd>
              <dt>{copy.player.behind}</dt>
              <dd>{formatBehind(behind)}</dd>
              <dt>{copy.player.drift}</dt>
              <dd>{playback.drift == null ? copy.player.waiting : t("player.milliseconds", { n: Math.round(playback.drift) })}</dd>
              <dt>{copy.player.rendition}</dt>
              <dd>{session.rendition || copy.player.waiting}</dd>
              <dt>{copy.player.encoder}</dt>
              <dd>{session.encoder || session.stream.encoder || copy.player.waiting}</dd>
              <dt>{copy.player.sound}</dt>
              <dd>{streamAudioLabel(session.stream.audio, session.stream.sourceAudio)}</dd>
              <dt>{copy.player.tuner}</dt>
              <dd>{session.shared ? t("player.shared", session.viewers) : t("player.thisScreen")}</dd>
            </dl>
          ) : (
            <p>{t("player.tuning")}</p>
          )}
        </div>
      ) : null}
      {panel === "help" ? <HelpDialog onClose={() => setPanel("none")} /> : null}
      {panel === "move" ? (
        <MovePanel
          channel={channel}
          onMoved={(name) => {
            setPanel("none");
            movedTo(name);
            onClose();
          }}
          onClose={() => {
            backToMove.current = true;
            setPanel("none");
          }}
        />
      ) : null}
      {panel === "sync" ? (
        <ModalPanel labelledBy="sync-panel-title" onClose={() => setPanel("none")}>
          <h3 id="sync-panel-title">{together ? t("player.watchingTogether") : t("player.wholeHome")}</h3>
          {together ? (
            <>
              <p className="dim">{t("player.togetherMoves")}</p>
              <ul className="together-list" aria-label={t("player.screensTogether")}>
                {(sync.room?.people ?? []).map((p, i) => (
                  <li key={`${p.name}:${p.kind}:${i}`}>{personLabel(p)}</li>
                ))}
              </ul>
              <div className="option-actions">
                <button type="button" className="btn" onClick={() => setTogetherOn(null)}>
                  {t("player.leave")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="dim">{aligned ? t("player.sameMomentCount", sync.members) : sync.members > 1 ? syncSpoken : t("player.sameMoment")}</p>
              {sync.timing ? (
                <ul className="together-list" aria-label={t("player.sync.details")}>
                  {sync.timing.screens.map((s, i, all) => (
                    <li key={`${s.id}-${i}`}>
                      {s.name || s.id}{s.name && all.some((other) => other !== s && other.name === s.name) ? " · " + s.id.slice(0, 4) : ""} · {screenState(s.state)}
                      {s.drift != null ? " · " + t("player.sync.ms", { value: s.drift }) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {sync.timing?.screens.some((s) => s.state === "manual" || s.state === "lost") ? (
                <button type="button" className="btn primary" onClick={() => events().command(room, "syncall")}>{t("player.sync.align")}</button>
              ) : null}
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={opts.sync}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setOpts((o) => ({ ...o, sync: checked }));
                    if (checked) setDetached(false);
                    else if (syncHolding) {
                      stream.releaseSync();
                      void videoRef.current?.play().catch(() => undefined);
                    }
                  }}
                />
                <span>{t("player.syncWith")}</span>
              </label>
              <p className="dim">
                {group?.people?.length
                  ? `${peopleSentence(group.people)} ${t("player.togetherBe", group.people.length)}`
                  : t("player.watchTogetherHint")}
              </p>
              <div className="option-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setTogetherOn(channel.id);
                    setDetached(false);
                    setOpts((o) => ({ ...o, sync: true }));
                  }}
                >
                  {group?.people?.length ? t("player.join") : t("player.watchTogether")}
                </button>
              </div>
            </>
          )}
        </ModalPanel>
      ) : null}
    </Stage>
  );
}

function OptionRow<T extends string>({
  label,
  value,
  options,
  labels,
  onChange,
}: {
  label: string;
  value: T | string;
  options: T[];
  labels: Record<string, string>;
  onChange: (v: T) => void;
}) {
  const labelId = useId();
  return (
    <div className="option-row">
      <span className="option-label" id={labelId}>
        {label}
      </span>
      <div className="segmented" role="group" aria-labelledby={labelId}>
        {options.map((o) => (
          <button key={o} type="button" className={value === o ? "seg on" : "seg"} aria-pressed={value === o} onClick={() => onChange(o)}>
            {labels[o] ?? o}
          </button>
        ))}
      </div>
    </div>
  );
}

function ModalPanel({ labelledBy, onClose, children }: { labelledBy: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div ref={ref} className="info-panel glass" role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1}>
      {children}
    </div>
  );
}

type PictureStats = { width: number; height: number; dropped: number; total: number; buffer: number; fps: number; drift: number | null };

function usePlaybackStats(videoRef: RefObject<HTMLVideoElement | null>, on: boolean): PictureStats {
  const [stats, setStats] = useState<PictureStats>({ width: 0, height: 0, dropped: 0, total: 0, buffer: 0, fps: 0, drift: null });
  const prev = useRef({ frames: 0, at: 0 });
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      const quality = video.getVideoPlaybackQuality?.();
      const dropped = quality?.droppedVideoFrames ?? 0;
      const total = quality?.totalVideoFrames ?? 0;
      const buffer = bufferedAhead(video);
      const now = performance.now();
      let fps = 0;
      if (prev.current.at > 0 && now - prev.current.at > 400 && total >= prev.current.frames) {
        fps = ((total - prev.current.frames) * 1000) / (now - prev.current.at);
      }
      prev.current = { frames: total, at: now };
      const raw = video.dataset.syncDrift;
      const drift = raw == null || raw === "" || Number.isNaN(Number(raw)) ? null : Number(raw);
      setStats({ width: video.videoWidth, height: video.videoHeight, dropped, total, buffer, fps, drift });
    }, 1000);
    return () => window.clearInterval(id);
  }, [videoRef, on]);
  return stats;
}

function VolumeRow({ videoRef }: { videoRef: RefObject<HTMLVideoElement | null> }) {
  const [level, setLevel] = useState(1);
  useEffect(() => {
    const video = videoRef.current;
    if (video) setLevel(video.volume);
  }, [videoRef]);
  return (
    <label className="option-row">
      <span className="option-label">{copy.player.volume}</span>
      <input
        className="volume"
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={level}
        aria-label={copy.player.volume}
        aria-valuetext={t("player.percent", { level: Math.round(level * 100) })}
        onChange={(event) => {
          const next = Number(event.target.value);
          setLevel(next);
          const video = videoRef.current;
          if (!video) return;
          video.volume = next;
          saveSound(video);
        }}
      />
    </label>
  );
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div ref={ref} className="info-panel help-panel glass" role="dialog" aria-modal="true" aria-label={copy.player.helpTitle} tabIndex={-1}>
      <h3>{copy.player.helpTitle}</h3>
      <ul className="key-list">
        {copy.player.keys.map(([key, what]) => (
          <li key={key}>
            <span>{key}</span>
            <span>{what}</span>
          </li>
        ))}
      </ul>
      <p>{copy.player.sleepHint}</p>
      <button type="button" className="btn small" onClick={onClose}>
        {copy.player.close}
      </button>
    </div>
  );
}

function sourceLine(stream: { sourceVideo?: string; sourceWidth?: number; sourceHeight?: number; scan?: string; sourceFps?: string }) {
  return joinFacts([stream.sourceVideo, sizeText(stream.sourceWidth, stream.sourceHeight), scanWord(stream.scan), stream.sourceFps]);
}

function outputLine(stream: { outputWidth?: number; outputHeight?: number; outputFps?: string; decode?: string; video?: string }, picture: PictureStats) {
  const width = picture.width || stream.outputWidth;
  const height = picture.height || stream.outputHeight;
  const fps = stream.outputFps || (picture.fps > 1 ? picture.fps.toFixed(2) : "");
  const decode = stream.decode === "gpu" ? t("player.gpu") : stream.decode === "cpu" ? t("player.cpu") : stream.video === "copy" ? t("player.direct") : "";
  return joinFacts([sizeText(width, height), fps, decode]);
}

function sizeText(width?: number, height?: number) {
  return width && height ? `${width}×${height}` : "";
}

function scanWord(scan?: string) {
  if (scan === "progressive") return t("player.progressive");
  if (scan === "interlaced") return t("player.interlaced");
  if (scan === "film") return t("player.film");
  return "";
}

function joinFacts(parts: Array<string | undefined>) {
  return parts.filter(Boolean).join(t("player.sep")) || copy.player.waiting;
}

function bitrateText(rate?: string) {
  if (!rate) return "";
  if (rate.endsWith("M")) return t("player.mbps", { rate: rate.slice(0, -1) });
  if (rate.endsWith("k")) return t("player.kbps", { rate: rate.slice(0, -1) });
  return rate;
}

function bufferedAhead(video: HTMLVideoElement) {
  const t = video.currentTime;
  let ahead = 0;
  for (let i = 0; i < video.buffered.length; i++) {
    const start = video.buffered.start(i);
    const end = video.buffered.end(i);
    if (start <= t + 0.05 && end >= t) {
      ahead = Math.max(ahead, end - t);
    }
  }
  return Math.max(0, ahead);
}

/** "Live" while lined up. Far enough behind, the pill says how far and is the way back. */
export function livePillLabel(synced: boolean, behindSeconds: number): string {
  if (synced || behindSeconds < 14) return t("player.live");
  return t("player.behind", { amount: formatBehind(behindSeconds) });
}

function formatBehind(seconds: number) {
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

/**
 * True from a channel or setting change until the picture is moving. The first
 * frame alone is not enough: sync can hold it while the room catches up.
 */
function useFirstFrame(videoRef: RefObject<HTMLVideoElement | null>, key: string) {
  const [readyKey, setReadyKey] = useState("");
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let from = -1;
    const onTime = () => {
      if (video.paused || video.readyState < 3) return;
      if (from < 0) from = video.currentTime;
      else if (video.currentTime - from >= 0.3) setReadyKey(key);
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [videoRef, key]);
  return readyKey !== key;
}

function TuningCard({ channel, show, art, mini, adjustment, members }: {
  channel: Channel; show?: string; art: string; mini: boolean; adjustment?: SyncStatus["adjustment"]; members: number;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = performance.now();
    const id = window.setInterval(() => setElapsed(performance.now() - started), 500);
    return () => window.clearInterval(id);
  }, [channel.id]);
  const step = tuneStepId(elapsed);
  return (
    <div className={mini ? "tuning mini" : "tuning"} role="status" aria-live="polite">
      {art ? <span className="tuning-art" aria-hidden="true" style={{ backgroundImage: `url(${art})` }} /> : null}
      <div className="tuning-card">
        <p className="tuning-num">
          {channel.displayNumber} <span>{channel.displayName}</span>
        </p>
        {show && show !== channel.displayName ? <p className="tuning-show">{show}</p> : null}
        {mini ? null : adjustment ? (
          <SyncProgress adjustment={adjustment} members={members} inline />
        ) : (
          <>
            <span className="tuning-bar" aria-hidden="true" />
            <p className="tuning-step">{t(step)}</p>
          </>
        )}
      </div>
    </div>
  );
}

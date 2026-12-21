import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { programSheetMessages } from "../../i18n/messages/programSheet.ts";
import { guideUiMessages } from "../../i18n/messages/guideUi.ts";
import { bind } from "../../i18n/runtime.ts";
import { fixSchedule } from "../../api";
import { useData } from "../../app/data";
import { usePlayer } from "../../app/player";
import { useDialogFocus } from "../../ui/useDialogFocus";
import { navigate } from "../../app/router";
import { useLayout } from "../../app/layout";
import { airingRules } from "../../lib/airingRules";
import { actionName } from "../../lib/actionName";
import { firstAiredDate } from "../../lib/format";
import { categoryLabel, categoryOf, isRecording, liveChannel, minutesLeft, progress, recordingKeys, spanLabel, dayLabel, timeLabel } from "../../lib/guide";
import type { Airing, Channel } from "../../types";
import { CloseIcon, PlayIcon, RecordIcon, StarIcon } from "../../ui/icons";
import { ArtFrame } from "../../ui/ArtFrame";
import { ChannelBadge, LiveDot, Progress } from "../../ui/primitives";
import { useAiringDetails } from "./useAiringDetails";
import { timedLink } from "../schedule/manual";
import { recordingOn } from "../../lib/recordingOn";

const t = bind({ ...guideUiMessages, ...programSheetMessages });

type Step = "record" | "series" | "later";

/**
 * On a TV a remote's Enter opens the sheet with Record focused, so a second or held
 * Enter would record. There the first press asks, and a second press records once the
 * key was let go in between. A pointer click is deliberate and needs no release.
 */
function useConfirmStep(ask: boolean) {
  const [armed, setArmed] = useState<Step | null>(null);
  const released = useRef(true);
  useEffect(() => {
    if (!ask) return;
    const up = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") released.current = true;
    };
    window.addEventListener("keyup", up, true);
    return () => window.removeEventListener("keyup", up, true);
  }, [ask]);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(null), 8000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  const press = (step: Step, event: MouseEvent, act: () => void) => {
    if (!ask) return act();
    if (armed === step && (released.current || event.detail > 0)) {
      setArmed(null);
      act();
      return;
    }
    // A fast remote can release before the next render.
    released.current = false;
    setArmed(step);
  };
  return { armed, press, disarm: () => setArmed(null) };
}

export function ProgramSheet({ channel, airing: listed, onClose, onWatch }: { channel: Channel; airing?: Airing; onClose: () => void; onWatch: (c: Channel) => void }) {
  const airing = useAiringDetails(listed);
  const { admin, now, refresh, planned, recordings, passes, record, recordSeries, recordOnce, removePass, favorite, stopRecord, allChannels } = useData();
  const shown = liveChannel(allChannels, channel);
  const player = usePlayer();
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  const cat = categoryOf(airing);
  const onNow = airing ? Date.parse(airing.start) <= now && Date.parse(airing.end) > now : true;
  const rec = airing ? isRecording(recordingKeys(planned, recordings), airing, now) : null;
  const active = recordingOn(recordings, channel.id, airing);
  const rules = airing ? airingRules(airing, passes, planned) : undefined;
  const hasPass = !!rules?.series;
  const once = rules?.once;
  const [message, setMessage] = useState("");
  const [moved, setMoved] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Set<Step>());
  async function save(step: Step, write: () => Promise<void>) {
    if (pending.current.has(step) || pending.current.has("later") || (step === "later" && pending.current.size)) return;
    pending.current.add(step);
    setSaving(true);
    setMessage("");
    try {
      await write();
    } finally {
      pending.current.delete(step);
      setSaving(pending.current.size > 0);
    }
  }
  const upcoming = airing ? Date.parse(airing.start) > now : false;
  const subject = airing?.title ?? channel.displayName;
  const named = (action: string) => actionName(action, subject);
  const confirm = useConfirmStep(useLayout() === "tv");
  const skipped = rules?.slot;
  const alt = skipped?.conflict && skipped.skipped && !skipped.manual ? skipped.suggestion : undefined;
  const when = alt && [dayLabel(alt.start, now), timeLabel(alt.start), alt.guideNumber].filter(Boolean).join(" · ");
  const pass = skipped && passes.find((p) => p.id === skipped.passId);
  const mayMoveSeries = pass?.kind !== "once" && !!pass?.channelId && pass.channelId !== alt?.channelId;
  async function moveAiring() {
    if (!alt || !skipped || !when) return;
    try {
      // The server compares both slots to the current plan before it writes.
      const result = await fixSchedule({
        passId: skipped.passId,
        channelId: skipped.airing.channelId,
        start: skipped.airing.start,
        suggestionChannelId: alt.channelId,
        suggestionStart: alt.start,
      });
      const saved = result.items.some((i) => i.airing.channelId === alt.channelId &&
        Date.parse(i.airing.start) === Date.parse(alt.start) && !i.skipped && !i.waiting && !i.conflict);
      if (saved) setMoved(t("guideUi.laterSaved", { when }));
      else setMessage(t("guideUi.recheckLater"));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("guideUi.recheckLater"));
    } finally {
      await refresh(["passes"]).catch(() => setMessage(t("guideUi.recheckLater")));
      ref.current?.querySelector<HTMLElement>(".ps-later-result, [role=alert]")?.focus();
    }
  }
  const recordLabel = confirm.armed === "record" ? t("guideUi.confirmRecord") : t("guideUi.record");
  const seriesLabel = hasPass
    ? rules?.scheduled || active ? t("guideUi.seriesRecording") : t("guideUi.ruleSaved")
    : confirm.armed === "series"
      ? cat === "sports"
        ? t("guideUi.confirmEvery")
        : t("guideUi.confirmSeries")
      : cat === "sports"
        ? t("guideUi.recordEvery")
        : t("guideUi.recordSeries");

  // The star is the channel's, not the show's, so it sits by the channel and its label says so.
  const star = (
    <button type="button" className="glass-icon ps-star" onClick={() => void favorite(shown)} aria-pressed={shown.favorite} aria-label={t("guideUi.favoriteChannel", { channel: shown.displayName })} title={t("guideUi.favoriteChannel", { channel: shown.displayName })}>
      <StarIcon filled={shown.favorite} />
    </button>
  );

  // On the body, so no page container's stacking puts the phone tab bar over the sheet.
  return createPortal(
    <div className="sheet-layer" onClick={onClose}>
      <div ref={ref} className="program-sheet glass" data-cat={cat} role="dialog" aria-modal="true" aria-label={airing?.title ?? channel.displayName} onClick={(e) => e.stopPropagation()}>
        <div className="ps-art" data-cat={cat}>
          {airing?.imageUrl ? <ArtFrame src={`/media/art/airing/${airing.id}?w=640`} width={airing.imageWidth} height={airing.imageHeight} /> : null}
          <button type="button" className="glass-icon ps-close" onClick={onClose} aria-label={t("guideUi.close")}>
            <CloseIcon />
          </button>
          {/* Over a picture the badge covered the art. It moves under it. */}
          {airing?.imageUrl ? null : (
            <div className="ps-art-meta">
              <ChannelBadge channel={channel} size="lg" />
              {onNow && airing ? <LiveDot /> : null}
              {star}
            </div>
          )}
        </div>
        <div className="ps-body">
          {airing?.imageUrl ? (
            <div className="ps-channel">
              <ChannelBadge channel={channel} />
              {onNow ? <LiveDot /> : null}
              {star}
            </div>
          ) : null}
          <p className="ps-eyebrow">
            {airing ? `${categoryLabel[cat]} · ${dayLabel(airing.start, now)} · ${spanLabel(airing)}` : t("guideUi.noListing")}
          </p>
          <h2 className="ps-title">{airing?.title ?? channel.displayName}</h2>
          {airing?.subtitle ? <p className="ps-sub">{airing.subtitle}</p> : null}
          {onNow && airing ? (
            <div className="ps-progress">
              <Progress value={progress(airing, now)} category={cat} />
              <span>{minutesLeft(airing, now)}</span>
            </div>
          ) : null}
          <div className="ps-tags">
            {airing?.new ? <span className="tag new">{t("guideUi.new")}</span> : null}
            {airing?.live && !onNow ? <span className="tag">{t("guideUi.live")}</span> : null}
            {airing?.premiere ? <span className="tag">{t("guideUi.premiere")}</span> : null}
            {airing?.finale ? <span className="tag">{t("guideUi.finale")}</span> : null}
            {airing?.rating ? <span className="tag">{airing.rating}</span> : null}
            {airing?.episodeLabel ? <span className="tag">{airing.episodeLabel}</span> : null}
            {rec === "recording" ? <span className="tag rec">{t("guideUi.recording")}</span> : rules?.scheduled ? <span className="tag rec">{t("guideUi.willRecord")}</span> : null}
          </div>
          {airing?.originalAir && firstAiredDate(airing.originalAir, airing.start) ? <p className="ps-sub">{t("guideUi.firstAired", { date: firstAiredDate(airing.originalAir, airing.start) })}</p> : null}
          {airing?.cast ? <p className="ps-sub">{airing.cast}</p> : null}
          {airing?.description && airing.description.trim() !== airing.subtitle?.trim() ? <p className="ps-desc">{airing.description}</p> : null}
          {moved ? <p role="status" tabIndex={-1} className="ps-later-result">{moved}</p> : null}
          {upcoming && alt && when && !moved ? (
            <div className="ps-later">
              <strong>{t("guideUi.later")}</strong>
              <span>{alt.title} · {when}</span>
              <span>{mayMoveSeries ? t("guideUi.changeStation") : t("guideUi.protect")}</span>
              <button
                type="button"
                className="btn"
                aria-disabled={saving}
                onBlur={confirm.disarm}
                onClick={(event) => confirm.press("later", event, () => void save("later", moveAiring))}
              >
                {confirm.armed === "later" ? t("guideUi.confirmLater") : t("guideUi.recordLater")}
              </button>
            </div>
          ) : null}
          {message && <p tabIndex={-1} role="alert">{message}</p>}
          <div className="ps-actions" aria-busy={saving}>
            {onNow ? (
              <button type="button" className="btn primary" onClick={() => onWatch(shown)}>
                <PlayIcon /> {t("guideUi.watch")}
              </button>
            ) : null}
            {onNow ? (
              <button
                type="button"
                className="btn"
                aria-label={named(t("guideUi.watchTogether"))}
                onClick={() => {
                  const current = player.channel?.id;
                  const ids = current && current !== channel.id ? [current, channel.id] : [channel.id];
                  navigate(`/multiview?ch=${ids.join(",")}&layout=2up&focus=${channel.id}${ids.length < 2 ? "&add=1" : ""}`);
                  onClose();
                }}
              >
                {t("guideUi.watchTogether")}
              </button>
            ) : null}
            {airing && onNow ? (
              active ? (
                <button type="button" className="btn" aria-label={named(t("guideUi.stopRecording"))} onClick={() => void save("record", () => stopRecord(active.id, setMessage))}>
                  <RecordIcon className="tally" /> {t("guideUi.stopRecording")}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  aria-label={named(recordLabel)}
                  onBlur={confirm.disarm}
                  onClick={(event) => confirm.press("record", event, () => void save("record", () => record(channel, airing.title, setMessage)))}
                >
                  <RecordIcon className="tally" /> {recordLabel}
                </button>
              )
            ) : null}
            {upcoming && !moved && (rules?.conflict || rules?.waiting || (once && !rules?.scheduled)) ? (
              <button type="button" className="btn" onClick={() => { onClose(); navigate("/schedule"); }}>
                {rules?.conflict ? t("guideUi.reviewConflict") : t("guideUi.checkSchedule")}
              </button>
            ) : null}
            {airing && upcoming && !moved && (!hasPass || !rules?.scheduled) ? (
              once ? (
                <button type="button" className="btn" aria-label={named(t("guideUi.dontRecord"))} onClick={() => void save("record", () => removePass(once.id, setMessage))}>
                  <RecordIcon className="tally" /> {t("guideUi.dontRecord")}
                </button>
              ) : !rules?.scheduled && !rules?.conflict && !rules?.waiting ? (
                <button
                  type="button"
                  className="btn primary"
                  aria-label={named(recordLabel)}
                  onBlur={confirm.disarm}
                  onClick={(event) => confirm.press("record", event, () => void save("record", () => recordOnce(airing, channel, setMessage)))}
                >
                  <RecordIcon className="tally" /> {recordLabel}
                </button>
              ) : null
            ) : null}
            {airing ? (
              <button
                type="button"
                className="btn"
                disabled={hasPass}
                aria-label={named(seriesLabel)}
                onBlur={confirm.disarm}
                onClick={(event) => confirm.press("series", event, () => void save("series", () => recordSeries(airing.title, channel.id, setMessage)))}
              >
                {seriesLabel}
              </button>
            ) : null}
            {/* A set time on this channel, for a stretch the guide lists nothing for. A listed show has Record. */}
            {airing ? null : (
              <button
                type="button"
                className="btn"
                aria-label={t("guideUi.recordTimeOn", { channel: `${channel.displayNumber} ${channel.displayName}` })}
                onClick={() => {
                  onClose();
                  navigate(timedLink(channel.id));
                }}
              >
                <RecordIcon className="tally" /> {t("guideUi.recordTime")}
              </button>
            )}
            {!airing && admin ? (
              <button type="button" className="btn" onClick={() => {
                onClose();
                navigate(`/settings/tuners?match=${channel.id}`);
              }}>
                {t("guideUi.match")}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

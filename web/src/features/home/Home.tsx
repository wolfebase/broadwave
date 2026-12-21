import { useEffect, useMemo, useState } from "react";
import { homeMessages } from "../../i18n/messages/home.ts";
import { bind } from "../../i18n/runtime.ts";
import { getTeams, retireDevice } from "../../api";
import { useData } from "../../app/data";
import { usePlayer } from "../../app/player";
import { navigate } from "../../app/router";
import { actionName } from "../../lib/actionName";
import { channelName } from "../../lib/channelName";
import { airingAt, categoryLabel, dayLabel, minutesLeft, nextAfter, progress, timeLabel, type Category } from "../../lib/guide";
import type { Airing, Channel, TeamFollow } from "../../types";
import { PlayIcon, RecordIcon } from "../../ui/icons";
import { ProgramSheet } from "../guide/ProgramSheet";
import { continueWatching, upNext } from "../library/resume";
import { isLayout, layoutForCount, layoutLabel, multiviewPath, savedSets } from "../multiview/storage";
import { Atsc3Tag, ChannelBadge, Empty, LiveDot, Progress } from "../../ui/primitives";
import { RecordingCard, Shelf } from "../../ui/shelf";
import { bareDate, isGame } from "../sports/listing";
import { gameKey, missingTuners } from "./homeRails";
import { recordingOn } from "../../lib/recordingOn";
import { footballArt } from "./football";
import { episodeTag } from "../library/model";
import { homeCategory, homeHeading } from "./programIdentity";
import { ProgramArt } from "./ProgramArt";
import "./home.css";
import "./homeArt.css";

const t = bind(homeMessages);

type Live = { channel: Channel; airing?: Airing; cat: Category };

function detail(a: Airing) {
  const { title, subtitle } = homeHeading(a);
  const sub = subtitle !== title && !bareDate(subtitle) ? subtitle : "";
  const tag = episodeTag(a);
  return [tag, tag === sub ? "" : sub].filter(Boolean).join(" · ");
}

function CardTitle({ airing, fallback }: { airing: Airing; fallback: string }) {
  const sub = detail(airing);
  return (
    <span className="nc-heading">
      <span className="nc-title" dir="auto">{homeHeading(airing).title.trim() || fallback}</span>
      {sub ? <span className="nc-detail" dir="auto">{sub}</span> : null}
    </span>
  );
}

function mentions(text: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

export function Home() {
  const { channels, index, now, recordings, ready, channelsReady, settled, record, stopRecord, devices, admin, refresh, settings } = useData();
  const player = usePlayer();
  const [selected, setSelected] = useState<{ channel: Channel; airing: Airing } | null>(null);
  // Saved listings can paint before this visit's settings. A watcher-only
  // device cannot read the household preference. Use local art until safe.
  const imagePolicy = !channelsReady ? "wait" : !admin || settings.hideScores === "1" ? "safe" : "all";
  const [teams, setTeams] = useState<TeamFollow[]>([]);
  useEffect(() => {
    getTeams().then((r) => setTeams(r.teams)).catch(() => setTeams([]));
  }, []);

  const live: Live[] = useMemo(
    () =>
      channels.map((channel) => {
        const airing = airingAt(index, channel.id, now);
        return { channel, airing, cat: homeCategory(airing) };
      }),
    [channels, index, now],
  );

  const [preview, setPreview] = useState<number>();
  const spotlights = useMemo(() => {
    // A game leads; a sports talk show or a sitcom about a team does not.
    const score = (l: Live) => (l.cat === "sports" && l.airing && isGame(l.airing) ? 4 : 0) + (l.channel.favorite ? 2 : 0) + (l.airing ? 1 : 0) + (l.channel.hd ? 0.5 : 0);
    const seen = new Set<string>();
    const picks = [...live].sort((a, b) => score(b) - score(a)).filter((l) => {
      if (!l.airing) return false;
      const key = gameKey(l.airing);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 5);
    return picks.length ? picks : live.slice(0, 1);
  }, [live]);
  const hero = spotlights.find((l) => l.channel.id === preview) ?? spotlights[0];
  const heading = hero?.airing ? homeHeading(hero.airing) : undefined;
  const sub = hero?.airing ? detail(hero.airing) : "";
  const football = footballArt(hero?.airing);

  // Every channel is on the air, listed or not. A fresh antenna install has no guide yet.
  const onNow = useMemo(
    () => [...live].sort((a, b) => Number(b.channel.favorite) - Number(a.channel.favorite) || Number(!!b.airing) - Number(!!a.airing)),
    [live],
  );

  const yours = useMemo(() => {
    const names = teams.flatMap((team) => [team.short, team.name].filter((name): name is string => !!name && name.length >= 4));
    if (names.length === 0) return [];
    const out: { channel: Channel; airing: Airing }[] = [];
    const until = now + 36 * 3600_000;
    for (const channel of channels) {
      for (const airing of index.get(channel.id) ?? []) {
        const start = Date.parse(airing.start);
        if (Date.parse(airing.end) <= now || start > until) continue;
        const text = `${airing.title} ${airing.subtitle ?? ""}`;
        if (names.some((name) => mentions(text, name))) out.push({ channel, airing });
      }
    }
    return uniqueGames(out).slice(0, 12);
  }, [teams, channels, index, now]);

  const sports = useMemo(() => {
    const out: { channel: Channel; airing: Airing }[] = [];
    const until = now + 48 * 3600_000;
    for (const channel of channels) {
      for (const a of index.get(channel.id) ?? []) {
        const s = Date.parse(a.start);
        if (Date.parse(a.end) > now && s < until && homeCategory(a) === "sports" && isGame(a)) out.push({ channel, airing: a });
      }
    }
    // A game on two stations, or already under Your teams, shows once.
    const taken = new Set(yours.map((y) => gameKey(y.airing)));
    return uniqueGames(out)
      .filter((g) => !taken.has(gameKey(g.airing)))
      .slice(0, 16);
  }, [channels, index, now, yours]);

  const tonight = useMemo(() => {
    const d = new Date(now);
    d.setHours(20, 0, 0, 0);
    if (d.getTime() + 3 * 3600_000 < now) d.setDate(d.getDate() + 1);
    const at = Math.max(now, d.getTime()) + 60_000;
    // Tonight leaves out what the sports rows already show, and a show on two stations.
    const taken = new Set([...yours, ...sports].map((g) => gameKey(g.airing)));
    return uniqueGames(
      channels
        .map((channel) => ({ channel, airing: airingAt(index, channel.id, at) }))
        .filter((x): x is { channel: Channel; airing: Airing } => !!x.airing && homeCategory(x.airing) !== "other"),
    )
      .filter((x) => !taken.has(gameKey(x.airing)))
      .slice(0, 14);
  }, [channels, index, now, yours, sports]);
  const missing = missingTuners(devices, now);
  const heroRecording = hero ? recordingOn(recordings, hero.channel.id, hero.airing) : undefined;

  const recordingNow = recordings.filter((r) => r.status === "recording");
  const resume = useMemo(() => continueWatching(recordings), [recordings]);
  const offers = useMemo(() => upNext(recordings, 10 - resume.length), [recordings, resume.length]);
  const recent = recordings.filter((r) => r.status !== "recording" && !r.missing && !resume.includes(r) && !offers.some((o) => o.next === r)).slice(0, 12);

  function gameCard({ channel, airing }: { channel: Channel; airing: Airing }) {
    const liveNow = Date.parse(airing.start) <= now;
    const game = homeHeading(airing);
    return (
      <button
        key={airing.id}
        type="button"
        className="sport-card"
        aria-haspopup={liveNow ? undefined : "dialog"}
        onClick={() => liveNow ? player.open(channel) : setSelected({ channel, airing })}
      >
        <ProgramArt policy={imagePolicy} airing={airing} station={channel.displayNumber} />
        <span className="sc-when">{liveNow ? <LiveDot /> : `${dayLabel(airing.start, now)} · ${timeLabel(airing.start)}`}</span>
        <span className="sc-title" dir="auto">{game.title}</span>
        {game.subtitle && !bareDate(game.subtitle) ? <span className="sc-sub" dir="auto">{game.subtitle}</span> : null}
        <ChannelBadge channel={channel} size="sm" />
      </button>
    );
  }

  if (!settled && channels.length === 0) {
    return (
      <div className="home" aria-busy="true">
        <div className="skel hero-skel" />
        <div className="skel-row">
          <div className="skel" />
          <div className="skel" />
          <div className="skel" />
        </div>
      </div>
    );
  }

  if (ready && settled && channels.length === 0) {
    return (
      <div className="home">
        <Empty title={t("home.emptyTitle")} action={<button className="btn primary" onClick={() => navigate("/settings#sources")}>{t("home.setup")}</button>}>
          {t("home.emptyBody")}
        </Empty>
      </div>
    );
  }

  return (
    <div className="home">
      {hero ? (
        <section className="hero" data-cat={hero.cat}>
          <ProgramArt key={hero.channel.id} policy={imagePolicy} airing={hero.airing} station={hero.channel.displayNumber} liveChannel={hero.channel.id} featured />
          <div className="hero-glow" aria-hidden="true" />
          <div className="hero-body">
            <div className="hero-meta">
              <LiveDot label={t("home.liveNow")} />
              {hero.cat !== "other" ? <span className="hero-cat">{football ? hero.airing?.title : categoryLabel[hero.cat]}</span> : null}
            </div>
            {football ? (
              <h1 className="hero-title" aria-label={heading?.title}>
                {football.away.name} <br /><span>{football.separator}</span> {football.home.name}
              </h1>
            ) : <h1 className="hero-title" dir="auto">{heading?.title.trim() || hero.channel.displayName}</h1>}
            {!football && sub ? <p className="hero-sub" dir="auto">{sub}</p> : null}
            <div className="hero-line">
              <ChannelBadge channel={hero.channel} />
              {hero.airing ? (
                <>
                  <Progress value={progress(hero.airing, now)} category={hero.cat} />
                  <span className="hero-left">{minutesLeft(hero.airing, now)}</span>
                </>
              ) : null}
            </div>
            <div className="hero-actions">
              <button type="button" className="btn primary big" onClick={() => player.open(hero.channel)}>
                <PlayIcon /> {t("home.watch")}
              </button>
              {hero.airing ? (
                heroRecording ? (
                  <button type="button" className="btn big" aria-pressed="true" aria-label={actionName(t("home.stopRecording"), heading?.title ?? hero.airing.title)} onClick={() => void stopRecord(heroRecording.id)}>
                    <RecordIcon className="tally" /> {t("home.recording")}
                  </button>
                ) : (
                  <button type="button" className="btn big" aria-label={actionName(t("home.record"), heading?.title ?? hero.airing.title)} onClick={() => void record(hero.channel, hero.airing!.title)}>
                    <RecordIcon className="tally" /> {t("home.record")}
                  </button>
                )
              ) : null}
              {(() => {
                const n = nextAfter(index, hero.channel.id, hero.airing ? Date.parse(hero.airing.end) : now);
                return n ? (
                  <span className="hero-next" dir="auto">{t("home.nextAt", { time: timeLabel(n.start), title: n.title })}</span>
                ) : null;
              })()}
            </div>
          </div>
          {spotlights.length > 1 ? (
            <div className="hero-picks" role="group" aria-label={t("home.featured")}>
              {spotlights.map(({ channel, airing }) => {
                const title = airing ? homeHeading(airing).title : channel.displayName;
                return (
                  <button
                    key={channel.id}
                    type="button"
                    aria-label={t("home.preview", { title })}
                    aria-pressed={channel.id === hero.channel.id}
                    title={title}
                    onClick={() => setPreview(channel.id)}
                  >
                    <span>{channel.displayNumber}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {missing.length > 0 ? (
        <div className="home-banner" role="status">
          <p>{missing.length === 1 ? t("home.tunerMissing", { name: missing[0].name, since: missing[0].since }) : t("home.tunersMissing", missing.length)}</p>
          <span className="home-banner-actions">
            {admin && missing.length === 1 ? (
              <button type="button" className="btn small ghost" aria-label={actionName(t("home.removeTuner"), missing[0].name)} onClick={() => void retireDevice(missing[0].id, true).then(() => refresh(["devices"]), () => navigate("/sources"))}>
                {t("home.removeTuner")}
              </button>
            ) : null}
            <button type="button" className="btn small" onClick={() => navigate("/sources")}>
              {t("home.checkTuners")}
            </button>
          </span>
        </div>
      ) : null}

      {recordingNow.filter((r) => r.id !== heroRecording?.id).length > 0 ? (
        <div className="rec-strip">
          {recordingNow.filter((r) => r.id !== heroRecording?.id).map((r) => (
            <span key={r.id} className="rec-chip">
              <span className="live-dot-light" aria-hidden="true" /> {t("home.recordingTitle", { title: r.title })}
            </span>
          ))}
        </div>
      ) : null}

      {resume.length + offers.length > 0 ? (
        <Shelf title={t("home.continueWatching")}>
          {resume.map((r) => (
            <RecordingCard key={r.id} rec={r} episode={episodeTag(r)} />
          ))}
          {offers.map(({ next, gap }) => next ? (
            <RecordingCard key={next.id} rec={next} episode={episodeTag(next)} badge={t("home.upNext")} />
          ) : (
            <button key={gap.title} type="button" className="rec-card" onClick={() => navigate(`/search?q=${encodeURIComponent(gap.title)}`)}>
              <span className="rc-poster rc-gap">{episodeTag(gap)}</span>
              <span className="rc-title">{gap.title}</span>
              <span className="rc-sub">{t("home.findEpisode")}</span>
            </button>
          ))}
        </Shelf>
      ) : null}

      <Shelf title={t("home.onNow")} action={<button className="text-btn" onClick={() => navigate("/guide")}>{t("home.guide")}</button>}>
        {onNow.length === 0 && !settled ? (
          <div className="skel-row" aria-hidden="true">
            <div className="skel" />
            <div className="skel" />
          </div>
        ) : null}
        {onNow.map((l) => (
          <button key={l.channel.id} type="button" className="now-card" data-cat={l.cat} onClick={() => player.open(l.channel)}>
            <ProgramArt policy={imagePolicy} airing={l.airing} station={l.channel.displayNumber} liveChannel={l.channel.id} />
            <span className="nc-top">
              <span className="nc-num">{l.channel.displayNumber}</span>
              {l.channel.standard === "atsc3" ? <Atsc3Tag /> : null}
              <span className="nc-name">{channelName(l.channel)}</span>
            </span>
            {l.airing ? (
              <>
                <CardTitle airing={l.airing} fallback={t("home.onTheAir")} />
                <span className="nc-foot">
                  <Progress value={progress(l.airing, now)} category={l.cat} />
                  <span>{minutesLeft(l.airing, now)}</span>
                </span>
              </>
            ) : (
              <span className="nc-title nc-unlisted">{t("home.onTheAir")}</span>
            )}
          </button>
        ))}
      </Shelf>

      {yours.length > 0 ? (
        <Shelf title={t("home.yourTeams")} action={<button className="text-btn" onClick={() => navigate("/sports")}>{t("home.sports")}</button>}>
          {yours.map(gameCard)}
        </Shelf>
      ) : null}

      {sports.length > 0 ? (
        <Shelf
          title={t("home.sports")}
          action={
            <>
              {sports.filter((s) => Date.parse(s.airing.start) <= now).length >= 2 ? (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    const ids = sports.filter((s) => Date.parse(s.airing.start) <= now).slice(0, 4).map((s) => s.channel.id);
                    const layout = layoutForCount(ids.length);
                    navigate(multiviewPath(ids, layout, ids[0]));
                  }}
                >
                  {t("home.watchTogether")}
                </button>
              ) : null}
              <button className="text-btn" onClick={() => navigate("/sports")}>{t("home.allSports")}</button>
            </>
          }
        >
          {sports.map(gameCard)}
        </Shelf>
      ) : null}

      {savedSets().length > 0 ? (
        <Shelf title={t("home.savedSets")}>
          {savedSets().map((set) => {
            const layout = set.layout && isLayout(set.layout) ? set.layout : layoutForCount(set.channels.length);
            const sound = set.sound && set.channels.includes(set.sound) ? set.sound : undefined;
            const path = multiviewPath(set.channels, layout, sound ?? set.channels[0]) + (sound ? "&fixed=1" : "");
            return (
              <button key={set.channels.join(",")} type="button" className="now-card" onClick={() => navigate(path)}>
                <span className="nc-title" dir="auto">{set.name}</span>
                <span className="nc-foot dim">{layoutLabel(layout)}</span>
              </button>
            );
          })}
        </Shelf>
      ) : null}

      {tonight.length > 0 ? (
        <Shelf title={t("home.tonight")}>
          {tonight.map(({ channel, airing }) => (
            <button key={airing.id} type="button" className="now-card tonight" data-cat={homeCategory(airing)} aria-haspopup="dialog" onClick={() => setSelected({ channel, airing })}>
              <ProgramArt policy={imagePolicy} airing={airing} station={channel.displayNumber} />
              <span className="nc-top">
                <span className="nc-num">{channel.displayNumber}</span>
                <span className="nc-name">{timeLabel(airing.start)}</span>
              </span>
              <CardTitle airing={airing} fallback={channel.displayName} />
              <span className="nc-foot dim">{categoryLabel[homeCategory(airing)]}</span>
            </button>
          ))}
        </Shelf>
      ) : null}

      {recent.length > 0 ? (
        <Shelf title={t("home.recent")} action={<button className="text-btn" onClick={() => navigate("/recordings")}>{t("home.recordings")}</button>}>
          {recent.map((r) => (
            <RecordingCard key={r.id} rec={r} />
          ))}
        </Shelf>
      ) : null}
      {selected ? (
        <ProgramSheet
          {...selected}
          onClose={() => setSelected(null)}
          onWatch={(channel) => {
            setSelected(null);
            player.open(channel);
          }}
        />
      ) : null}
    </div>
  );
}

/** Soonest first, each show once: a game on two stations is one game. */
function uniqueGames<T extends { airing: Airing }>(list: T[]): T[] {
  const seen = new Set<string>();
  return [...list]
    .sort((a, b) => a.airing.start.localeCompare(b.airing.start))
    .filter((item) => {
      const key = gameKey(item.airing);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

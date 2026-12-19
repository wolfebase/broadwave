import { useEffect, useMemo, useState } from "react";
import { homeMessages } from "../../i18n/messages/home.ts";
import { bind } from "../../i18n/runtime.ts";
import { getTeams, retireDevice } from "../../api";
import { useData } from "../../app/data";
import { usePlayer } from "../../app/player";
import { navigate } from "../../app/router";
import { actionName } from "../../lib/actionName";
import { channelName } from "../../lib/channelName";
import { airingAt, categoryLabel, categoryOf, dayLabel, minutesLeft, nextAfter, progress, timeLabel, type Category } from "../../lib/guide";
import type { Airing, Channel, TeamFollow } from "../../types";
import { PlayIcon, RecordIcon } from "../../ui/icons";
import { continueWatching } from "../library/resume";
import { isLayout, layoutForCount, layoutLabel, multiviewPath, savedSets } from "../multiview/storage";
import { ArtFrame } from "../../ui/ArtFrame";
import { useHasFrame } from "../../ui/frames";
import { LiveFrame } from "../../ui/LiveFrame";
import { Atsc3Tag, ChannelBadge, Empty, LiveDot, Progress } from "../../ui/primitives";
import { RecordingCard, Shelf } from "../../ui/shelf";
import { bareDate, gameHeading, isGame } from "../sports/listing";
import { gameKey, missingTuners } from "./homeRails";
import { recordingOn } from "../../lib/recordingOn";
import "./home.css";

const t = bind(homeMessages);

type Live = { channel: Channel; airing?: Airing; cat: Category };

function mentions(text: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

export function Home() {
  const { channels, index, now, recordings, ready, settled, record, stopRecord, devices, admin, refresh } = useData();
  const player = usePlayer();
  const [teams, setTeams] = useState<TeamFollow[]>([]);
  useEffect(() => {
    getTeams().then((r) => setTeams(r.teams)).catch(() => setTeams([]));
  }, []);

  const live: Live[] = useMemo(
    () =>
      channels.map((channel) => {
        const airing = airingAt(index, channel.id, now);
        return { channel, airing, cat: categoryOf(airing) };
      }),
    [channels, index, now],
  );

  const hero = useMemo(() => {
    // A game leads; a sports talk show or a sitcom about a team does not.
    const score = (l: Live) => (l.airing && isGame(l.airing) ? 4 : 0) + (l.channel.favorite ? 2 : 0) + (l.airing ? 1 : 0) + (l.channel.hd ? 0.5 : 0);
    return [...live].sort((a, b) => score(b) - score(a))[0];
  }, [live]);
  const heading = hero?.cat === "sports" && hero.airing ? gameHeading(hero.airing) : hero?.airing;
  const heroFrame = useHasFrame(hero?.channel.id ?? 0);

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
        if (Date.parse(a.end) > now && s < until && categoryOf(a) === "sports" && isGame(a)) out.push({ channel, airing: a });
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
        .filter((x): x is { channel: Channel; airing: Airing } => !!x.airing && categoryOf(x.airing) !== "other"),
    )
      .filter((x) => !taken.has(gameKey(x.airing)))
      .slice(0, 14);
  }, [channels, index, now, yours, sports]);
  const missing = missingTuners(devices, now);
  const heroRecording = hero ? recordingOn(recordings, hero.channel.id, hero.airing) : undefined;

  const recordingNow = recordings.filter((r) => r.status === "recording");
  const resume = continueWatching(recordings);
  const recent = recordings.filter((r) => r.status !== "recording" && !r.missing && !resume.includes(r)).slice(0, 12);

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
          {hero.airing?.imageUrl ? (
            <ArtFrame src={`/media/art/airing/${hero.airing.id}?w=960`} width={hero.airing.imageWidth} height={hero.airing.imageHeight} />
          ) : heroFrame ? (
            <ArtFrame src={`/api/v1/channels/${hero.channel.id}/frame?w=1280`} width={1280} height={720} />
          ) : null}
          <div className="hero-glow" aria-hidden="true" />
          {/* The outlined number fills a hero that has no picture; over art it is clutter. */}
          {hero.airing?.imageUrl || heroFrame ? null : (
            <div className="hero-num" aria-hidden="true">
              {hero.channel.displayNumber}
            </div>
          )}
          <div className="hero-body">
            <div className="hero-meta">
              <LiveDot label={t("home.liveNow")} />
              {hero.cat !== "other" ? <span className="hero-cat">{categoryLabel[hero.cat]}</span> : null}
            </div>
            <h1 className="hero-title">{heading?.title ?? hero.channel.displayName}</h1>
            {heading?.subtitle ? <p className="hero-sub">{heading.subtitle}</p> : null}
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
                  <span className="hero-next">{t("home.nextAt", { time: timeLabel(n.start), title: n.title })}</span>
                ) : null;
              })()}
            </div>
          </div>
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

      <Shelf title={t("home.onNow")} action={<button className="text-btn" onClick={() => navigate("/guide")}>{t("home.guide")}</button>}>
        {onNow.length === 0 && !settled ? (
          <div className="skel-row" aria-hidden="true">
            <div className="skel" />
            <div className="skel" />
          </div>
        ) : null}
        {onNow.map((l) => (
          <button key={l.channel.id} type="button" className={`now-card${l.airing?.imageUrl ? " has-art" : ""}`} data-cat={l.cat} onClick={() => player.open(l.channel)}>
            {l.airing?.imageUrl ? (
              <img className="nc-art" alt="" loading="lazy" decoding="async" src={`/media/art/airing/${l.airing.id}?w=640`} />
            ) : null}
            <LiveFrame id={l.channel.id} className="nc-frame" />
            <span className="nc-top">
              <span className="nc-num">{l.channel.displayNumber}</span>
              {l.channel.standard === "atsc3" ? <Atsc3Tag /> : null}
              <span className="nc-name">{channelName(l.channel)}</span>
            </span>
            {l.airing ? (
              <>
                <span className="nc-title">{l.cat === "sports" ? gameHeading(l.airing).title : l.airing.title}</span>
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
          {yours.map(({ channel, airing }) => {
            const liveNow = Date.parse(airing.start) <= now;
            return (
              <button key={airing.id} type="button" className="sport-card" onClick={() => (liveNow ? player.open(channel) : navigate("/sports"))}>
                <span className="sc-when">{liveNow ? <LiveDot /> : `${dayLabel(airing.start, now)} · ${timeLabel(airing.start)}`}</span>
                <span className="sc-title">{gameHeading(airing).title}</span>
                <ChannelBadge channel={channel} size="sm" />
              </button>
            );
          })}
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
          {sports.map(({ channel, airing }) => {
            const game = gameHeading(airing);
            const liveNow = Date.parse(airing.start) <= now;
            return (
              <button key={airing.id} type="button" className="sport-card" onClick={() => (liveNow ? player.open(channel) : navigate("/sports"))}>
                <span className="sc-when">{liveNow ? <LiveDot /> : `${dayLabel(airing.start, now)} · ${timeLabel(airing.start)}`}</span>
                <span className="sc-title">{game.title}</span>
                {game.subtitle && !bareDate(game.subtitle) ? <span className="sc-sub">{game.subtitle}</span> : null}
                <ChannelBadge channel={channel} size="sm" />
              </button>
            );
          })}
        </Shelf>
      ) : null}

      {savedSets().length > 0 ? (
        <Shelf title={t("home.savedSets")}>
          {savedSets().map((set) => {
            const layout = set.layout && isLayout(set.layout) ? set.layout : layoutForCount(set.channels.length);
            return (
              <button key={set.channels.join(",")} type="button" className="now-card" onClick={() => navigate(multiviewPath(set.channels, layout, set.channels[0]))}>
                <span className="nc-title">{set.name}</span>
                <span className="nc-foot dim">{layoutLabel(layout)}</span>
              </button>
            );
          })}
        </Shelf>
      ) : null}

      {resume.length > 0 ? (
        <Shelf title={t("home.continueWatching")}>
          {resume.map((r) => (
            <RecordingCard key={r.id} rec={r} />
          ))}
        </Shelf>
      ) : null}

      {tonight.length > 0 ? (
        <Shelf title={t("home.tonight")}>
          {tonight.map(({ channel, airing }) => (
            <button key={airing.id} type="button" className="now-card tonight" data-cat={categoryOf(airing)} onClick={() => navigate("/guide")}>
              <span className="nc-top">
                <span className="nc-num">{channel.displayNumber}</span>
                <span className="nc-name">{timeLabel(airing.start)}</span>
              </span>
              <span className="nc-title">{airing.title}</span>
              <span className="nc-foot dim">{categoryLabel[categoryOf(airing)]}</span>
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

import { useEffect, useMemo, useRef, useState } from "react";
import { sportsMessages } from "../../i18n/messages/sports.ts";
import { bind } from "../../i18n/runtime.ts";
import { followTeam, getTeams } from "../../api";
import { takeTeams } from "./follow";
import { useData } from "../../app/data";
import { usePlayer } from "../../app/player";
import { navigate } from "../../app/router";
import { focusRing } from "../../app/remote";
import { useLayout } from "../../app/layout";
import { actionName } from "../../lib/actionName";
import { categoryOf, dayLabel, isRecording, minutesLeft, progress, recordingKeys, spanLabel } from "../../lib/guide";
import type { Airing, Channel, TeamFollow } from "../../types";
import { PlayIcon, RecordIcon, SideBySideIcon, StarIcon } from "../../ui/icons";
import { ArtFrame } from "../../ui/ArtFrame";
import { ChannelBadge, Chip, Empty, LiveDot, Progress, RecDot } from "../../ui/primitives";
import { layoutForCount, multiviewPath } from "../multiview/storage";
import { Lineup } from "../multiview/Lineup";
import { gameKey } from "../home/homeRails";
import { ProgramArt } from "../home/ProgramArt";
import { teamScoreShown } from "./board";
import { bareDate, cardLabel, leagueLabel, matchup } from "./matchup";
import { isFiction, isGame, leagueOf, playsIn } from "./kind";
import { scoreLine, useScoreboard, type ScoreGame, type ScoreTeam } from "./scores";
import "../manage.css";
import "./sports.css";

const t = bind(sportsMessages);

type Range = "live" | "today" | "week";

function Matchup({ names, game }: { names: [string, string]; game?: ScoreGame }) {
  const home = game?.teams?.find((team) => team.home);
  const away = game?.teams?.find((team) => team !== home);
  const line = scoreLine(game);
  return (
    <>
      <div className="gc-matchup">
        <TeamMark name={names[0]} team={away} state={game?.state} />
        <span className="at">{t("sports.at")}</span>
        <TeamMark name={names[1]} team={home} state={game?.state} />
      </div>
      {game?.state === "in" && (game.detail || game.clock) ? <p className="gc-score">{game.detail || game.clock}</p> : null}
      {line && game?.state !== "in" ? <p className="gc-score">{line}</p> : null}
    </>
  );
}

function TeamMark({ name, team, state }: { name: string; team?: ScoreTeam; state?: string }) {
  return (
    <span className="team">
      {team?.logo ? <img className="team-logo" alt="" src={team.logo} /> : team?.color ? <span className="team-swatch" style={{ background: team.color }} /> : null}
      <span>{team?.short || name}</span>
      {teamScoreShown(team?.score, state) ? <span className="team-score">{team?.score}</span> : null}
    </span>
  );
}

type Item = { channel: Channel; airing: Airing };
type Card = Item & { also: Channel[] };

export function Sports() {
  const { channels, index, now, planned, recordings, record, recordSeries, passes, admin, settings, channelsReady } = useData();
  const player = usePlayer();
  const [editing, setEditing] = useState(false);
  const [range, setRange] = useState<Range>("today");
  const [filter, setFilter] = useState("all");
  const [teams, setTeams] = useState<TeamFollow[]>([]);
  const teamN = useRef(0);
  const [teamRead, setTeamRead] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, retry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<{ id: number; side: string }>();
  const pageRef = useRef<HTMLDivElement>(null);
  const board = useScoreboard(now);
  useEffect(() => {
    const mine = ++teamN.current;
    getTeams()
      .then((r) => {
        const next = takeTeams(mine, teamN.current, r.teams);
        if (!next) return;
        setTeams(next);
        setTeamRead("ready");
      })
      .catch(() => {
        if (mine === teamN.current) setTeamRead("failed");
      });
  }, [attempt]);

  async function saveTeam(team: TeamFollow, id: number, side: string) {
    if (saving) return;
    const mine = ++teamN.current;
    setSaving(true);
    setFailed(undefined);
    try {
      const result = await followTeam(team);
      const next = takeTeams(mine, teamN.current, result.teams);
      if (next) setTeams(next);
    } catch {
      if (mine === teamN.current) setFailed({ id, side });
    } finally {
      if (mine === teamN.current) setSaving(false);
    }
  }

  const keys = useMemo(() => recordingKeys(planned, recordings), [planned, recordings]);

  const all = useMemo(() => {
    const out: Item[] = [];
    for (const channel of channels) {
      for (const a of index.get(channel.id) ?? []) {
        if (Date.parse(a.end) > now && categoryOf(a) === "sports" && !isFiction(a)) out.push({ channel, airing: a });
      }
    }
    return out.sort((a, b) => a.airing.start.localeCompare(b.airing.start));
  }, [channels, index, now]);

  const gameOf = (a: Airing) => (a.gameId ? board.find((game) => game.id === a.gameId) : undefined);
  const leagueFor = (a: Airing) => leagueOf(a, gameOf(a)?.league);
  const games = all.filter(({ airing }) => isGame(airing));
  // Chips come from every game ahead, so switching Today and Coming up does not move them.
  const leagues = Array.from(new Set(games.map(({ airing }) => leagueFor(airing)).filter(Boolean))).slice(0, 12);
  const followed = teams.filter((team) => games.some(({ airing }) => playsIn(matchup(airing), team)));
  const filters = [...leagues.map((l) => `l:${l}`), ...followed.map((team) => `t:${team.name}`)];
  const shownFilter = filters.includes(filter) ? filter : "all";


  const inRange = ({ airing }: Item) => {
    const s = Date.parse(airing.start);
    if (range === "live") return s <= now;
    if (range === "today") return new Date(s).toDateString() === new Date(now).toDateString() || s <= now;
    return true;
  };
  const matches = ({ airing }: Item) => {
    if (shownFilter === "all") return true;
    if (shownFilter.startsWith("l:")) return leagueFor(airing) === shownFilter.slice(2);
    const team = followed.find((item) => item.name === shownFilter.slice(2));
    return team ? playsIn(matchup(airing), team) : true;
  };
  const items = games.filter((x) => inRange(x) && matches(x));
  // A show on two channels at once (sister stations share a feed) is one row.
  const showKeys = new Set<string>();
  const shows = (shownFilter === "all" ? all.filter((x) => !isGame(x.airing) && inRange(x)) : []).filter(({ airing }) => {
    const key = `${airing.title}|${airing.start}`;
    if (showKeys.has(key)) return false;
    showKeys.add(key);
    return true;
  });

  // One game on two channels (a 3.0 station and its 1.0 twin, or a sister station) is one card.
  const cards: Card[] = [];
  const seen = new Map<string, Card>();
  for (const it of items) {
    const key = gameKey(it.airing);
    const same = seen.get(key);
    if (same) same.also.push(it.channel);
    else {
      const card = { ...it, also: [] };
      seen.set(key, card);
      cards.push(card);
    }
  }
  const days = new Map<string, Card[]>();
  for (const it of cards) {
    const key = Date.parse(it.airing.start) <= now ? t("sports.liveNow") : dayLabel(it.airing.start, now);
    days.set(key, [...(days.get(key) ?? []), it]);
  }

  const favorite = (it: Item) => followed.some((team) => playsIn(matchup(it.airing), team));
  const ranked = cards.slice().sort((a, b) =>
    Number(Date.parse(b.airing.start) <= now) - Number(Date.parse(a.airing.start) <= now) || Number(favorite(b)) - Number(favorite(a)));
  const featured = ranked[0];
  const onAir = featured && Date.parse(featured.airing.start) <= now;
  const score = featured && scoreLine(gameOf(featured.airing));
  const imagePolicy = !channelsReady ? "wait" : !admin || settings.hideScores === "1" ? "safe" : "all";
  const stations = new Set<number>();
  const liveGames = ranked.filter(({ channel, airing }) => {
    if (Date.parse(airing.start) > now || stations.has(channel.id)) return false;
    stations.add(channel.id);
    return true;
  });
  const lineup = liveGames.slice(0, 4).map((g) => g.channel.id);

  const layout = useLayout();
  const firstKey = items[0]?.airing.id ?? -1;
  useEffect(() => {
    // On a TV the remote starts on the page, not on the tab it came from.
    if (layout !== "tv") return;
    const frame = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body && !active.closest(".topbar")) return;
      const root = pageRef.current;
      const target = root?.querySelector<HTMLElement>(".game-card button:not([disabled])") ?? root?.querySelector<HTMLElement>(".chip.on");
      focusRing(target);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [layout, firstKey]);

  const recordAll = (channel: Channel, airing: Airing) => {
    const passed = passes.some((p) => p.kind !== "once" && p.title.toLowerCase() === airing.title.toLowerCase());
    if (passed) return null;
    return (
      <button type="button" className="btn small ghost" aria-label={actionName(t("sports.recordAll"), cardLabel(airing))} onClick={() => void recordSeries(airing.title, channel.id)}>
        {t("sports.recordAll")}
      </button>
    );
  };

  return (
    <div className="sports-page" ref={pageRef}>
      <header className="page-header">
        <h1>{t("sports.title")}</h1>
        <div className="guide-chips sports-range" role="group" aria-label={t("sports.title")}>
          <Chip on={range === "live"} onClick={() => setRange("live")}>{t("sports.liveNow")}</Chip>
          <Chip on={range === "today"} onClick={() => setRange("today")}>{t("sports.today")}</Chip>
          <Chip on={range === "week"} onClick={() => setRange("week")}>{t("sports.comingUp")}</Chip>
        </div>
      </header>
      {teamRead === "failed" ? (
        <p role="alert">
          {t("sports.readFailed")}{" "}
          <button type="button" className="btn small" onClick={() => retry((n) => n + 1)}>{t("sports.retry")}</button>
        </p>
      ) : null}
      {filters.length > 1 || followed.length > 0 ? (
        <div className="guide-chips league-chips" role="group" aria-label={t("sports.filters")}>
          <Chip on={shownFilter === "all"} onClick={() => setFilter("all")}>{t("sports.all")}</Chip>
          {leagues.map((l) => (
            <Chip key={l} on={shownFilter === `l:${l}`} onClick={() => setFilter(`l:${l}`)}>{leagueLabel(l)}</Chip>
          ))}
          {followed.map((team) => (
            <Chip key={team.name} on={shownFilter === `t:${team.name}`} onClick={() => setFilter(`t:${team.name}`)}>
              {team.logo ? <img className="chip-logo" alt="" src={team.logo} /> : null}
              {team.short || team.name}
            </Chip>
          ))}
        </div>
      ) : null}
      {featured ? (
        <section className="game-day" aria-label={t("sports.gameDay")}>
          <div className="day-picture">
            <ProgramArt policy={imagePolicy} airing={featured.airing} station={featured.channel.displayNumber} featured />
          </div>
          <div className="day-body">
            <div className="day-kicker">
              {favorite(featured) ? <StarIcon filled /> : null}
              {t("sports.gameDay")}
              <span>{onAir ? <LiveDot /> : dayLabel(featured.airing.start, now)}</span>
            </div>
            <h2 dir="auto">{cardLabel(featured.airing)}</h2>
            <p>
              {featured.channel.displayNumber} · {featured.channel.displayName}
              {" · "}{onAir && score ? score : spanLabel(featured.airing)}
            </p>
            {onAir ? (
              <div className="day-controls">
                {lineup.length >= 2 ? (
                  <>
                    <button type="button" className="btn primary" onClick={() => navigate(multiviewPath(lineup, layoutForCount(lineup.length), lineup[0]))}>
                      <SideBySideIcon />{t("sports.watchTogether")}
                    </button>
                    <button type="button" className="btn" onClick={() => setEditing(true)}>{t("sports.choose")}</button>
                  </>
                ) : (
                  <button type="button" className="btn primary" onClick={() => player.open(featured.channel)}>
                    <PlayIcon />{t("sports.tuneIn")}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {editing ? (
        <Lineup
          choices={liveGames.map(({ channel, airing }) => ({ channel, title: cardLabel(airing), game: airing.id }))}
          initial={lineup}
          sound={lineup[0]}
          close={() => setEditing(false)}
          play={(ids, audio) => navigate(multiviewPath(ids, layoutForCount(ids.length), audio) + "&fixed=1")}
        />
      ) : null}
      {items.length === 0 && (shows.length > 0 || (range !== "week" && games.some(matches))) ? (
        <div className="sports-none">
          <p>{range === "live" ? t("sports.noLive") : range === "today" ? t("sports.noGamesToday") : t("sports.noGames")}</p>
          {range !== "week" && games.some(matches) ? (
            <button type="button" className="btn small" onClick={() => setRange("week")}>
              {t("sports.seeComingUp")}
            </button>
          ) : null}
        </div>
      ) : items.length === 0 ? (
        <Empty title={range === "live" ? t("sports.noLive") : t("sports.noGames")}>{t("sports.empty")}</Empty>
      ) : null}
      {[...days.entries()].map(([day, list]) => (
        <section key={day} className="sports-day">
          <h2 className="sports-day-title">{day}</h2>
          <div className="sports-grid">
            {list.map(({ channel, airing, also }) => {
              const liveNow = Date.parse(airing.start) <= now;
              const sides = matchup(airing);
              const rec = isRecording(keys, airing, now);
              const league = leagueFor(airing);
              return (
                <article key={airing.id} className={liveNow ? "game-card live" : "game-card"}>
                  {airing.imageUrl && imagePolicy === "all" ? (
                    <div className="gc-art">
                      <ArtFrame src={`/media/art/airing/${airing.id}?w=640`} width={airing.imageWidth} height={airing.imageHeight} />
                    </div>
                  ) : null}
                  <div className="gc-head">
                    <span className="gc-league">{league ? leagueLabel(league) : airing.title}</span>
                    {liveNow ? <LiveDot /> : <span className="gc-time">{spanLabel(airing)}</span>}
                    {rec ? <RecDot scheduled={rec === "scheduled"} /> : null}
                  </div>
                  {sides ? (
                    <Matchup names={sides} game={gameOf(airing)} />
                  ) : (
                    <h3 className="gc-title">{cardLabel(airing)}</h3>
                  )}
                  {liveNow ? (
                    <div className="gc-progress">
                      <Progress value={progress(airing, now)} category="sports" />
                      <span>{minutesLeft(airing, now)}</span>
                    </div>
                  ) : null}
                  <div className="gc-foot">
                    <span className="gc-channels">
                      <ChannelBadge channel={channel} size="sm" />
                      {also.map((other) => (
                        <ChannelBadge key={other.id} channel={other} size="sm" />
                      ))}
                    </span>
                    <span className="gc-actions">
                      {liveNow ? (
                        <button type="button" className="btn primary small" aria-label={actionName(t("sports.watch"), cardLabel(airing))} onClick={() => player.open(channel)}>
                          <PlayIcon /> {t("sports.watch")}
                        </button>
                      ) : null}
                      {liveNow && !rec ? (
                        <button type="button" className="btn small" onClick={() => void record(channel, airing.title)} aria-label={actionName(t("sports.record"), cardLabel(airing))}>
                          <RecordIcon className="tally" /> {t("sports.record")}
                        </button>
                      ) : null}
                      {recordAll(channel, airing)}
                      {teamRead === "ready" && sides?.map((side) => {
                        const mine = teams.find((team) => team.short?.toLowerCase() === side.toLowerCase() || team.name.toLowerCase() === side.toLowerCase());
                        if (mine?.record) return <span key={side} className="dim gc-every">{t("sports.everyGame", { side })}</span>;
                        const change = mine ? { ...mine, record: true } : { name: side, short: side, league: league || undefined };
                        return (
                          <button
                            key={side}
                            type="button"
                            className="btn small ghost"
                            aria-disabled={saving}
                            onClick={() => void saveTeam(change, airing.id, side)}
                          >
                            {mine ? t("sports.recordEveryGame", { side }) : t("sports.follow", { side })}
                          </button>
                        );
                      })}
                    </span>
                  </div>
                  {failed?.id === airing.id ? <p role="alert">{t("sports.saveFailed", { side: failed.side })}</p> : null}
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {shows.length > 0 ? (
        <section className="sports-shows" aria-labelledby="sports-shows-title">
          <h2 id="sports-shows-title" className="sports-shows-title">{t("sports.shows")}</h2>
          <ul className="show-rows">
            {shows.map(({ channel, airing }) => {
              const liveNow = Date.parse(airing.start) <= now;
              const rec = isRecording(keys, airing, now);
              return (
                <li key={airing.id} className="show-row">
                  <span className="sr-when">
                    {liveNow ? (
                      <LiveDot />
                    ) : (
                      <>
                        {range === "week" ? <span className="sr-day">{dayLabel(airing.start, now)}</span> : null}
                        <span className="gc-time">{spanLabel(airing)}</span>
                      </>
                    )}
                  </span>
                  <span className="sr-name">
                    {rec ? <RecDot scheduled={rec === "scheduled"} /> : null}
                    <strong>{airing.title}</strong>
                    {airing.subtitle && !bareDate(airing.subtitle) ? <span className="dim"> · {airing.subtitle}</span> : null}
                  </span>
                  <ChannelBadge channel={channel} size="sm" />
                  <span className="sr-actions">
                    {liveNow ? (
                      <button type="button" className="btn small" aria-label={actionName(t("sports.watch"), airing.title)} onClick={() => player.open(channel)}>
                        {t("sports.watch")}
                      </button>
                    ) : null}
                    {recordAll(channel, airing)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

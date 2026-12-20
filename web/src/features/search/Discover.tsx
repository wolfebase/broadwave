import { useMemo, useState } from "react";
import { useData } from "../../app/data";
import { navigate } from "../../app/router";
import { searchMessages } from "../../i18n/messages/search";
import { bind } from "../../i18n/runtime";
import { categoryLabel, dayLabel, minutesLeft, progress, timeLabel } from "../../lib/guide";
import type { Airing } from "../../types";
import { Progress } from "../../ui/primitives";
import { ProgramArt } from "../home/ProgramArt";
import { homeHeading } from "../home/programIdentity";
import { episodeTag } from "../library/model";
import { bareDate } from "../sports/listing";
import { discover, matchesPick, type PickFilter, type Selection } from "./discovery";
import "./discover.css";

const t = bind(searchMessages);
const filters: PickFilter[] = ["all", "short", "sports", "movies", "series", "news", "kids"];
const name = (filter: PickFilter) => filter === "all" ? t("search.all") : filter === "short" ? t("search.shortShows") : categoryLabel[filter];

type Open = { open: (a: Airing) => void };

export function Discover({ open }: Open) {
  const { channels, now, index, settled } = useData();
  const [choice, setChoice] = useState<PickFilter>("all");
  const { live, soon } = useMemo(() => discover(channels, index, now), [channels, index, now]);
  const available = filters.filter((key) => key === "all" || [...live, ...soon].some((p) => matchesPick(p, key)));
  const filter = available.includes(choice) ? choice : "all";
  if (!live.length && !soon.length) {
    return settled ? <button type="button" className="btn" onClick={() => navigate("/guide")}>{t("search.openGuide")}</button> : null;
  }

  return (
    <div className="discover">
      <div className="discover-filters" role="group" aria-label={t("search.browse")}>
        {available.map((key) => (
          <button className="btn" type="button" key={key} aria-pressed={filter === key} onClick={() => setChoice(key)}>{name(key)}</button>
        ))}
      </div>
      <PickRow key={filter + "-now"} picks={live.filter((p) => matchesPick(p, filter))} live open={open} />
      <PickRow key={filter + "-soon"} picks={soon.filter((p) => matchesPick(p, filter))} live={false} open={open} />
    </div>
  );
}

function PickRow({ picks, live, open }: Open & { picks: Selection[]; live: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const { now, channelsReady, settings, admin } = useData();
  const policy = !channelsReady ? "wait" : !admin || settings.hideScores === "1" ? "safe" : "all";
  if (!picks.length) return null;
  const title = live ? t("search.now") : t("search.soon");
  return (
    <section className="discover-section" aria-label={title}>
      <div className="discover-heading">
        <h2>{title}</h2>
        {picks.length > 4 ? (
          <button type="button" className="text-btn" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? t("search.less") : t("search.allCount", { count: picks.length })}
          </button>
        ) : null}
      </div>
      <div className="discover-grid">
        {(expanded ? picks : picks.slice(0, 4)).map(({ channel, airing, category }) => {
          const heading = homeHeading(airing);
          const subtitle = !bareDate(heading.subtitle) && heading.title !== heading.subtitle ? heading.subtitle : "";
          const tag = episodeTag(airing);
          const station = [channel.displayNumber, channel.displayName].filter(Boolean).join(" ");
          const when = live ? minutesLeft(airing, now) : timeLabel(airing.start);
          return (
            <button className="discover-card" type="button" key={airing.id} onClick={() => open(airing)}>
              <span className="discover-poster">
                <ProgramArt airing={airing} station={station} policy={policy} />
                <span className="discover-time">
                  {live ? <span className="discover-dot" /> : <span className="sr-only">{dayLabel(airing.start, now)} </span>}
                  {when}
                </span>
                {live && <Progress value={progress(airing, now)} category={category} />}
              </span>
              <span className="discover-station" dir="auto">{station}</span>
              <strong dir="auto">{heading.title}</strong>
              {(tag || subtitle) && <span className="discover-sub" dir="auto">{[tag, tag === subtitle ? "" : subtitle].filter(Boolean).join(" · ")}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

import type { SearchAiring } from "../../types";
import { gameKey } from "../home/homeRails.ts";
import { homeCategory, homeHeading } from "../home/programIdentity.ts";
import { episodeTag } from "../library/model.ts";
import { bareDate, isGame } from "../sports/listing.ts";

/** Search results, one row per show or distinct sporting event. */
export type ShowGroup<A> = {
  key: string;
  /** The station's title for the lead airing, used for recording rules. */
  title: string;
  airings: A[];
  /** The airing on the air now, if any. */
  onNow?: A;
  /** The first airing still to start. */
  next?: A;
  art?: A;
  channels: number;
};

type Listing = Omit<SearchAiring, "id">;

function groupKey(a: Listing) {
  // A sports talk show still gets one row for the series.
  if (homeCategory(a) === "sports" && isGame(a)) return gameKey(a);
  return `show:${a.title.trim().toLowerCase()}`;
}

/** The visible name may be the teams. Never pass it to the recording API. */
export function searchLabel(airing: Pick<SearchAiring, "title" | "subtitle" | "gameId" | "category" | "episodeLabel" | "season" | "episode">) {
  const heading = homeHeading(airing);
  const title = heading.title.trim();
  const subtitle = heading.subtitle?.trim();
  const tag = episodeTag(airing);
  const sub = subtitle && subtitle !== title && subtitle !== tag && !bareDate(subtitle) ? subtitle : "";
  const detail = [tag, sub].filter(Boolean).join(" · ");
  return { title, detail, subject: detail ? `${title}, ${detail}` : title };
}

/** Shows on now come first, then the soonest. */
export function groupByShow<A extends Listing>(airings: A[], now: number, playable: (channelId: number) => boolean = () => true): ShowGroup<A>[] {
  const groups = new Map<string, ShowGroup<A>>();
  const sorted = [...airings].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  for (const a of sorted) {
    if (Date.parse(a.end) <= now) continue;
    const key = groupKey(a);
    let g = groups.get(key);
    if (!g) {
      g = { key, title: a.title.trim(), airings: [], channels: 0 };
      groups.set(key, g);
    }
    g.airings.push(a);
    const on = Date.parse(a.start) <= now;
    if (on && !g.onNow && playable(a.channelId)) g.onNow = a;
    if (!on && !g.next) g.next = a;
  }
  for (const g of groups.values()) {
    const lead = g.onNow ?? g.next ?? g.airings[0];
    g.title = lead.title.trim();
    g.art = lead.imageUrl ? lead : g.airings.find((a) => a.imageUrl);
    g.channels = new Set(g.airings.map((a) => a.channelId)).size;
  }
  const first = (g: ShowGroup<A>) => Date.parse((g.onNow ?? g.next ?? g.airings[0]).start);
  return [...groups.values()].sort((a, b) => Number(Boolean(b.onNow)) - Number(Boolean(a.onNow)) || first(a) - first(b));
}

/** Simulcasts with different guide titles do not share a title-based series rule. */
export function seriesChannelId<A extends Listing>(g: ShowGroup<A>, leadChannelId: number): number {
  const title = g.title.toLowerCase();
  return g.airings.some((a) => a.channelId !== leadChannelId && a.title.trim().toLowerCase() === title) ? 0 : leadChannelId;
}

import type { Airing, Channel } from "../../types";
import { homeCategory } from "../home/programIdentity.ts";
import { type Category, type AiringIndex } from "../../lib/guide.ts";

export type PickFilter = "all" | "short" | Category;
export type Selection = { channel: Channel; airing: Airing; category: Category; short: boolean };
const minute = 60_000;

// Don't collapse two episodes or two local newsrooms just because they
// share a title. Only fold alternate broadcasts with reliable identifiers.
function identity(a: Airing, now: number) {
  const start = Date.parse(a.start);
  if (a.gameId?.trim()) return JSON.stringify(["game", a.gameId, a.live ? (start <= now ? "live" : "upcoming") : start]);
  if (a.programId?.trim()) return JSON.stringify(["program", a.programId, a.subtitle, start]);
  return JSON.stringify([a.channelId, start]);
}

export function discover(channels: Channel[], index: AiringIndex, now: number) {
  const live: Selection[] = [];
  const soon: Selection[] = [];
  const seen = new Set<string>();
  const lineup = [...channels].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || Number(!!b.hd) - Number(!!a.hd));
  for (const channel of lineup) {
    for (const airing of index.get(channel.id) ?? []) {
      const start = Date.parse(airing.start);
      const end = Date.parse(airing.end);
      if (start > now + 60 * minute) break;
      if (!airing.title.trim() || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= now) continue;
      const category = homeCategory(airing);
      const key = identity(airing, now);
      if (seen.has(key)) continue;
      seen.add(key);
      const row = start <= now ? live : soon;
      row.push({ channel, airing, category, short: end - start <= 30 * minute });
    }
  }
  soon.sort((a, b) => Date.parse(a.airing.start) - Date.parse(b.airing.start));
  return { live, soon };
}

export function matchesPick(pick: Selection, filter: PickFilter) {
  return filter === "all" || (filter === "short" ? pick.short : pick.category === filter);
}

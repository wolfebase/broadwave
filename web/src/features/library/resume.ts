// Home loads with the first paint, so what it needs stays out of the library model.
import type { Recording } from "../../types";

/** Marked watched or unwatched wins; otherwise a playhead in the last 15 s or 10 % counts. */
export function watched(rec: Recording) {
  if (rec.watched === 1) return true;
  if (rec.watched === 2) return false;
  const position = rec.position ?? 0;
  const duration = rec.durationSec ?? 0;
  if (duration < 10 || position < 1) return false;
  return position >= duration - 15 || position / duration >= 0.9;
}

/** Started and not finished, most recently played first. */
export function continueWatching(recordings: Recording[], limit = 10) {
  return recordings
    .filter((rec) => rec.status !== "recording" && !rec.missing && (rec.position ?? 0) > 30 && !watched(rec))
    .sort((a, b) => Date.parse(b.progressAt ?? b.startedAt) - Date.parse(a.progressAt ?? a.startedAt))
    .slice(0, limit);
}

type Episode = Recording & { season: number; episode: number };
type Offer = { next: Recording; gap?: never } | { next?: never; gap: { title: string; season: number; episode: number } };

function numbered(item: Recording): item is Episode {
  return !!item.title.trim() && !!item.season && item.season > 0 && !!item.episode && item.episode > 0 &&
    !item.gameId && !/sports?|movie/i.test(item.category ?? "");
}

function usable(item: Recording) {
  return !item.partial && !item.missing && !item.health?.damaged && (item.status === "complete" || item.status === "imported");
}

// Suggest only from a playhead, never from a household's bulk “mark watched” action.
// A missing middle episode offers Search instead of skipping past it.
export function upNext(recordings: Recording[], limit = 10): Offer[] {
  if (limit <= 0) return [];
  const groups = new Map<string, Episode[]>();
  for (const item of recordings) {
    if (!numbered(item)) continue;
    const key = item.title.toLowerCase().trim();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const offers: { at: number; offer: Offer }[] = [];
  for (const group of groups.values()) {
    if (group.length < 2 || group.some((r) => usable(r) && (r.position ?? 0) > 30 && !watched(r))) continue;
    const history = group.filter((r) => r.progressAt && Number.isFinite(Date.parse(r.progressAt)) && (r.position ?? 0) > 0);
    const last = history.sort((a, b) => Date.parse(b.progressAt!) - Date.parse(a.progressAt!))[0];
    if (!last || last.watched || !usable(last) || !watched(last)) continue;
    const later = group.filter((r) => r.season > last.season || (r.season === last.season && r.episode > last.episode));
    const next = later.sort((a, b) => a.season - b.season || a.episode - b.episode)[0];
    if (!next || next.watched || watched(next)) continue;
    if (later.some((r) => r !== next && r.season === next.season && r.episode === next.episode)) continue;
    const same = last.season === next.season;
    if (!same && next.season !== last.season + 1) continue;
    const wanted = same ? last.episode + 1 : 1;
    const at = Date.parse(last.progressAt!);
    if (next.episode !== wanted || next.missing) {
      offers.push({ at, offer: { gap: { title: last.title, season: next.season, episode: wanted } } });
    } else if (usable(next)) {
      offers.push({ at, offer: { next } });
    }
  }
  return offers.sort((a, b) => b.at - a.at).slice(0, limit).map(({ offer }) => offer);
}

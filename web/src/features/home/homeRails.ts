import { formatDateTime } from "../../i18n/runtime.ts";
import type { Airing, Device } from "../../types";
import { bareDate } from "../sports/listing.ts";
import { homeCategory } from "./programIdentity.ts";

/**
 * Stations may start coverage of one live game at different times.
 * Keep replays distinct. Without an ID, two matchups can share a title and start.
 */
export function gameKey(airing: Pick<Airing, "title" | "start" | "gameId" | "live"> & { category?: string; subtitle?: string }): string {
  const event = airing.gameId?.trim();
  if (event) return airing.live ? `live:${event}` : `game:${event}|${Date.parse(airing.start)}`;
  const title = airing.title.trim().toLowerCase();
  const game = homeCategory(airing) === "sports" || /\s(at|vs\.?|@)\s/i.test(`${airing.title} ${airing.subtitle ?? ""}`);
  const sub = bareDate(airing.subtitle) ? "" : airing.subtitle?.trim().toLowerCase() || "";
  return game ? JSON.stringify([title, sub, Date.parse(airing.start)]) : `show:${title}`;
}

const day = 24 * 3600_000;

/**
 * Tuners that have not answered for more than a day. A tuner the owner retired
 * on purpose is not missing.
 */
export function missingTuners(devices: Pick<Device, "deviceId" | "friendlyName" | "lastSeen" | "offline" | "retired">[], now: number): { id: string; name: string; since: string }[] {
  const out: { id: string; name: string; since: string }[] = [];
  for (const d of devices) {
    if (d.retired || !d.offline || !d.lastSeen) continue;
    const seen = Date.parse(d.lastSeen);
    if (!Number.isFinite(seen) || now - seen <= day) continue;
    out.push({ id: d.deviceId, name: d.friendlyName || d.deviceId, since: formatDateTime(new Date(seen), { weekday: "short", month: "short", day: "numeric" }) });
  }
  return out;
}

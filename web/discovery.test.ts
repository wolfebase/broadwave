import assert from "node:assert/strict";
import { test } from "node:test";
import { discover, matchesPick } from "./src/features/search/discovery.ts";
import { airingRules } from "./src/lib/airingRules.ts";
import { indexAirings } from "./src/lib/guide.ts";
import type { Airing, Channel, PlannedAiring } from "./src/types";

const now = Date.parse("2030-05-21T23:55:00Z");
const at = (minutes: number) => new Date(now + minutes * 60000).toISOString();
const stations = [1, 2, 3].map((id) => ({ id, hd: id === 2, favorite: id === 3 } as Channel));
const show = (id: number, channelId: number, from: number, to: number): Airing =>
  ({ id, channelId, title: "News", start: at(from), end: at(to) });

test("next hour spans midnight, omits ended programs and uses full running time", () => {
  const index = indexAirings([show(1, 1, -80, 0), show(2, 1, 0, 30), show(3, 1, 30, 60),
    show(4, 2, -110, 10), show(5, 2, 10, 60), show(6, 2, 60, 90), show(7, 3, 61, 90),
    show(8, 3, 5, 4), show(9, 99, 15, 40)]);
  const { live, soon } = discover(stations, index, now);
  assert.deepEqual(live.map((p) => p.airing.id), [4, 2]);
  assert.deepEqual(soon.map((p) => p.airing.id), [5, 3, 6]);
  assert.deepEqual(live.filter((p) => matchesPick(p, "short")).map((p) => p.airing.id), [2]);
});

test("prefer favorites for simulcasts while keeping replays and episodes distinct", () => {
  const game = { title: "Soccer", live: true, gameId: "cup" };
  const index = indexAirings([
    { ...show(1, 1, -20, 20), ...game }, { ...show(2, 2, -10, 20), ...game },
    { ...show(3, 3, -15, 20), ...game }, { ...show(4, 1, 25, 55), ...game, live: false },
    { ...show(5, 2, 25, 55), programId: "n", subtitle: "East" },
    { ...show(6, 3, 25, 55), programId: "n", subtitle: "West" },
  ]);
  const { live, soon } = discover(stations, index, now);
  assert.deepEqual(live.map((p) => p.airing.id), [3]);
  assert.deepEqual(soon.map((p) => p.airing.id).sort(), [4, 5, 6]);
});

test("the rule's channel, match type, and the actual schedule are separate", () => {
  const a = show(1, 1, 5, 15);
  const pass = { id: 1, title: " NEWS ", kind: "series" };
  const others = [{ ...pass, channelId: 2 }, { ...pass, kind: "manual" }, { ...pass, kind: "team" },
    { ...pass, matchKind: "category" }, { ...pass, matchKind: "contains" }];
  assert.equal(airingRules(a, others, []).series, undefined);
  const slot = { airing: a } as PlannedAiring;
  assert.equal(airingRules(a, [pass], [{ ...slot, skipped: true }]).scheduled, false);
  assert.equal(airingRules(a, [pass], [{ ...slot, conflict: true }]).scheduled, false);
  assert.equal(airingRules(a, [pass], [{ ...slot, waiting: true }]).scheduled, false);
  assert.equal(airingRules(a, [pass], [slot]).scheduled, true);
  assert.equal(airingRules(a, [pass], []).series?.id, pass.id);
  assert.equal(airingRules(a, [{ ...pass, title: "Before retitling", kind: "once", channelId: 1, airingStart: a.start }], []).once?.id, pass.id);
});

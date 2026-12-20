import assert from "node:assert/strict";
import { test } from "node:test";
import { groupByShow, searchLabel, seriesChannelId } from "./src/features/search/groups.ts";

const at = (h: number) => new Date(Date.UTC(2026, 9, 16, h)).toISOString();
const now = Date.parse(at(12)) + 10 * 60_000;

test("one row per show, on now first, then the soonest", () => {
  const groups = groupByShow(
    [
      { id: 1, title: "NBC News Daily", start: at(13), end: at(14), channelId: 4 },
      { id: 2, title: "NBC News Daily ", start: at(12), end: at(13), channelId: 5, imageUrl: "x" },
      { id: 3, title: "Evening News", start: at(17), end: at(18), channelId: 4 },
      { id: 4, title: "Morning News", start: at(8), end: at(9), channelId: 4 },
      { id: 5, title: "Late News", start: at(12), end: at(13), channelId: 9 },
    ],
    now,
    (id) => id !== 9,
  );
  assert.deepEqual(groups.map((g) => g.title), ["NBC News Daily", "Late News", "Evening News"]);
  const nbc = groups[0];
  assert.equal(nbc.onNow?.id, 2);
  assert.equal(nbc.next?.id, 1);
  assert.equal(nbc.channels, 2);
  assert.equal(nbc.art?.id, 2);
  // A show on a channel this screen cannot play is not "on now" to watch.
  assert.equal(groups[1].onNow, undefined);
});

test("a show on several stations records on any channel", () => {
  const groups = groupByShow(
    [
      { id: 1, title: "Jeopardy!", start: at(13), end: at(14), channelId: 4 },
      { id: 2, title: "Jeopardy!", start: at(15), end: at(16), channelId: 7 },
      { id: 3, title: "Local Talk", start: at(13), end: at(14), channelId: 4 },
    ],
    now,
  );
  const show = (title: string) => groups.find((g) => g.title === title)!;
  assert.equal(seriesChannelId(show("Jeopardy!"), 4), 0);
  assert.equal(seriesChannelId(show("Local Talk"), 4), 4);
});

const cup = { title: "Copa", subtitle: "Port Azul contra Luna", category: "Deportes", gameId: "1", channelId: 1, start: at(12), end: at(14), live: true };

test("different matches get separate rows while a simulcast keeps its own channel and the replay stays distinct", () => {
  const groups = groupByShow([
    cup,
    { ...cup, channelId: 2, gameId: "2", subtitle: "Valle Norte contra Sol" },
    { ...cup, channelId: 3, start: "2026-10-16T12:05:00Z" },
    { ...cup, live: false, start: at(18), end: at(20) },
  ], now);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups[0].airings.map((a) => a.channelId), [1, 3]);
  assert.equal(groups[0].title, "Copa");
  assert.equal(seriesChannelId(groups[0], 1), 0);
  assert.equal(searchLabel(groups[0].onNow!).title, "Port Azul contra Luna");
  assert.equal(searchLabel(groups[1].onNow!).subject, "Valle Norte contra Sol, Copa");
  assert.equal(groups[2].next!.start, at(18));
});

test("a simulcast uses the playable lead's guide title and art for actions", () => {
  const [result] = groupByShow([
    { ...cup, title: "Another feed", imageUrl: "other" },
    { ...cup, channelId: 2, imageUrl: "lead" },
  ], now, (id) => id !== 1);
  assert.equal(result.onNow?.channelId, 2);
  assert.equal(result.title, "Copa");
  assert.equal(result.art?.imageUrl, "lead");
  assert.equal(seriesChannelId(result, 2), 2);
});

test("two matchups at the same time stay distinct without provider IDs", () => {
  const game = { ...cup, gameId: undefined, category: "Sport, Cricket", subtitle: "Kōwhai vs. Saffron" };
  const groups = groupByShow([game, { ...game, channelId: 2, subtitle: "Blue vs. Red" }, { ...game, channelId: 3 }], now);
  assert.deepEqual(groups.map((g) => g.channels), [2, 1]);
  assert.equal(searchLabel(groups[1].onNow!).title, "Blue vs. Red");
});

test("episode names remain distinct inside one show and in recordings", () => {
  const first = { title: "Signal House", season: 2, episode: 3, subtitle: "The Sea", channelId: 3, start: at(12), end: at(13) };
  const second = { ...first, episode: 4, subtitle: "A Door in the Air", start: at(14), end: at(15) };
  const groups = groupByShow([second, first], now);
  assert.equal(groups.length, 1);
  assert.equal(searchLabel(groups[0].onNow!).detail, "S2 E3 · The Sea");
  assert.equal(searchLabel(groups[0].next!).subject, "Signal House, S2 E4 · A Door in the Air");
  assert.equal(searchLabel({ title: "月", episodeLabel: "第一話", subtitle: "第一話" }).detail, "第一話");
  assert.equal(searchLabel({ title: "Journal", subtitle: "2026-10-16" }).subject, "Journal");
});

test("a studio program about a matchup remains a show", () => {
  const show = { ...cup, gameId: undefined, category: "Sports Talk", subtitle: "Blue at Red" };
  const groups = groupByShow([show, { ...show, subtitle: "Green at Gold", start: at(17), end: at(18) }], now);
  assert.equal(groups.length, 1);
  assert.equal(searchLabel(groups[0].onNow!).title, "Copa");
});

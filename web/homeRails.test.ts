import assert from "node:assert/strict";
import { test } from "node:test";
import { footballArt } from "./src/features/home/football.ts";
import { gameKey, missingTuners } from "./src/features/home/homeRails.ts";
import { homeCategory, homeHeading, programArt } from "./src/features/home/programIdentity.ts";

test("a game on two stations is one game", () => {
  assert.equal(gameKey({ title: "NFL: Bears at Bills ", start: "2026-10-16T17:00:00Z" }), gameKey({ title: "nfl: bears at bills", start: "2026-10-16T17:00:00.000Z" }));
  assert.notEqual(gameKey({ title: "College Football", category: "Sport, Football", start: "2026-10-16T17:00:00Z" }), gameKey({ title: "College Football", category: "Sport, Football", start: "2026-10-16T20:00:00Z" }));
  // A series is one card however many episodes air.
  assert.equal(gameKey({ title: "The Game", category: "Series, Comedy drama, Football", start: "2026-10-16T16:00:00Z" }), gameKey({ title: "The Game", category: "Series, Comedy drama, Football", start: "2026-10-16T16:30:00Z" }));
});

test("a tuner gone more than a day is missing; a retired one never is", () => {
  const now = Date.parse("2026-10-16T12:00:00Z");
  const list = missingTuners(
    [
      { deviceId: "A", friendlyName: "Attic DUO", lastSeen: "2026-10-14T12:00:00Z", offline: true },
      { deviceId: "B", friendlyName: "Den", lastSeen: "2026-10-16T08:00:00Z", offline: true },
      { deviceId: "C", friendlyName: "Old", lastSeen: "2026-10-01T12:00:00Z", offline: true, retired: true },
      { deviceId: "D", friendlyName: "Live", lastSeen: "2026-10-01T12:00:00Z", offline: false },
    ],
    now,
  );
  assert.deepEqual(list.map((d) => d.id), ["A"]);
  assert.equal(list[0].name, "Attic DUO");
});

test("two games with the same guide title and kickoff stay distinct across simulcasts", () => {
  const first = { title: "NFL Football", start: "2026-12-20T18:00:00Z", gameId: "1" };
  assert.notEqual(gameKey(first), gameKey({ ...first, gameId: "2" }));
  assert.equal(gameKey({ ...first, live: true }), gameKey({ ...first, live: true, start: "2026-12-20T18:15:00Z" }));
  assert.notEqual(gameKey({ ...first, live: true }), gameKey(first));
  assert.equal(gameKey(first), gameKey({ ...first, title: "Football", start: "2026-12-20T18:00:00.000Z" }));
  assert.notEqual(gameKey(first), gameKey({ ...first, start: "2026-12-21T18:00:00Z" }));
});

const event = { title: "NFL Football", gameId: "123", subtitle: "Seattle Seahawks at Philadelphia Eagles" };

test("the art follows the home team, including multiword names", () => {
  assert.equal(footballArt(event)?.home.code, "PHI");
  const game = footballArt({ ...event, subtitle: "New York Giants at New York Jets" });
  assert.equal(game?.home.code, "NYJ");
  assert.equal(game?.away.code, "NYG");
});

test("leave ambiguous guide entries alone", () => {
  assert.equal(footballArt(), null);
  for (const change of [
    { title: "College Football" }, { gameId: "" }, { subtitle: undefined }, { subtitle: "Seattle at Philadelphia" },
    { subtitle: "Seattle Seahawks vs. Philadelphia Eagles" }, { subtitle: "Seattle Seahawks at Philadelphia Eagles replay" },
    { subtitle: "Seattle Seahawks at Seattle Seahawks" }, { subtitle: "Seattle Seahawks at New York Giants at Buffalo Bills" },
  ]) assert.equal(footballArt({ ...event, ...change }), null);
});

test("art keeps the series identity and varies by episode without needing a picture", () => {
  const series = { title: "月", season: 4, episode: 3 };
  const art = programArt(series, "1");
  assert.deepEqual(art, programArt(series, "2"));
  const next = programArt({ ...series, episode: 4 }, "1");
  assert.equal(next.hue, art.hue);
  assert.notEqual(next.turn, art.turn);
  assert.equal(programArt(undefined, "9.7").mark, "9.7");
  assert.equal(programArt({ title: "  " }, "2").motif, "signal");
  assert.equal(programArt({ title: "نشرة المساء", category: "أخبار" }, "1").motif, "world");
  assert.equal(homeCategory({ title: "El norte", category: "Película" }), "movies");
});

test("only a sports event gets paired names, in the station's own language", () => {
  const cup = { title: "Copa", category: "Deportes", subtitle: "Port Azul contra Valle Norte" };
  for (const separator of ["contra", "gegen", "ضد", "対", "vs.", "@"]) {
    const game = { ...cup, gameId: "cup1", subtitle: cup.subtitle.replace("contra", separator) };
    assert.deepEqual(programArt(game, "1").duel, ["PA", "VN"]);
    assert.equal(homeHeading(game).title, game.subtitle);
  }
  for (const other of [
    cup,
    { ...cup, gameId: "1", subtitle: "A contra B contra C" },
    { ...cup, category: "Sports talk", subtitle: "Blue at Red" },
    { title: "Painting at Midnight", category: "Series, Documentary", subtitle: "The makers vs. the machine" },
  ]) {
    assert.equal(programArt(other, "1").duel, null);
    assert.equal(homeHeading(other).title, other.title);
  }
});

test("simultaneous games without provider IDs keep their matchup names in the shelf key", () => {
  const game = { title: "Cricket", category: "Sport, Cricket", subtitle: "Kōwhai vs. Saffron", start: "2026-10-16T17:00:00Z" };
  assert.equal(gameKey(game), gameKey({ ...game, subtitle: " KŌWHAI VS. SAFFRON ", start: "2026-10-16T17:00:00.000Z" }));
  assert.notEqual(gameKey(game), gameKey({ ...game, subtitle: "Blue vs. Red" }));
  assert.notEqual(gameKey(game), gameKey({ ...game, start: "2026-10-17T17:00:00Z" }));
  assert.equal(gameKey({ ...game, subtitle: undefined }), gameKey({ ...game, subtitle: "2026-10-16" }));
});

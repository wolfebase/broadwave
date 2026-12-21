import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { setLocaleMode } from "./src/i18n/runtime.ts";

type Sent = { type: string; data?: Record<string, unknown> };

class FakeSocket {
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Sent[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  send(msg: string) {
    this.sent.push(JSON.parse(msg) as Sent);
  }
  close() {
    this.readyState = FakeSocket.CLOSED;
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
  hear(type: string, data?: unknown) {
    this.onmessage?.({ data: JSON.stringify({ type, data }) });
  }
  lose() {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.();
  }
}

const listeners = new Map<string, () => void>();
mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
Object.assign(globalThis, {
  WebSocket: FakeSocket,
  location: { protocol: "http:", host: "tv.local:8477" },
  document: { visibilityState: "visible", addEventListener: (t: string, fn: () => void) => listeners.set(t, fn) },
  window: Object.assign(globalThis, { addEventListener: (t: string, fn: () => void) => listeners.set(t, fn) }),
});
const { EventSocket, browserName, reconnectWait, screenId } = await import("./src/lib/events.ts");
const { cleanScreenName } = await import("./src/features/settings/screenName.ts");

function latest() {
  return FakeSocket.all[FakeSocket.all.length - 1];
}

test("the socket carries a stored device token", () => {
  FakeSocket.all = [];
  const saved = new Map<string, string>([["bw.deviceToken", "bw_a b"]]);
  const prior = "localStorage" in globalThis ? globalThis.localStorage : undefined;
  globalThis.localStorage = {
    getItem: (key: string) => (saved.has(key) ? (saved.get(key) ?? null) : null),
    setItem: (key: string, value: string) => {
      saved.set(key, value);
    },
    removeItem: (key: string) => {
      saved.delete(key);
    },
    clear: () => saved.clear(),
    key: () => null,
    length: 0,
  };
  try {
    new EventSocket();
    assert.equal(latest().url, "ws://tv.local:8477/api/v1/ws?access_token=bw_a%20b");
  } finally {
    saved.clear();
    if (prior) globalThis.localStorage = prior;
  }
});

test("reconnect waits back off with jitter and never past 5 s", () => {
  assert.equal(reconnectWait(0, () => 0), 250);
  assert.equal(reconnectWait(0, () => 1), 500);
  assert.equal(reconnectWait(3, () => 0.5), 3000);
  for (let retry = 0; retry < 30; retry++) {
    assert.ok(reconnectWait(retry, () => 0.999) <= 5000);
    assert.ok(reconnectWait(retry, () => 0) >= 250);
  }
});

test("a restarted server is named once, and the room is joined again", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  const seen: string[] = [];
  bus.on("restarted", () => seen.push("restarted"));
  bus.on("reconnected", () => seen.push("reconnected"));
  latest().open();
  latest().hear("hello", { boot: "a", serverTime: 1 });
  bus.join("channel:4", 4);
  assert.equal(latest().sent.find((m) => m.type === "sync.join")?.data?.latency, "lowest");
  assert.deepEqual(seen, []);

  // The network drops and comes back to the same process.
  latest().lose();
  mock.timers.tick(5000);
  latest().open();
  latest().hear("hello", { boot: "a", serverTime: 2 });
  assert.deepEqual(seen, ["reconnected"]);
  assert.equal(latest().sent.find((m) => m.type === "sync.join" && m.data?.room === "channel:4")?.data?.latency, "lowest");

  // The server restarts.
  latest().lose();
  mock.timers.tick(5000);
  latest().open();
  latest().hear("hello", { boot: "b", serverTime: 3 });
  assert.deepEqual(seen, ["reconnected", "reconnected", "restarted"]);
});

test("a command from before the drop is not replayed later", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  latest().open();
  bus.join("group:ch4", 4);
  latest().lose();
  bus.command("group:ch4", "pause");
  mock.timers.tick(5000);
  latest().open();
  const sent = latest().sent.map((m) => m.type);
  assert.ok(sent.includes("sync.join"));
  assert.ok(!sent.includes("sync.command"));
  // Joins are not queued twice: the room list sends them on open.
  assert.equal(sent.filter((t) => t === "sync.join").length, 1);
});

test("a command from a moment ago is sent once the socket opens", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  latest().open();
  bus.join("group:ch4", 4);
  latest().lose();
  mock.timers.tick(400);
  bus.command("group:ch4", "pause");
  mock.timers.tick(600);
  latest().open();
  assert.ok(latest().sent.some((m) => m.type === "sync.command" && m.data?.action === "pause"));
});

test("waking with a socket that went quiet opens a new one", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  const quiet = latest();
  quiet.open();
  bus.wake();
  mock.timers.tick(1);
  assert.ok(quiet.sent.filter((m) => m.type === "clock").length >= 1);
  // Nothing answers the clock burst.
  mock.timers.tick(4100);
  assert.notEqual(latest(), quiet);
  latest().open();
  assert.equal(bus.connected, true);
});

test("waking a closed socket replaces the new one if it never opens", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  const first = latest();
  first.open();
  first.lose();
  bus.wake();
  const next = latest();
  assert.notEqual(next, first);
  assert.equal(next.readyState, 0);
  mock.timers.tick(3999);
  assert.equal(latest(), next);
  mock.timers.tick(2);
  assert.notEqual(latest(), next);
  assert.equal(next.onopen, null);
  assert.equal(bus.connected, false);
});

test("waking while the socket is still connecting replaces it when it never opens", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  const stuck = latest();
  assert.equal(stuck.readyState, 0);
  bus.wake();
  mock.timers.tick(3999);
  assert.equal(latest(), stuck);
  mock.timers.tick(2);
  assert.notEqual(latest(), stuck);
  assert.equal(stuck.onclose, null);
  assert.equal(bus.connected, false);
});

test("a socket that opens and answers during a wake is kept", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  const pending = latest();
  bus.wake();
  mock.timers.tick(500);
  pending.open();
  pending.hear("hello", { boot: "a" });
  mock.timers.tick(4000);
  assert.equal(latest(), pending);
  assert.equal(bus.connected, true);
});

test("waking with a live socket keeps it and measures the clock again", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  const live = latest();
  live.open();
  bus.wake();
  mock.timers.tick(1500);
  live.hear("clock", { t0: Date.now() - 10, t1: Date.now() + 500 });
  mock.timers.tick(3000);
  assert.equal(latest(), live);
  assert.ok(Math.abs(bus.offset - 505) < 1);
});

test("a clock reply whose round trip is negative is ignored", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  latest().open();
  latest().hear("clock", { t0: Date.now() + 60_000, t1: Date.now() });
  assert.equal(bus.offset, 0);
});

test("a clock sample with no round trip still lets the next one through", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  latest().open();
  const t0 = Date.now();
  latest().hear("clock", { t0, t1: t0 + 1000 });
  assert.ok(Math.abs(bus.offset - 1000) < 1);
  // One millisecond later. A stored round trip of 0 never grows, so this would be ignored.
  mock.timers.tick(1);
  const now = Date.now();
  latest().hear("clock", { t0: now - 1, t1: now + 49 });
  assert.ok(Math.abs(bus.offset - 49.5) < 1);
});

test("a room left and joined again forgets its old state", () => {
  FakeSocket.all = [];
  const bus = new EventSocket();
  latest().open();
  bus.join("channel:4", 4);
  latest().hear("sync.state", { room: "channel:4", anchorMedia: 1 });
  assert.deepEqual(bus.roomState("channel:4"), { room: "channel:4", anchorMedia: 1 });
  // A second player in the tab keeps it.
  bus.join("channel:4", 4);
  bus.leave("channel:4");
  assert.ok(bus.roomState("channel:4"));
  bus.leave("channel:4");
  assert.equal(bus.roomState("channel:4"), undefined);

  // A restarted server's rooms start over too.
  latest().hear("hello", { boot: "a" });
  bus.join("channel:5", 5);
  latest().hear("sync.state", { room: "channel:5", anchorMedia: 2 });
  latest().hear("hello", { boot: "b" });
  assert.equal(bus.roomState("channel:5"), undefined);
});

test("every announcement carries the same screen id", () => {
  FakeSocket.all = [];
  new EventSocket();
  latest().open();
  const first = latest().sent.find((m) => m.type === "here");
  assert.match(String(first?.data?.id), /^[A-Za-z0-9-]{1,64}$/);
  assert.equal(first?.data?.kind, "web");
  latest().lose();
  mock.timers.tick(5000);
  latest().open();
  const again = latest().sent.find((m) => m.type === "here");
  assert.equal(again?.data?.id, first?.data?.id);
  assert.equal(screenId(), first?.data?.id);
});

test("a screen name is trimmed, capped at 40, and blank falls back", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  assert.equal(cleanScreenName("  Living Room  "), "Living Room");
  assert.equal(cleanScreenName(`${"n".repeat(50)}`), "n".repeat(40));
  assert.equal(cleanScreenName("Den\u0001 TV"), "Den TV");
  assert.equal(cleanScreenName(" \n\t "), "");
  const own = browserName();
  store.set("broadwave-screen-name", "Living Room");
  assert.equal(browserName(), "Living Room");
  store.delete("broadwave-screen-name");
  assert.equal(browserName(), own);
});

test("a browser with no saved name is named from the catalog", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0.0.0 Safari/537.36";
  assert.equal(browserName(ua, 0), "Chrome on Mac");
  setLocaleMode("pseudo");
  try {
    assert.equal(browserName(ua, 0), "Chrome on MacChrome on Mac");
    store.set("broadwave-screen-name", "Den");
    assert.equal(browserName(ua, 0), "Den");
  } finally {
    setLocaleMode("en");
  }
});

test("renaming announces on the open socket", () => {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  FakeSocket.all = [];
  const bus = new EventSocket();
  latest().open();
  const before = latest().sent.filter((m) => m.type === "here").length;
  store.set("broadwave-screen-name", "Den TV");
  bus.here();
  const sent = latest().sent.filter((m) => m.type === "here");
  assert.equal(sent.length, before + 1);
  assert.equal(sent.at(-1)?.data?.name, "Den TV");
  assert.equal(FakeSocket.all.length, 1);
  store.delete("broadwave-screen-name");
});

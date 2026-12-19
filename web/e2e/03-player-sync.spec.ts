import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixture";
import { atSize, settle, sizes, snap } from "./snap";

const here = path.dirname(fileURLToPath(import.meta.url));

type Play = { url: string; body: string; width: number; offset: string; drift: string };

async function readPlay(page: Page): Promise<Play> {
  let last: Play = { url: "", body: "", width: 0, offset: "", drift: "" };
  await expect
    .poll(async () => {
      last = await page.locator("video.stage-video").evaluate(async (video) => {
        // A master names the picture playlist as its level; that one has the dates.
        const el = video as HTMLVideoElement & { hls?: { url?: string; levels?: { uri?: string }[]; currentLevel?: number } };
        const url = el.hls?.levels?.[Math.max(0, el.hls.currentLevel ?? 0)]?.uri || el.hls?.url || "";
        let body = "";
        if (url) {
          const res = await fetch(url);
          body = res.ok ? await res.text() : "";
        }
        return { url, body, width: el.videoWidth || 0, offset: el.dataset.syncOffset ?? "", drift: el.dataset.syncDrift ?? "" };
      });
      return last.body.includes("#EXT-X-PROGRAM-DATE-TIME");
    }, { timeout: 30_000 })
    .toBe(true);
  return last;
}

function programTimes(body: string) {
  return [...body.matchAll(/#EXT-X-PROGRAM-DATE-TIME:([^\s]+)/g)].map((match) => match[1]);
}

test("player shell and two screens on one timeline", async ({ page }, info) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(page.getByRole("region", { name: "Player" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Bears at Bills|KBWV/ })).toBeVisible();
  const opened = await readPlay(page);
  expect(opened.url).toContain("/media/live/");

  const other = await page.context().newPage();
  await other.goto(page.url());
  await settle(other);
  await expect(page.getByRole("button", { name: "Whole-Home Sync" })).toContainText("2 screens", { timeout: 25_000 });
  await expect(other.getByRole("button", { name: "Whole-Home Sync" })).toContainText("2 screens");

  const left = await readPlay(page);
  const right = await readPlay(other);
  let leftOffset = left.offset;
  let rightOffset = right.offset;
  let leftDrift = left.drift;
  let rightDrift = right.drift;
  let delta = Number.POSITIVE_INFINITY;
  let consecutive = 0;
  const offsetDeadline = Date.now() + 20_000;
  while (Date.now() < offsetDeadline) {
    leftOffset = (await page.locator("video.stage-video").getAttribute("data-sync-offset")) ?? "";
    rightOffset = (await other.locator("video.stage-video").getAttribute("data-sync-offset")) ?? "";
    leftDrift = (await page.locator("video.stage-video").getAttribute("data-sync-drift")) ?? "";
    rightDrift = (await other.locator("video.stage-video").getAttribute("data-sync-drift")) ?? "";
    if (leftOffset !== "" && rightOffset !== "" && leftDrift !== "" && rightDrift !== "") {
      delta = Math.abs(Number(leftOffset) - Number(rightOffset));
      const settled = Math.abs(Number(leftDrift)) <= 40 && Math.abs(Number(rightDrift)) <= 40;
      consecutive = settled && delta < 50 ? consecutive + 1 : 0;
      if (consecutive >= 4) break;
    } else {
      consecutive = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const times = new Set(programTimes(left.body));
  const sharedClock = programTimes(right.body).some((stamp) => times.has(stamp));
  const widths = [
    await page.locator("video.stage-video").evaluate((video: HTMLVideoElement) => video.videoWidth),
    await other.locator("video.stage-video").evaluate((video: HTMLVideoElement) => video.videoWidth),
  ];
  const decoded = widths[0] > 0 && widths[1] > 0;
  mkdirSync(path.join(here, ".run"), { recursive: true });
  writeFileSync(
    path.join(here, ".run/picture.json"),
    JSON.stringify(
      {
        decoded,
        videoWidth: widths,
        playlist: left.url,
        sharedClock,
        offsetDeltaMs: Number.isFinite(delta) ? Math.round(delta) : null,
        offsets: [leftOffset, rightOffset],
        drifts: [leftDrift, rightDrift],
      },
      null,
      2,
    ),
  );
  expect(consecutive, "four consecutive readings agree").toBeGreaterThanOrEqual(4);
  expect(sharedClock, "both playlists carry the same program date-time").toBe(true);
  expect(delta, `offsets ${leftOffset} and ${rightOffset}, drifts ${leftDrift} and ${rightDrift}`).toBeLessThan(50);
  expect(decoded, `video widths ${widths.join(", ")}`).toBe(true);
  for (const size of sizes) {
    await atSize(page, size);
    await snap(page, `player-${size.name}`, info);
  }
  await other.close();
});

test("a screen joining a playing room starts on its frame", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(page.locator("video.stage-video")).toHaveAttribute("data-sync-drift", /\d/, { timeout: 30_000 });
  // hls.js starts about three segments behind the edge, where a fresh tune's
  // room plays anyway. Once the playlist holds 20 s, move the room there, as
  // the stable latency setting does; a screen starting at the edge would hold
  // its first frame for about 14 s.
  await page.waitForTimeout(24_000);
  const channel = new URL(page.url()).searchParams.get("channel");
  expect(channel, page.url()).toBeTruthy();
  await page.evaluate(async (id) => {
    const ws = new WebSocket(`ws://${location.host}/api/v1/ws`);
    await new Promise((resolve) => (ws.onopen = resolve));
    ws.send(JSON.stringify({ type: "sync.join", data: { room: `channel:${id}`, channelId: Number(id) } }));
    ws.send(JSON.stringify({ type: "sync.command", data: { room: `channel:${id}`, action: "latency", latency: "stable" } }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    ws.close();
  }, channel);

  const other = await page.context().newPage();
  await other.addInitScript(() => {
    const w = window as unknown as { __holds: number[]; __still: number };
    w.__holds = [];
    w.__still = 0;
    let last = -1;
    setInterval(() => {
      const v = document.querySelector("video.stage-video") as HTMLVideoElement | null;
      if (!v || v.readyState < 2) return;
      const now = performance.now();
      if (v.currentTime === last) {
        if (!w.__still) w.__still = now;
      } else if (w.__still) {
        w.__holds.push(now - w.__still);
        w.__still = 0;
      }
      last = v.currentTime;
    }, 50);
  });
  // hls.js takes the master and its first picture playlist from the ones the
  // start was computed on, so each is asked for once without a blocking reload.
  const asked: string[] = [];
  other.on("request", (req) => {
    const url = new URL(req.url());
    if (/\/(master|video)\.m3u8$/.test(url.pathname) && !url.searchParams.has("_HLS_msn")) asked.push(url.pathname.split("/").pop()!);
  });
  await other.goto(page.url());
  const video = other.locator("video.stage-video");
  await expect(video).toHaveAttribute("data-sync-start", "room", { timeout: 30_000 });
  await expect(video).toHaveAttribute("data-sync-drift", /\d/, { timeout: 30_000 });
  // Every hold after the first picture, the first included, is under a second,
  // and the screen is on the room within 100 ms soon after.
  let drift = Number.POSITIVE_INFINITY;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    drift = Number((await video.getAttribute("data-sync-drift")) ?? "NaN");
    if (Math.abs(drift) <= 100) break;
    await other.waitForTimeout(250);
  }
  const holds = await other.evaluate(() => {
    const w = window as unknown as { __holds: number[]; __still: number };
    return [...w.__holds, w.__still ? performance.now() - w.__still : 0].map(Math.round);
  });
  const start = await video.evaluate((v: HTMLVideoElement & { hls?: { url?: string; audioTracks?: unknown[] } }) => ({
    ttff: Number(v.dataset.ttff),
    manifest: v.hls?.url ?? "",
    sounds: v.hls?.audioTracks?.length ?? 0,
  }));
  console.log(`join start ${JSON.stringify({ ...start, drift, holds, asked })}`);
  expect(Math.abs(drift), `drift ${drift} ms, holds ${holds.join(", ")} ms`).toBeLessThanOrEqual(100);
  expect(Math.max(0, ...holds), `holds ${holds.join(", ")} ms`).toBeLessThan(1_000);
  if (process.env.E2E_TRACKS === "2") {
    // Two sound tracks: the screen plays the master, with both as alternates.
    expect(start.manifest).toMatch(/\/master\.m3u8/);
    expect(start.sounds).toBe(2);
    expect(asked.sort()).toEqual(["master.m3u8", "video.m3u8"]);
  }
  await other.close();
});

test("a pause from outside the player lets sync go, and the picture stays paused", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Watch", exact: true }).click();
  const video = page.locator("video.stage-video");
  const syncPill = page.getByRole("button", { name: /^Whole-Home Sync/ });
  await expect(syncPill).toHaveCount(1, { timeout: 30_000 });
  await expect(video).toHaveAttribute("data-sync-drift", /\d/, { timeout: 30_000 });
  // Picture in picture, a media key, or the system pauses the element itself.
  // Inside sync's own hold the picture is already paused and no pause event
  // comes, so pause again once it plays.
  await expect(async () => {
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => !el.paused), { timeout: 5_000 }).toBe(true);
    await video.evaluate((el: HTMLVideoElement) => el.pause());
    await expect(syncPill).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Play", exact: true }).first()).toBeVisible();
  // Sync played it again within a tick (250 ms). Give it several.
  await page.waitForTimeout(2_000);
  expect(await video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  await expect(page.getByRole("button", { name: "Play", exact: true }).first()).toBeVisible();
});

import { readFileSync } from "node:fs";
import { expect, test } from "./fixture";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("a touch viewer can enlarge either game, rotate and return to the same two videos", async ({ page }) => {
  const { channels } = JSON.parse(readFileSync(new URL(".run/runtime.json", import.meta.url), "utf8")) as {
    channels: { id: number; name: string }[];
  };
  const left = channels.find((c) => c.name === "KBWV")!.id;
  const right = channels.find((c) => c.name === "KBWV2")!.id;
  expect((await page.request.put("/api/v1/settings", { data: { setupComplete: "1" } })).ok()).toBe(true);
  await page.addInitScript(() => {
    Object.defineProperty(document, "fullscreenEnabled", { value: false });
    Object.defineProperty(HTMLVideoElement.prototype, "webkitEnterFullscreen", { value: undefined });
    Object.defineProperty(HTMLVideoElement.prototype, "webkitSetPresentationMode", { value: undefined });
  });
  await page.goto(`/multiview?ch=${left},${right}&layout=2up&focus=${left}`);
  const tiles = page.locator(".mv-tile[data-channel]");
  const first = tiles.first();
  const second = tiles.last();
  await expect(tiles).toHaveCount(2);
  await expect(first).toBeVisible();
  expect((await first.boundingBox())!.y).toBeLessThan((await second.boundingBox())!.y);
  const video = await second.locator("video").elementHandle();
  await second.getByRole("button", { name: /Full screen/ }).tap();
  await expect(second).toHaveClass(/focused/);
  await expect(first).toBeHidden();
  await expect(second).toHaveCSS("height", "844px");
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(second).toHaveCSS("width", "667px");
  await expect(second).toHaveCSS("height", "375px");
  await second.getByRole("button", { name: /Exit full screen/ }).tap();
  await expect(first).toBeVisible();
  expect((await first.boundingBox())!.x).toBeLessThan((await second.boundingBox())!.x);
  expect(await video!.evaluate((el) => el.isConnected)).toBe(true);
  await first.getByRole("button", { name: /Full screen/ }).tap();
  await expect(second).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(second).toBeVisible();
  await expect(first).toHaveClass(/focused/);
});

test("a busy tuner during handoff recovers without another tap", async ({ page }) => {
  const { channels } = JSON.parse(readFileSync(new URL(".run/runtime.json", import.meta.url), "utf8")) as {
    channels: { id: number; name: string }[];
  };
  const left = channels.find((c) => c.name === "KBWV")!.id;
  const right = channels.find((c) => c.name === "WTST")!.id;
  expect((await page.request.put("/api/v1/settings", { data: { setupComplete: "1" } })).ok()).toBe(true);
  let plans = 0;
  await page.route("**/api/v1/multiview/plan", async (route) => {
    const busy = ++plans === 1;
    await route.fulfill({ json: {
      playable: (busy ? [left] : [left, right]).map((channelId) => ({ channelId, frequencyHz: 0, shared: false })),
      blocked: busy ? [{ channelId: right, reason: "Both tuners are busy.", holders: ["4.1", "4.1 KBWV"] }] : [],
      tunersNeeded: 2,
      tunersFree: 0,
    } });
  });
  await page.goto(`/multiview?ch=${left},${right}&layout=2up&focus=${right}`);
  await expect(page.getByText("Both tuners are busy.")).toBeVisible({ timeout: 5000 });
  const first = await page.locator(`.mv-tile[data-channel="${left}"] video`).elementHandle();
  await expect(page.locator(".mv-tile[data-channel]")).toHaveCount(2, { timeout: 6000 });
  expect(await first!.evaluate((el) => el.isConnected)).toBe(true);
  expect(plans).toBe(2);
});

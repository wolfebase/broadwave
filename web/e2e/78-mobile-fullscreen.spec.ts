import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixture";

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
});

type Support = "element" | "video" | "missing" | "denied" | "throwing";

async function watch(page: Page, support: Support) {
  const runtime = JSON.parse(readFileSync(new URL("./.run/runtime.json", import.meta.url), "utf8"));
  const setup = await page.request.put("/api/v1/settings", { data: { setupComplete: "1" } });
  expect(setup.ok()).toBeTruthy();
  await page.addInitScript((support: Support) => {
    localStorage.setItem("ota-live", JSON.stringify({ sync: false }));
    // iPhone can expose a video-only presentation API. In an embedded browser
    // neither API may be available, or an apparently valid request can reject.
    const nativeVideo = support === "video" || support === "throwing";
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
    if (support === "element") {
      let current: Element | null = null;
      Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => current });
      Element.prototype.requestFullscreen = async function () {
        current = this;
        document.dispatchEvent(new Event("fullscreenchange"));
      };
      document.exitFullscreen = async () => {
        current = null;
        document.dispatchEvent(new Event("fullscreenchange"));
      };
      return;
    }
    const request = support === "missing" ? undefined : () => Promise.reject(new DOMException("Denied", "NotAllowedError"));
    for (const key of ["requestFullscreen", "webkitRequestFullscreen", "webkitRequestFullScreen"]) {
      Object.defineProperty(Element.prototype, key, { configurable: true, value: request });
    }
    for (const key of ["webkitEnterFullscreen", "webkitEnterFullScreen"]) {
      Object.defineProperty(HTMLVideoElement.prototype, key, {
        configurable: true,
        value: nativeVideo ? function (this: HTMLVideoElement) {
          this.dataset.nativeEnter = navigator.userActivation?.isActive === false ? "late" : "tap";
          if (support === "throwing") throw new DOMException("Not ready", "InvalidStateError");
          this.dispatchEvent(new Event("webkitbeginfullscreen"));
        } : undefined,
      });
    }
    Object.defineProperty(HTMLVideoElement.prototype, "webkitSupportsFullscreen", { configurable: true, value: nativeVideo });
    Object.defineProperty(HTMLVideoElement.prototype, "webkitSetPresentationMode", { configurable: true, value: undefined });
  }, support);
  await page.goto(`/watch?channel=${runtime.channels[0].id}`);
  const stage = page.locator(".stage");
  const video = stage.locator("video.stage-video");
  const enter = stage.getByRole("button", { name: "Full screen", exact: true });
  const exit = stage.locator(".stage-dock").getByRole("button", { name: "Exit full screen", exact: true });
  await expect(stage).toHaveClass(/portrait/);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
  await video.evaluate((v) => v.setAttribute("data-original", "true"));
  return { stage, video, enter, exit };
}

async function tapButton(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 0.99 });
  const rect = await button.boundingBox();
  expect(rect?.width).toBeGreaterThanOrEqual(44);
  expect(rect?.height).toBeGreaterThanOrEqual(44);
  await button.tap();
}

test("iPhone opens native video on tap and returns to the same portrait player", async ({ page }) => {
  const { stage, video, enter } = await watch(page, "video");
  await tapButton(enter);
  await expect(video).toHaveAttribute("data-native-enter", "tap");
  await expect(stage).toHaveAttribute("data-fullscreen", "true");
  await video.dispatchEvent("webkitendfullscreen");
  await expect(stage).not.toHaveAttribute("data-fullscreen", "true");
  await expect(stage).toHaveClass(/portrait/);
  await expect(enter).toBeVisible();
  await expect(video).toHaveAttribute("data-original", "true");
});

for (const support of ["missing", "denied", "throwing"] as const) {
  test(`phone can expand and exit when browser fullscreen is ${support}`, async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (err) => errors.push(err));
    const { stage, video, enter, exit } = await watch(page, support);
    // Keep the dock awake during resize checks, independent of runner speed.
    await video.evaluate((v: HTMLVideoElement) => v.pause());
    await tapButton(enter);
    await expect(stage).toHaveAttribute("data-fullscreen", "true");
    if (support === "throwing") await expect(video).toHaveAttribute("data-native-enter", "tap");
    await expect(stage.locator(".stage-below")).toBeHidden();
    for (const [width, height] of [[390, 844], [667, 375], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => {
        const b = await stage.locator(".stage-screen").boundingBox();
        return b && Math.abs(b.width - width) < 2 && Math.abs(b.height - height) < 2;
      }).toBe(true);
      await expect(exit).toBeInViewport({ ratio: 0.99 });
      await expect(stage.locator(".transport-play")).toBeInViewport({ ratio: 0.99 });
    }
    await tapButton(exit);
    await expect(stage).toHaveClass(/portrait/);
    await expect(enter).toBeInViewport({ ratio: 0.99 });
    await expect(video).toHaveAttribute("data-original", "true");
    expect(errors).toEqual([]);
  });
}

test("double tapping the middle expands and restores the same playing video", async ({ page }) => {
  const { stage, video } = await watch(page, "missing");
  await expect(video).toHaveJSProperty("paused", false);
  for (const expanded of [true, false]) {
    const box = await video.boundingBox();
    if (!box) throw new Error("Missing live picture");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    if (expanded) await expect(stage).toHaveAttribute("data-fullscreen", "true");
    else await expect(stage).toHaveClass(/portrait/);
    await expect(video).toHaveJSProperty("paused", false);
    await expect(video).toHaveAttribute("data-original", "true");
  }
});

test.describe("Android", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/136.0.0.0 Mobile Safari/537.36" });

  test("element fullscreen follows both browser exit and the player's exit button", async ({ page }) => {
    const { stage, video, enter, exit } = await watch(page, "element");
    await tapButton(enter);
    await expect.poll(() => stage.evaluate((s) => document.fullscreenElement === s)).toBe(true);
    await page.evaluate(() => document.exitFullscreen());
    await expect(stage).toHaveClass(/portrait/);
    await tapButton(enter);
    await tapButton(exit);
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await expect(stage).toHaveClass(/portrait/);
    await expect(video).toHaveAttribute("data-original", "true");
  });
});

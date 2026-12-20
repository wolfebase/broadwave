import jpeg from "jpeg-js";
import { expect, test } from "./fixture";

// Program art must work with just the guide. No remote image host or tuner.
test("Home sizes actual images, skips placeholders and previous programs, and honors Hide scores", async ({ page }) => {
  const now = Date.parse("2030-06-15T20:35:00Z");
  await page.addInitScript((frozen) => { Date.now = () => frozen; }, now);
  const channels = [1, 2, 3].map((id) => ({
    id, displayNumber: String(id), guideNumber: String(id), displayName: "Arena " + id, present: true, enabled: true,
  }));
  const program = {
    id: 41, channelId: 1, title: "Signal House", season: 2, episode: 5, subtitle: "A Door in the Air",
    category: "Drama", imageUrl: "https://art.invalid/41.jpg", start: "2030-06-15T20:00:00Z", end: "2030-06-15T22:00:00Z",
  };
  let sports = false;
  const requests: string[] = [];
  await page.route("**/api/v1/settings", (r) => r.fulfill({ json: { setupComplete: "1", hideScores: sports ? "1" : "0" } }));
  await page.route(/\/api\/v1\/channels(\?.*)?$/, (r) => r.fulfill({ json: { channels } }));
  await page.route("**/api/v1/now**", (r) => r.fulfill({ json: { channels: [] } }));
  await page.route("**/api/v1/airings**", (r) => r.fulfill({ json: { airings: [
    sports ? { ...program, title: "Copa", subtitle: "Águilas contra Luna", gameId: "cup" } : program,
    { ...program, id: 42, channelId: 2, category: "أخبار", title: "نشرة المساء" },
  ] } }));
  await page.route("**/api/v1/frames", (r) => r.fulfill({ json: {
    channels: [1, 2, 3], frames: channels.map(({ id }) => ({ id, at: now / 1000, earlier: !sports })),
  } }));
  await page.route("**/api/v1/channels/*/frame**", (r) => {
    requests.push(r.request().url());
    return r.fulfill({ status: 404 });
  });
  const image = jpeg.encode({ width: 360, height: 202, data: Buffer.alloc(360 * 202 * 4) }).data;
  await page.route("**/media/art/airing/**", (r) => {
    requests.push(r.request().url());
    return r.request().url().includes("/42?")
      ? r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" />' })
      : r.fulfill({ contentType: "image/jpeg", body: image });
  });
  await page.goto("/");
  await expect(page.locator(".hero .guide-picture")).toHaveAttribute("data-shape", "standard");
  await expect(page.locator(".hero-sub")).toContainText("S2 E5");
  expect(requests.some((url) => url.endsWith("/41?w=1920"))).toBe(true);
  const cards = page.locator(".now-card");
  await expect(cards.nth(1).locator(".design")).toHaveAttribute("data-motif", "world");
  await expect(cards.nth(1).locator(".guide-picture img")).toHaveCount(0);
  await expect(cards.nth(2).locator(".design-mark")).toHaveText("3");
  await expect(cards.first().locator("img.nc-frame")).toHaveCount(0);

  await page.goto("about:blank");
  sports = true;
  requests.length = 0;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await expect(page.locator(".hero-title")).toHaveText("Águilas contra Luna");
  await expect(page.locator(".hero .duel")).toHaveText("ÁL");
  await expect(page.locator(".hero img")).toHaveCount(0);
  await expect(cards.first().locator("img")).toHaveCount(0);
  await expect(cards.nth(2).locator("img")).toHaveCount(0);
  expect(requests.some((url) => /\/41\?|\/channels\/(1|3)\/frame/.test(url)), requests.join("\n")).toBe(false);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

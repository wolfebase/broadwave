import { expect, test } from "./fixture";

test.use({ timezoneId: "UTC" });

test("browse without typing, check the exact airing and recover from a recording error", async ({ page }) => {
  const now = Date.parse("2030-06-15T19:30:00Z");
  await page.addInitScript((time) => { Date.now = () => time; }, now);
  const channels = [1, 2, 3, 4, 5].map((id) => ({
    id, displayNumber: String(id), guideNumber: String(id), displayName: "Station " + id, present: true, enabled: true,
  }));
  const at = (minutes: number) => new Date(now + minutes * 60000).toISOString();
  const next = { id: 9, channelId: 2, title: "The Lighthouse", category: "Movie", start: at(30), end: at(150) };
  const airings = [...channels.map(({ id }) => ({
    id, channelId: id, title: "News " + id, category: "News", start: at(id === 1 ? -60 : 0), end: at(30),
  })), next];
  let writes = 0;
  await page.route("**/api/v1/settings", (r) => r.fulfill({ json: { setupComplete: "1" } }));
  await page.route(/\/api\/v1\/channels(\?.*)?$/, (r) => r.fulfill({ json: { channels } }));
  await page.route("**/api/v1/now**", (r) => r.fulfill({ json: { channels: [] } }));
  await page.route("**/api/v1/airings**", (r) => r.fulfill({ json: { airings } }));
  await page.route("**/api/v1/passes", (r) => {
    if (r.request().method() === "POST") {
      writes++;
      return r.fulfill({ status: 409, json: { message: "Choose another time." } });
    }
    return r.fulfill({ json: { passes: [{ id: 4, kind: "series", title: next.title, channelId: 5 }] } });
  });
  await page.goto("/search");
  const live = page.getByRole("region", { name: "On now" });
  await expect(live.locator(".discover-card")).toHaveCount(4);
  await live.getByRole("button", { name: "See all 5" }).click();
  await expect(live.locator(".discover-card")).toHaveCount(5);
  await page.getByRole("button", { name: "30 min or less" }).click();
  await expect(live).not.toContainText("News 1");
  await page.getByRole("button", { name: "Movies", exact: true }).click();
  const pick = page.getByRole("button", { name: /Station 2.*The Lighthouse/ });
  await expect(pick).toBeVisible();
  await pick.press("Enter");
  const sheet = page.getByRole("dialog", { name: next.title });
  const record = sheet.getByRole("button", { name: "Record The Lighthouse", exact: true });
  await expect(record).toBeVisible();
  expect(writes).toBe(0);
  await sheet.getByRole("button", { name: /Record series/ }).click();
  await expect(sheet.getByRole("alert")).toContainText("Choose another time.");
  await record.click();
  await expect(sheet.getByRole("alert")).toContainText("Choose another time.");
  expect(writes).toBe(2);
  await page.keyboard.press("Escape");
  await expect(pick).toBeFocused();
  await page.getByRole("searchbox").fill("news");
  await expect(pick).toHaveCount(0);
  await page.goto("/");
  const tonight = page.locator(".tonight", { hasText: next.title });
  await expect(tonight).toBeVisible();
  await tonight.press("Enter");
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tonight).toBeFocused();
  expect(writes).toBe(2);
});

import { expect, holdClock, test } from "./fixture";

test("pick, reorder and listen to a game independently of its tile", async ({ page }, info) => {
  await holdClock(page);
  await page.route("**/api/v1/settings", (r) => r.fulfill({ json: { setupComplete: "1" } }));
  await page.route("**/api/v1/airings?**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const a of data.airings) {
      if (a.title === "Evening News") Object.assign(a, { category: "Sports", title: "NHL: Rangers at Blues", subtitle: "New York at St Louis" });
      if (a.title === "The Night Show") Object.assign(a, { category: "Sports", title: "MLB: Cubs at Reds", subtitle: "Chicago at Cincinnati" });
    }
    await route.fulfill({ response, json: data });
  });
  await page.goto("/sports");
  const choose = page.getByRole("button", { name: "Choose games" });
  await expect(choose).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Edit lineup" });
  for (const width of [320, 1440, 1920]) {
    await page.setViewportSize({ width, height: width > 1000 ? 960 : 740 });
    await choose.click();
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`editor-${width}.jpg`) });
    await page.keyboard.press("Escape");
    await expect(choose).toBeFocused();
  }
  await choose.click();
  const tiles = dialog.getByRole("listitem");
  await expect(tiles).toHaveCount(3);
  await tiles.nth(1).getByRole("button", { name: /Remove/ }).click();
  await tiles.nth(1).getByRole("button", { name: /Remove/ }).click();
  await expect(dialog.getByRole("button", { name: "Watch multiview" })).toBeDisabled();
  await dialog.locator(".lineup-add").first().click();
  await dialog.locator(".lineup-add").first().click();
  await tiles.nth(1).getByRole("button", { name: /Sound from/ }).click();
  const sound = await tiles.nth(1).locator("[data-pick]").getAttribute("data-pick");
  await tiles.first().getByRole("button", { name: /Move .* down/ }).click();
  await expect(tiles.first().locator("[data-pick]")).toHaveAttribute("aria-pressed", "true");
  await tiles.first().getByRole("button", { name: /Move .* down/ }).click();
  const ids = await tiles.locator("[data-pick]").evaluateAll((els) => els.map((el) => el.getAttribute("data-pick")));
  await dialog.getByRole("button", { name: "Watch multiview" }).click();
  await expect(page).toHaveURL(/multiview/);
  const params = new URL(page.url()).searchParams;
  expect(params.get("ch")).toEqual(ids.join(","));
  expect(params.get("focus")).toEqual(sound);
  await expect(page.locator(".mv-tile.focused")).toHaveAttribute("data-channel", sound!);
  await expect(page.locator(".mv-tile").first()).toHaveAttribute("data-channel", ids[0]!);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("broadwave-multiview")!).sets[0]);
  expect(saved.sound).toEqual(Number(sound));
  expect(saved.channels).toEqual(ids.map(Number));
  await page.getByRole("button", { name: "Edit lineup" }).click();
  await tiles.nth(1).getByRole("button", { name: /Remove/ }).click();
  await expect(tiles.first().locator("[data-pick]")).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Watch multiview" }).click();
  await expect(page.locator(".mv-grid")).toHaveAttribute("data-layout", "2up");
});

test("Home previews switch channels and a changed DVR suggestion stays in the sheet", async ({ page }) => {
  const now = Date.parse("2030-06-15T19:30:00Z");
  await page.addInitScript((time) => { Date.now = () => time; }, now);
  const at = (mins: number) => new Date(now + mins * 60000).toISOString();
  const channels = [1, 2].map((id) => ({
    id, displayNumber: String(id), guideNumber: String(id), displayName: "Station " + id, present: true, enabled: true,
  }));
  const title = "The Lighthouse";
  const airing = { id: 3, channelId: 2, title, category: "Movie", start: at(30), end: at(150) };
  const airings = [...channels.map(({ id }) => ({
    id, channelId: id, title: "News " + id, category: "News", start: at(0), end: at(30),
  })), airing];
  let start = at(180);
  let saved = false;
  let writes = 0;
  const plan = () => {
    const suggestion = { channelId: 2, guideNumber: "2", title, start, end: at(390) };
    const item = { passId: 4, airing, conflict: true, skipped: true, suggestion };
    return { tunerCount: 1, items: saved ? [{ ...item, airing: { ...airing, ...suggestion }, conflict: false, skipped: false }] : [item] };
  };
  await page.route("**/api/v1/settings", (r) => r.fulfill({ json: { setupComplete: "1" } }));
  await page.route(/\/api\/v1\/channels(\?.*)?$/, (r) => r.fulfill({ json: { channels } }));
  await page.route("**/api/v1/now**", (r) => r.fulfill({ json: { channels: [] } }));
  await page.route("**/api/v1/airings**", (r) => r.fulfill({ json: { airings } }));
  await page.route("**/api/v1/passes", (r) => r.fulfill({ json: { passes: [{ id: 4, kind: "series", title, channelId: 2 }] } }));
  await page.route("**/api/v1/schedule", (r) => r.fulfill({ json: plan() }));
  await page.route("**/api/v1/schedule/fix", (r) => {
    expect(r.request().postDataJSON()).toEqual({ passId: 4, channelId: 2, start: airing.start, suggestionChannelId: 2, suggestionStart: start });
    if (++writes === 1) {
      start = at(270);
      return r.fulfill({ status: 409, json: { message: "That later airing no longer fits." } });
    }
    saved = true;
    return r.fulfill({ json: plan() });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Preview News 2" }).click();
  await expect(page.locator(".hero-title")).toHaveText("News 2");
  await page.goto("/search");
  await page.getByRole("button", { name: "Movies", exact: true }).click();
  await page.getByRole("button", { name: /Station 2.*The Lighthouse/ }).click();
  const sheet = page.getByRole("dialog", { name: title });
  const resolve = sheet.getByRole("button", { name: "Record the later showing" });
  await resolve.click();
  await expect(sheet.getByRole("alert")).toHaveText("That later airing no longer fits.");
  await expect(resolve).toBeEnabled();
  await resolve.click();
  await expect(sheet.getByRole("status")).toContainText("Recording scheduled");
  await expect(resolve).toHaveCount(0);
  expect(writes).toBe(2);
});

test("a finished series gets art when posters fail and offers Search for a gap", async ({ page }) => {
  const recordings = [1, 2, 3, 4].map((id) => ({
    id, title: id < 3 ? "Thursday Nights" : "Mountain House", category: "Series", status: "complete",
    guideNumber: "4.1", channelId: 1, startedAt: "2026-12-01T10:00:00Z", season: 1, episode: id === 4 ? 5 : id,
    position: id % 2 ? 3580 : undefined, durationSec: 3600, progressAt: id % 2 ? "2026-12-01T10:30:00Z" : undefined,
  }));
  await page.route("**/api/v1/settings", (r) => r.fulfill({ json: { setupComplete: "1" } }));
  await page.route("**/api/v1/recordings", (r) => r.fulfill({ json: { recordings } }));
  await page.route("**/media/poster/**", (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  const next = page.locator(".rec-card", { hasText: "Up next" });
  await expect(next).toContainText("S1 E2");
  await expect(next.locator(".rc-poster .program-art")).toBeVisible();
  await expect(page.locator(".rc-gap")).toHaveText("S1 E4");
  await page.getByText("Find the missing episode").click();
  await expect(page).toHaveURL(/search\?q=Mountain%20House/);
});

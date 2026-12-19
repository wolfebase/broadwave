import { expect, holdClock, test } from "./fixture";
import { atSize, settle, sizes, snap } from "./snap";

test("home, guide, search, and sports", async ({ page }, info) => {
  await holdClock(page);
  await page.goto("/");
  await settle(page);
  await expect(page.getByRole("heading", { name: "NFL: Bears at Bills" })).toBeVisible();
  for (const size of sizes) {
    await atSize(page, size);
    await snap(page, `home-${size.name}`, info);
  }

  await page.getByRole("link", { name: "Guide", exact: true }).click();
  await expect(page.getByText("NFL: Bears at Bills").first()).toBeVisible();
  for (const size of sizes) {
    await atSize(page, size);
    await snap(page, `guide-${size.name}`, info);
  }
  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole("button", { name: "Tomorrow", exact: true }).click();
  await page.getByLabel("Guide time").fill("18:30");
  const row = page.locator(".onnow-row").first();
  await row.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Guide time")).toHaveValue("18:30");
  await expect(row).toBeFocused();
  await expect(page.getByRole("button", { name: "Tomorrow", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Now", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("html")).toHaveAttribute("data-layout", "desktop");
  await page.getByRole("group", { name: "Filter" }).getByRole("button", { name: /^Sports/ }).click();
  await expect(page.getByRole("gridcell", { name: /Bears at Bills/ }).first()).toBeVisible();
  await expect(page.getByRole("gridcell", { name: /Evening News/ })).toHaveCount(0);
  await page.getByRole("group", { name: "Filter" }).getByRole("button", { name: "All" }).click();
  await page.getByRole("gridcell", { name: /NFL: Bears at Bills/ }).click();
  const sheet = page.getByRole("dialog", { name: /Bears at Bills/ });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("button", { name: /Watch side by side/ })).toBeVisible();
  await expect(sheet.locator(".tag").filter({ hasText: /^Live$/ })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(page).toHaveURL(/\/watch\?channel=/);
  await page.getByRole("button", { name: "Back to browsing" }).click();

  await page.getByRole("link", { name: "Search", exact: true }).click();
  await page.getByLabel("Search shows, people, and recordings").fill("Bears");
  await page.getByLabel("Search shows, people, and recordings").press("Enter");
  await expect(page.getByRole("heading", { name: "Guide" })).toBeVisible();
  await expect(page.getByText("NFL: Bears at Bills").first()).toBeVisible();
  for (const size of sizes) {
    await atSize(page, size);
    await snap(page, `search-${size.name}`, info);
  }

  await page.getByRole("link", { name: "Sports", exact: true }).click();
  await expect(page.getByRole("article").filter({ hasText: "Chicago" })).toBeVisible();
  await page.getByRole("button", { name: "Coming up" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Boston" })).toBeVisible();
  await page.getByRole("button", { name: "Today" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Chicago" })).toBeVisible();
  await page.getByRole("button", { name: "Live now" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Chicago" })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Boston" })).toHaveCount(0);
  for (const size of sizes) {
    await atSize(page, size);
    await snap(page, `sports-${size.name}`, info);
  }
});

test("the phone guide schedules tomorrow in local time and returns to the same row", async ({ page }) => {
  await holdClock(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/guide");
  const start = await page.evaluate(() => {
    const date = new Date(Date.now());
    date.setDate(date.getDate() + 1);
    date.setHours(18, 0, 0, 0);
    return date.toISOString();
  });
  await page.route("**/api/v1/airings?**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const source = data.airings.find((a: { title: string }) => a.title.includes("Bears at Bills"));
    if (source) data.airings.push({ ...source, id: 987654, title: "Tomorrow at six", start, end: new Date(Date.parse(start) + 3600000).toISOString(), live: false });
    await route.fulfill({ response, json: data });
  });
  let requested = "";
  await page.route("**/api/v1/passes", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    requested = route.request().postDataJSON().airingStart;
    await route.fulfill({ json: { passes: [] } });
  });
  await page.reload();
  await page.addStyleTag({ content: "html {font-size: 125%}" });
  await page.getByRole("button", { name: "Tomorrow", exact: true }).click();
  await page.getByLabel("Guide time").fill("18:30");
  const row = page.locator(".onnow-row").filter({ hasText: "Tomorrow at six" });
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Tomorrow at six" });
  await sheet.getByRole("button", { name: /^Record\b(?! series| every)/i }).first().click();
  await expect.poll(() => requested).toBe(start);
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await expect(page.getByLabel("Guide time")).toHaveValue("18:30");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

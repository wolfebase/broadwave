import { expect, holdClock, test } from "./fixture";

const down = { status: 503, json: { error: "Test failure" } };

test.beforeEach(async ({ page }) => {
  expect((await page.request.put("/api/v1/settings", { data: { setupComplete: "1" } })).ok()).toBeTruthy();
  await holdClock(page);
});

test("the schedule and activity can fail and recover independently", async ({ page }) => {
  await page.route("**/api/v1/schedule", (route) => route.fulfill(down));
  await page.route("**/api/v1/events", (route) => route.fulfill(down));
  await page.goto("/schedule");
  const coming = page.locator('[aria-labelledby="sched-coming"]');
  const activity = page.locator('[aria-labelledby="sched-activity"]');
  await expect(coming.getByRole("alert")).toContainText("check the schedule");
  await expect(coming).not.toContainText("Nothing is set");
  await expect(activity.getByRole("alert")).toContainText("check recording activity");
  await expect(activity).not.toContainText("Recordings show up");
  await page.route("**/api/v1/schedule", (route) => route.fulfill({ json: { items: [], tunerCount: 2 } }));
  await coming.getByRole("button", { name: "Try again" }).click();
  await expect(coming.getByRole("button", { name: "Open the guide" })).toBeVisible();
  await expect(activity.getByRole("alert")).toBeVisible();
  await page.route("**/api/v1/events", (route) => route.fulfill({ json: { events: [] } }));
  await activity.getByRole("button", { name: "Try again" }).click();
  await expect(activity).toContainText("Recordings show up");
});

test("a stale playback link offers a focused way back on TV", async ({ page }) => {
  await page.goto("/play?recording=987654321&layout=tv");
  const back = page.getByRole("button", { name: "Open Recordings" });
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/recordings/);
});

test("a failed team change keeps Follow available until the save succeeds", async ({ page }) => {
  let fail = true;
  await page.route("**/api/v1/teams", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { teams: [] } });
    return route.fulfill(fail ? down : { json: { teams: [route.request().postDataJSON()] } });
  });
  await page.goto("/sports");
  const game = page.getByRole("article").filter({ hasText: "Chicago" }).first();
  const follow = game.getByRole("button", { name: "Follow Chicago" });
  await follow.click();
  await expect(game.getByRole("alert")).toContainText("Chicago");
  fail = false;
  await follow.click();
  await expect(game.getByRole("button", { name: "Record every Chicago game" })).toBeVisible();
  await expect(game.getByRole("alert")).toHaveCount(0);
});

test("a one-digit channel search can retry without retyping", async ({ page }) => {
  await page.route("**/api/v1/search?q=4", (route) => route.fulfill(down));
  await page.goto("/search?q=4");
  await expect(page.getByText("Search failed.", { exact: false })).toBeVisible();
  await page.unroute("**/api/v1/search?q=4");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".search-channel").first()).toContainText("4.");
});

test("retrying a backup list only reads the catalog", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/v1/backups**", (route) => {
    requests.push(route.request().method());
    return route.fulfill(requests.length === 1 ? down : { json: { backups: [] } });
  });
  await page.goto("/settings/backups");
  await page.getByRole("alert").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(requests).toEqual(["GET", "GET"]);
});

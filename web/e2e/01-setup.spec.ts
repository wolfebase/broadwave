import { expect, holdClock, test } from "./fixture";
import { atSize, settle, sizes, snap } from "./snap";

test("setup wizard finds the fake tuner", async ({ page }, info) => {
  await holdClock(page);
  for (const size of sizes) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto("/");
    await settle(page);
    await expect(page.getByRole("heading", { name: "Let's set up your TV" })).toBeVisible();
    await expect(page.locator('[data-setup="finish"]')).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Sources" }).click();
    await expect(page.locator('[data-setup="sources"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your tuner", exact: true })).toBeVisible();
    await expect(page.getByText("Fake HDHomeRun")).toBeVisible();
    // The address is how a tuner gets in when nothing announced itself, so it
    // sits above the playlist form.
    const addressFirst = await page.evaluate(() => {
      const label = (el: Element) => (el.textContent || "").replace(/\s+/g, " ").trim();
      const buttons = [...document.querySelectorAll("button")];
      const address = buttons.findIndex((b) => label(b) === "Add by address");
      const playlist = buttons.findIndex((b) => label(b) === "Add playlist");
      return address >= 0 && playlist >= 0 && address < playlist;
    });
    expect(addressFirst).toBe(true);
    await expect(page.getByText("Add the port if it is not 80.")).toBeVisible();
    await atSize(page, size);
    await snap(page, `setup-sources-${size.name}`, info);
  }

  await page.route("**/api/v1/setup/finish", (route) => route.fulfill({ status: 503, json: { error: "Network interrupted" } }), { times: 1 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Try setup again" }).click();
  await expect(page.getByRole("button", { name: "Watch" })).toBeVisible({ timeout: 45_000 });
  for (const size of sizes) {
    await atSize(page, size);
    await snap(page, `setup-ready-${size.name}`, info);
  }
  const connect = page.getByRole("button", { name: "Connect another screen" });
  await connect.click();
  const dialog = page.getByRole("dialog", { name: "Connect another screen" });
  await expect(dialog.getByLabel("Name this screen")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(connect).toBeFocused();
  await page.getByRole("button", { name: "Watch" }).click();
  await expect(page).toHaveURL(/\/watch\?channel=/);
  await expect(page.getByRole("region", { name: "Player" })).toBeVisible();
  // Setup is finished: leaving the player goes to browsing, not back into the wizard.
  await page.getByRole("region", { name: "Player" }).hover();
  await page.getByRole("button", { name: "Back to browsing" }).click();
  await expect(page).not.toHaveURL(/\/(setup|watch)/);
  await expect(page.getByRole("heading", { name: "Let's set up your TV" })).toHaveCount(0);
});

import { expect, test } from "@playwright/test";
import { defaultTrip, tripQuery } from "../../src/lib/rental";

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

for (const width of [390, 1024, 1440]) {
  test("select and revise the return stop at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const pickup = page.getByRole("combobox", { name: "Pick-up location", exact: true });
    const dropOff = page.getByRole("combobox", { name: "Drop-off location", exact: true });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.goto("/");
    await expect(dropOff).toHaveValue("5");
    await fits();
    await pickup.selectOption("9");
    await expect(dropOff).toHaveValue("9");
    await dropOff.selectOption("11");
    await pickup.selectOption("5");
    await expect(dropOff).toHaveValue("11");
    await page.getByRole("button", { name: "Search cars" }).click();
    await expect(page.getByRole("heading", { name: "Choose your car" })).toBeVisible();
    await expect(dropOff).toHaveValue("11");
    await fits();
    await page.getByRole("link", { name: "Toyota Vios", exact: true }).click();
    await page.getByRole("link", { name: "Request this car" }).click();
    await expect(dropOff).toHaveValue("11");
    await page.getByLabel("Full name", { exact: true }).fill("Test renter");
    await dropOff.selectOption("10");
    await expect(page.getByLabel("Full name", { exact: true })).toHaveValue("Test renter");
    await expect(page.getByRole("link", { name: "Back to Toyota Vios" })).toHaveAttribute("href", /[?&]return=10&/);
    await expect(page.getByRole("link", { name: "Change search" })).toHaveAttribute("href", /[?&]return=10&/);
    await fits();
    await page.reload();
    await expect(dropOff).toHaveValue("10");
    await expect(page.locator(".stop").last()).toContainText("Bandar Indah");
  });
}

test("booking excludes unsupported locations and disables returns after closing time", async ({ page }) => {
  const trip = { ...defaultTrip(), returnTime: "20:00" };
  await page.goto("/booking/v4?" + tripQuery(trip));
  const stop = page.getByRole("combobox", { name: "Drop-off location", exact: true });
  await expect(stop).toHaveValue("5");
  await expect(stop.locator('option[value="10"]')).toHaveCount(0);
  await expect(stop.locator('option[value="11"]')).toBeDisabled();
  await expect(stop.locator('option[value="9"]')).toBeEnabled();
  await stop.selectOption("9");
  await expect(page.locator(".stop").last()).toContainText("Sandakan City Centre");
});

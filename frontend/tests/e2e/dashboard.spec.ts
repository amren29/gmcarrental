import { expect, test, type Page } from "@playwright/test";
import { submitLogin } from "./staff-login";

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: "reduce" });

async function fitsViewport(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

test("staff land on the dashboard and can reach the inbox from the compact navigation", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL("/admin/login");
  await submitLogin(page);
  await expect(page).toHaveURL("/admin/dashboard");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Dashboard", level: 1, exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Fleet status", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Rental collections", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Add booking", exact: true })).toHaveAttribute("href", "/admin/calendar/new");
  const nav = page.getByRole("navigation", { name: "Staff", exact: true });
  await expect(nav.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  const period = main.getByLabel("Collection period");
  await period.selectOption("30");
  await expect(period).toHaveValue("30");
  await fitsViewport(page);
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Rental requests", exact: true })).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  const open = page.getByRole("button", { name: "Open navigation", exact: true });
  const drawer = page.getByRole("dialog");
  await expect(open).toBeVisible();
  await expect(nav).toBeHidden();
  await fitsViewport(page);
  await open.tap();
  await expect(drawer).toBeVisible();
  await fitsViewport(page);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await open.tap();
  await drawer.getByRole("button", { name: "Close navigation", exact: true }).tap();
  await expect(drawer).toBeHidden();
  await open.tap();
  await drawer.getByRole("link", { name: "Rental requests", exact: true }).tap();
  await expect(page).toHaveURL("/admin/bookings");
  await expect(drawer).toBeHidden();
  await expect(page.getByLabel("Booking reference", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Search bookings" }).tap();
  const reference = "GM-000000000001";
  await page.getByLabel("Look up by reference").fill(reference);
  await page.getByRole("button", { name: "Open booking", exact: true }).tap();
  await expect(page.getByLabel("Booking reference", { exact: true })).toHaveValue(reference);
  await fitsViewport(page);
});

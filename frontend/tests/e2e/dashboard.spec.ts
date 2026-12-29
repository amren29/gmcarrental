import { expect, test, type Locator, type Page } from "@playwright/test";
import { submitLogin } from "./staff-login";

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: "reduce" });

async function fitsViewport(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

const destinations = [
  ["Dashboard", "/admin/dashboard"],
  ["Bookings", "/admin/bookings"],
  ["Messages", "/admin/enquiries"],
  ["Booking calendar", "/admin/calendar"],
  ["Pickups & returns", "/admin/dashboard/schedule"],
  ["Payments", "/admin/payments"],
  ["Reports", "/admin/reports"],
  ["Cars", "/admin/vehicles"],
  ["Locations", "/admin/locations"],
  ["Staff accounts", "/admin/users"],
] as const;

async function checkMenu(nav: Locator) {
  await expect(nav.getByText("Daily work", { exact: true })).toBeVisible();
  await expect(nav.getByText("Manage", { exact: true })).toBeVisible();
  for (const [name, href] of destinations) {
    const link = nav.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => nav.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
}

test("the dashboard, compact sidebar and mobile menu use clear booking and car labels", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL("/admin/login");
  await submitLogin(page);
  await expect(page).toHaveURL("/admin/dashboard");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Dashboard", level: 1, exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Car availability", exact: true })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Rental payments", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Add booking", exact: true })).toHaveAttribute("href", "/admin/calendar/new");
  const nav = page.getByRole("navigation", { name: "Staff", exact: true });
  await checkMenu(nav);
  await expect(main.getByRole("link", { name: "View cars", exact: true })).toHaveAttribute("href", "/admin/vehicles");
  const period = main.getByLabel("Payment period");
  await period.selectOption("30");
  await expect(period).toHaveValue("30");
  await fitsViewport(page);
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  const cars = nav.getByRole("link", { name: "Cars", exact: true });
  await expect(cars).toHaveAttribute("title", "Cars");
  await expect(cars.getByText("Cars", { exact: true })).toBeHidden();
  await cars.click();
  await expect(page).toHaveURL("/admin/vehicles");
  await expect(main.getByRole("heading", { name: "Cars", exact: true, level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Car list", level: 2, exact: true })).toBeVisible();
  await expect(cars).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page).toHaveURL("/admin/dashboard");
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Bookings", exact: true })).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  const open = page.getByRole("button", { name: "Open navigation", exact: true });
  const drawer = page.getByRole("dialog");
  await expect(open).toBeVisible();
  await expect(nav).toBeHidden();
  await fitsViewport(page);
  await open.tap();
  await expect(drawer).toBeVisible();
  await checkMenu(drawer.getByRole("navigation", { name: "Staff", exact: true }));
  await fitsViewport(page);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await open.tap();
  await drawer.getByRole("button", { name: "Close navigation", exact: true }).tap();
  await expect(drawer).toBeHidden();
  await open.tap();
  await drawer.getByRole("link", { name: "Bookings", exact: true }).tap();
  await expect(page).toHaveURL("/admin/bookings");
  await expect(main.getByRole("heading", { name: "Bookings", level: 1, exact: true })).toBeVisible();
  await expect(drawer).toBeHidden();
  await expect(page.getByLabel("Booking reference", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Search bookings" }).tap();
  const reference = "GM-000000000001";
  await page.getByLabel("Look up by reference").fill(reference);
  await page.getByRole("button", { name: "Open booking", exact: true }).tap();
  await expect(page.getByLabel("Booking reference", { exact: true })).toHaveValue(reference);
  await fitsViewport(page);
});

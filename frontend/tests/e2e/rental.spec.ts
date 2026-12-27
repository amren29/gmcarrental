import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./staff-login";

const phone = "+60 12 000 1111";

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

async function checkStatus(page: Page, reference: string, expected: string) {
  await page.goto("/request-status");
  await page.getByLabel("Request reference").fill(reference);
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByRole("heading", { name: expected, exact: true })).toBeVisible();
}

test("customer pages and the mobile menu keep staff access separate", async ({ page }) => {
  const staffLinks = page.locator('a[href^="/admin"]');
  for (const path of ["/", "/vehicles", "/request-status"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Track a request" })).toBeVisible();
    await expect(staffLinks).toHaveCount(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("link", { name: "My request" })).toBeVisible();
  await expect(staffLinks).toHaveCount(0);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/request-status$/);
  await page.goto("/admin/login");
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
});

test("a staff confirmation reserves the requested car and updates the customer tracker", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("checkbox", { name: "Return to a different location" }).check();
  await page.getByLabel("Drop-off location").selectOption("9");
  await page.getByLabel("Pick-up time").selectOption("11:30");
  await page.getByRole("button", { name: "Search cars" }).click();
  await expect(page).toHaveURL(/\/vehicles\?/);
  const results = new URL(page.url());
  expect(results.searchParams.get("return")).toBe("9");
  expect(results.searchParams.get("pickupTime")).toBe("11:30");
  await page.getByRole("link", { name: "Perodua Myvi" }).click();
  await expect(page).toHaveURL(/\/vehicles\/v3\?/);
  await page.getByRole("link", { name: "Request this car" }).click();
  await expect(page).toHaveURL(/\/booking\/v3\?/);
  const booking = new URL(page.url());
  expect(booking.search).toBe(results.search);

  await page.getByLabel("Full name").fill("Sample Renter");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("checkbox", { name: /Child Seat/i }).check();
  await page.getByRole("button", { name: "Send request" }).click();
  const referenceText = page.getByText(/^GM-[A-F0-9]{12}$/);
  await expect(referenceText).toBeVisible();
  await expect(page.getByText("No payment has been taken.")).toBeVisible();
  await expect(page.getByText("Child Seat", { exact: true })).toBeVisible();
  const reference = await referenceText.innerText();
  await checkStatus(page, reference, "Pending");
  await page.getByLabel("Phone number").fill("+60 12 000 2222");
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /could not match/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pending" })).toHaveCount(0);

  await page.goto("/admin/bookings");
  await expect(page).toHaveURL(/\/admin\/login/);
  await signIn(page);
  const card = page.getByRole("article").filter({ hasText: reference });
  await expect(card).toContainText("Sample Renter");
  await expect(card).toContainText("Perodua Myvi");
  await expect(card).toContainText("Child Seat");
  await expect(card).toContainText("Kota Kinabalu City Centre");
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(card).toContainText("confirmed");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin/bookings");
  await expect(page).toHaveURL(/\/admin\/login/);
  await checkStatus(page, reference, "Confirmed");

  await page.goto(results.href);
  await expect(page.getByRole("link", { name: "Toyota Vios" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Perodua Myvi" })).toHaveCount(0);
  await page.goto(booking.href);
  await expect(page.getByText(/booked for those dates/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send request" })).toHaveCount(0);
});

test.describe("phone layout", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test("search and saved cars fit without horizontal scrolling", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Search cars" }).tap();
    await expect(page).toHaveURL(/\/vehicles\?/);
    await page.getByRole("button", { name: "Save Toyota Vios", exact: true }).tap();
    await page.getByRole("link", { name: "Saved cars, 1" }).tap();
    await expect(page.getByRole("heading", { name: "Saved cars", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Toyota Vios" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test("unknown vehicles and legacy checkout links cannot create false bookings", async ({ page }) => {
  for (const url of ["/vehicles/missing", "/booking/missing"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: /couldn.t find that page/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send request" })).toHaveCount(0);
  }
  for (const url of ["/checkout/v3?total=1", "/confirmation?ref=GM-FAKE"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/request-status/);
    await expect(page.getByRole("heading", { name: "Track my request" })).toBeVisible();
    await expect(page.getByText(/payment successful|booking confirmed|card number/i)).toHaveCount(0);
  }
});

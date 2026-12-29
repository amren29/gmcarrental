import { fillTrip, reviewRequest, showTrip } from "./customer-request";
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
  await expect(page.getByLabel("Phone number")).toHaveCount(0);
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
  const dropOff = page.getByRole("combobox", { name: "Drop-off location", exact: true });
  await expect(dropOff).toBeVisible();
  await expect(dropOff).toHaveValue("5");
  await dropOff.selectOption("9");
  await page.getByLabel("Pick-up time").selectOption("11:30");
  await page.getByRole("button", { name: "Search cars" }).click();
  await expect(page).toHaveURL(/\/vehicles\?/);
  await expect(dropOff).toHaveValue("9");
  const results = new URL(page.url());
  expect(results.searchParams.get("return")).toBe("9");
  expect(results.searchParams.get("pickupTime")).toBe("11:30");
  await page.getByRole("link", { name: "Perodua Myvi" }).click();
  await expect(page).toHaveURL(/\/vehicles\/v3\?/);
  await page.getByRole("link", { name: "Request this car" }).click();
  await expect(page).toHaveURL(/\/booking\/v3\?/);
  const booking = new URL(page.url());
  expect(booking.search).toBe(results.search);
  await expect(dropOff).toBeVisible();
  await expect(dropOff).toHaveAttribute("required", "");
  await expect(dropOff).toHaveValue("9");

  await page.getByLabel("Full name").fill("Sample Renter");
  await page.getByLabel("Phone number").fill(phone);
  await expect(page.getByRole("checkbox", { name: /Child Seat/i })).toHaveCount(0);
  await fillTrip(page, true);
  // Correct the return point on the request itself, after entering customer details.
  await dropOff.selectOption("10");
  const returnSummary = page.locator(".stop").filter({ hasText: "Drop-off" });
  await expect(returnSummary).toContainText("Bandar Indah");
  await expect(page.locator(".totals .total")).toContainText("RM 405");
  await reviewRequest(page);
  const review = page.getByRole("dialog", { name: "Review your request" });
  await expect(review).toContainText("Sandakan Airport (SDK)");
  await expect(review).toContainText("Bandar Indah");
  await expect(review).not.toContainText("Sandakan City Centre");
  await page.getByRole("button", { name: "Send request" }).click();
  const referenceText = page.getByText(/^GM-[A-F0-9]{12}$/);
  await expect(referenceText).toBeVisible();
  await expect(page.getByText("No payment has been taken.")).toBeVisible();
  await expect(returnSummary).toContainText("Bandar Indah");
  await expect(page.locator(".totals .total")).toContainText("RM 405");
  await expect(page.locator(".totals")).toContainText("RM 150");
  const reference = await referenceText.innerText();
  await checkStatus(page, reference, "Pending");
  await expect(page.getByText("Perodua Myvi", { exact: true })).toHaveCount(0);
  await showTrip(page, "+60 12 000 2222");
  await expect(page.getByRole("alert").filter({ hasText: /could not match/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pending" })).toBeVisible();
  await expect(page.getByText("Perodua Myvi", { exact: true })).toHaveCount(0);

  await page.goto("/admin/bookings");
  await expect(page).toHaveURL(/\/admin\/login/);
  await signIn(page);
  const card = page.getByRole("article").filter({ hasText: reference });
  await expect(card).toContainText("Sample Renter");
  await expect(card).toContainText("Perodua Myvi");
  await card.locator("details.request-row > summary").click();
  await expect(card).toContainText("Lahad Datu");
  await expect(card).toContainText("Family visit");
  await expect(card).toContainText("Terms accepted");
  await expect(card).toContainText("RM 405");
  await expect(card.locator("dt").filter({ hasText: /^Return$/ }).locator("..")).toContainText("Bandar Indah");
  await expect(card.locator("dt").filter({ hasText: /^Pick-up$/ }).locator("..")).toContainText("Sandakan Airport (SDK)");
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(card).toContainText("confirmed");
  await expect(card.getByRole("button", { name: "Send via WhatsApp", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin/bookings");
  await expect(page).toHaveURL(/\/admin\/login/);
  await checkStatus(page, reference, "Confirmed");
  await expect(page.getByText("Perodua Myvi", { exact: true })).toHaveCount(0);
  await showTrip(page, phone);
  await expect(returnSummary).toContainText("Bandar Indah");
  await expect(page.locator(".totals .total")).toContainText("RM 405");
  await expect(page.locator(".totals")).toContainText("RM 150");
  await expect(page.getByRole("button", { name: /Download invoice/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Download receipt/i })).toHaveCount(0);

  await page.goto(results.href);
  await expect(page.getByRole("link", { name: "Toyota Vios" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Perodua Myvi" })).toHaveCount(0);
  await page.goto(booking.href);
  await expect(page.getByText(/booked for those dates/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Review request" })).toHaveCount(0);
});

test.describe("phone layout", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test("search and saved cars fit without horizontal scrolling", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const dropOff = page.getByRole("combobox", { name: "Drop-off location", exact: true });
    await expect(dropOff).toBeVisible();
    await expect(dropOff).toHaveValue("5");
    await page.getByRole("button", { name: "Search cars" }).tap();
    await expect(page).toHaveURL(/\/vehicles\?/);
    await expect(dropOff).toHaveValue("5");
    const query = new URL(page.url()).searchParams;
    expect(query.get("return")).toBe(query.get("pickup"));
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
    await expect(page.getByRole("button", { name: "Review request" })).toHaveCount(0);
  }
  for (const url of ["/checkout/v3?total=1", "/confirmation?ref=GM-FAKE"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/request-status/);
    await expect(page.getByRole("heading", { name: "Track my request" })).toBeVisible();
    await expect(page.getByText(/payment successful|booking confirmed|card number/i)).toHaveCount(0);
  }
});

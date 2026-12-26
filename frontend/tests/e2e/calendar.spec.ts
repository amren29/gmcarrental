import { confirmationDraft, draftPath } from "./whatsapp";
import { expect, test, type Page } from "@playwright/test";
import { defaultTrip, tripQuery, withDuration, type Trip } from "../../src/lib/rental";

test.use({ viewport: { width: 1440, height: 960 } });

const car = "Toyota Alphard";
const phone = "+60 12 000 7777";

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

test("the calendar and manual booking form both require a staff session", async ({ page }) => {
  for (const path of ["/admin/calendar", "/admin/calendar/new"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Vehicle availability" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Confirm booking" })).toHaveCount(0);
  }
  const headers = { Origin: new URL(page.url()).origin };
  const availability = await page.request.get("/admin/calendar/availability?" + tripQuery(defaultTrip()), {
    headers, maxRedirects: 0,
  });
  expect(availability.status()).toBe(401);
  const save = await page.request.post("/admin/calendar/save", { headers, data: {}, maxRedirects: 0 });
  expect(save.status()).toBe(401);
  const denied = await page.request.get(draftPath("GM-000000000000"), { maxRedirects: 0 });
  expect(denied.status()).toBe(401);
  expect(denied.headers().location).toBeUndefined();
  expect(await denied.text()).toContain("Sign in");
});

async function prepareBooking(page: Page, trip: Trip, name: string) {
  await expect(page.getByRole("heading", { name: "Add booking" })).toBeVisible();
  await expect(page.getByLabel("Pick-up date")).toHaveValue(trip.pickupDate);
  await expect(page.getByLabel("Drop-off date")).toHaveValue(trip.returnDate);
  await expect(page.getByLabel("Pick-up time")).toHaveValue(trip.pickupTime);
  await expect(page.getByLabel("Drop-off time")).toHaveValue(trip.returnTime);
  await expect(page.getByRole("radio", { name: /Toyota Alphard/ })).toBeChecked();
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Phone number").fill(phone);
  await page.getByLabel("Notes (optional)").fill("Private staff note");
  await page.getByLabel("Booking source").selectOption({ label: "WhatsApp" });
  await page.getByLabel("Agreed rental (RM)").fill("575");
  await page.getByLabel("Deposit (RM)").fill("800");
  await expect(page.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
}

async function checkAvailability(page: Page, trip: Trip, available: boolean) {
  await page.goto("/vehicles?" + tripQuery(trip));
  await expect(page.getByRole("link", { name: "Toyota Vios", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: car, exact: true })).toHaveCount(available ? 1 : 0);
}

async function checkStatus(page: Page, reference: string, status: "Confirmed" | "Cancelled") {
  await page.goto("/request-status");
  await page.getByLabel("Request reference").fill(reference);
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByRole("heading", { name: status, exact: true })).toBeVisible();
  const receipt = page.getByRole("article").filter({ hasText: reference });
  await expect(receipt).toContainText(car);
  await expect(receipt).toContainText("RM 575");
  await expect(receipt).toContainText("RM 800");
}

test("a WhatsApp booking reserves the car immediately, rejects a competing booking and reopens on cancellation", async ({
  page: staff, browser, baseURL, viewport,
}) => {
  // Keep this transaction separate from the default dates used by the customer booking tests.
  const trip = withDuration(defaultTrip(new Date(Date.now() + 13 * 86_400_000)), 1);
  const gridURL = "/admin/calendar?date=" + trip.pickupDate;
  const guest = await browser.newContext({ baseURL, viewport, serviceWorkers: "block" });
  try {
    await guest.route("**/*", route =>
      new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    const customer = await guest.newPage();
    await checkAvailability(customer, trip, true);

    await staff.goto("/admin/login");
    await staff.getByLabel("Password").fill(process.env.GM_E2E_PASSWORD!);
    await staff.getByRole("button", { name: "Sign in" }).click();
    await expect(staff).toHaveURL(/\/admin\/bookings/);
    const crossSite = await staff.request.post("/admin/calendar/save", {
      headers: { Origin: "https://other.invalid", "Sec-Fetch-Site": "cross-site" },
      data: {}, maxRedirects: 0,
    });
    expect(crossSite.status()).toBe(403);
    await staff.goto(gridURL);
    await expect(staff.getByRole("heading", { name: "Booking calendar" })).toBeVisible();
    await staff.getByLabel("Search cars").fill("Alphard");
    const grid = staff.getByRole("table", { name: "Vehicle availability" });
    const row = grid.locator('tr[data-vehicle-id="v5"]');
    const cell = row.locator('td[data-date="' + trip.pickupDate + '"]');
    await expect(row).toContainText(car);
    await expect(grid.locator('tr[data-vehicle-id="v1"]')).toHaveCount(0);
    await expect(cell).toHaveAttribute("data-status", "free");
    const book = cell.getByRole("link", { name: "Book " + car + " on " + trip.pickupDate });
    await book.click();
    await expect(staff).toHaveURL(/\/admin\/calendar\/new\?/);

    // Two tabs have each checked availability before either booking is saved.
    const otherTab = await staff.context().newPage();
    await otherTab.goto(staff.url());
    await staff.setViewportSize({ width: 1366, height: 720 });
    await prepareBooking(staff, trip, "Calendar Renter");
    await prepareBooking(otherTab, trip, "Competing Renter");
    await staff.getByLabel("Full name").scrollIntoViewIfNeeded();
    await expect(staff.getByRole("button", { name: "Confirm booking" })).toBeInViewport({ ratio: 1 });
    await staff.getByRole("button", { name: "Confirm booking" }).click();
    await expect(staff).toHaveURL(/\/admin\/bookings\?.*reference=GM-[A-F0-9]{12}/);
    const reference = new URL(staff.url()).searchParams.get("reference")!;
    const card = staff.getByRole("article").filter({ hasText: reference });
    await expect(card).toContainText("Calendar Renter");
    await expect(card).toContainText("confirmed");
    await expect(card).toContainText("WhatsApp");
    const draft = await confirmationDraft(staff, card, reference, "60120007777");
    expect(draft).toContain(car);
    expect(draft).toMatch(/RM\s*575/);
    expect(draft).not.toContain("Private staff note");
    const path = draftPath(reference);
    const invoice = await staff.request.get(path + "&document=invoice", { maxRedirects: 0 });
    expect(invoice.status()).toBe(302);
    const url = new URL(invoice.headers().location);
    expect(url.origin + url.pathname).toBe("https://wa.me/60120007777");
    expect(url.searchParams.get("text")).toContain("invoice");
    expect(url.searchParams.get("text")).toContain(reference);
    expect(url.searchParams.get("text")).not.toMatch(/staff note|https?:|[+]60 /i);
    const receipt = await staff.request.get(path + "&document=receipt", { maxRedirects: 0 });
    expect(receipt.status()).toBe(409);
    await expect(card).toContainText("RM 575");
    await expect(card).toContainText("RM 800");

    const conflict = otherTab.waitForResponse("**/admin/calendar/save");
    await otherTab.getByRole("button", { name: "Confirm booking" }).click();
    expect((await conflict).status()).toBe(409);
    await expect(otherTab.getByRole("alert").filter({ hasText: "This car is already reserved" })).toBeVisible();
    await checkStatus(customer, reference, "Confirmed");
    await checkAvailability(customer, trip, false);
    await otherTab.goto("/admin/calendar");
    await otherTab.getByRole("link", { name: "Check availability" }).click();
    await expect(otherTab.getByRole("heading", { name: "Check availability" })).toBeVisible();
    await otherTab.getByLabel("Pick-up date").fill(trip.pickupDate);
    await otherTab.getByLabel("Drop-off date").fill(trip.returnDate);
    await expect(otherTab.getByRole("radio", { name: /Toyota Vios/ })).toBeVisible();
    await expect(otherTab.getByRole("radio", { name: /Toyota Alphard/ })).toHaveCount(0);
    await expect(otherTab.getByLabel("Full name")).not.toBeVisible();
    await otherTab.getByRole("radio", { name: /Toyota Vios/ }).check();
    await expect(otherTab.getByLabel("Full name")).toBeVisible();
    const adjacent = withDuration({ ...trip, pickupDate: trip.returnDate }, 1);
    await checkAvailability(customer, adjacent, true);

    await card.getByRole("link", { name: "View on calendar" }).click();
    await expect(row.locator("td[data-date]")).toHaveCount(7);
    await expect(cell).toHaveAttribute("data-status", "confirmed");
    await staff.getByRole("button", { name: "Month", exact: true }).click();
    const daysInMonth = new Date(trip.pickupDate + "T00:00:00Z");
    daysInMonth.setUTCMonth(daysInMonth.getUTCMonth() + 1, 0);
    await expect(row.locator("td[data-date]")).toHaveCount(daysInMonth.getUTCDate());
    await expect(cell).toHaveAttribute("data-status", "confirmed");
    await cell.getByRole("button", { name: "View " + car + " on " + trip.pickupDate }).click();
    const dialog = staff.getByRole("dialog");
    await expect(dialog).toContainText("Calendar Renter");
    await expect(dialog).toContainText("WhatsApp");
    await expect(dialog).not.toContainText("Competing Renter");
    await dialog.getByRole("link").filter({ hasText: reference }).click();
    await card.getByText("Manage booking", { exact: true }).click();
    await card.getByRole("button", { name: "Cancel booking" }).click();
    await expect(card).toContainText("cancelled");
    await expect(card.getByRole("link", { name: "Send via WhatsApp" })).toHaveCount(0);
    expect((await staff.request.get(path, { maxRedirects: 0 })).status()).toBe(409);
    await checkStatus(customer, reference, "Cancelled");
    await checkAvailability(customer, trip, true);
    await staff.goto(gridURL);
    await expect(cell).toHaveAttribute("data-status", "free");
    await expect(book).toBeVisible();
  } finally {
    await guest.close();
  }
});

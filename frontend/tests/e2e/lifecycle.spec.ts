import { fillTrip, reviewRequest, showTrip } from "./customer-request";
import { confirmationDraft, draftPath } from "./whatsapp";
import { openStaffPage, signIn } from "./staff-login";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { defaultTrip, tripQuery, withDuration } from "../../src/lib/rental";
import { dayLabel } from "../../src/lib/format-trip";

const phone = "+60 12 000 3333";
const mobile = { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true };

async function localOnly(context: BrowserContext, baseURL?: string) {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
}

// Reuse only the staff cookies in this worker to stay within the shared sign-in limit.
// Each test still opens fresh, separate staff and customer contexts.
let staffSession: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
const test = base.extend<{ staff: Page }>({
  staff: async ({ browser, baseURL, viewport, isMobile, hasTouch }, runTest) => {
    const context = await browser.newContext({
      viewport, isMobile, hasTouch, baseURL, serviceWorkers: "block", storageState: staffSession,
    });
    try {
      await localOnly(context, baseURL);
      await runTest(await context.newPage());
    } finally {
      await context.close();
    }
  },
});

test.use(mobile);
test.beforeEach(async ({ context, baseURL }) => localOnly(context, baseURL));

async function fitsViewport(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "Horizontal overflow on " + page.url()).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function requestCar(page: Page, vehicle: string, query: string) {
  await page.goto("/booking/" + vehicle + "?" + query);
  await page.getByLabel("Full name").fill("Mobile Renter");
  await page.getByLabel("Phone number").fill(phone);
  await fillTrip(page);
  await fitsViewport(page);
  await reviewRequest(page);
  await fitsViewport(page);
  await page.getByRole("button", { name: "Send request" }).tap();
  const reference = page.getByText(/^GM-[A-F0-9]{12}$/);
  await expect(reference).toBeVisible();
  const value = await reference.innerText();
  await fitsViewport(page);
  await page.getByRole("link", { name: "Track request", exact: true }).tap();
  await expect(page.getByLabel("Request reference")).toHaveValue(value);
  await expect(page.getByLabel("Phone number")).toHaveCount(0);
  await page.getByRole("button", { name: "Check status" }).tap();
  await expect(page.getByRole("heading", { name: "Pending", exact: true })).toBeVisible();
  await fitsViewport(page);
  return value;
}

async function openBookings(staff: Page) {
  if (staffSession) {
    await staff.goto("/admin/bookings");
  } else {
    await staff.goto("/admin/login");
    await signIn(staff);
  }
  await expect(staff).toHaveURL(/\/admin\/bookings/);
  if (!staffSession) {
    const { cookies } = await staff.context().storageState();
    staffSession = { cookies, origins: [] };
  }
  await fitsViewport(staff);
}

async function inbox(staff: Page, reference: string) {
  await openBookings(staff);
  const card = staff.getByRole("article").filter({ hasText: reference });
  await expect(card).toContainText("Mobile Renter");
  await card.locator("details.request-row > summary").tap();
  await expect(card.locator("details.request-row")).toHaveJSProperty("open", true);
  return card;
}

async function checkFleet(page: Page, query: string, model: string, available: boolean) {
  await page.goto("/vehicles?" + query);
  await expect(page.getByRole("link", { name: "Toyota Vios" })).toBeVisible();
  await expect(page.getByRole("link", { name: model })).toHaveCount(available ? 1 : 0);
  await fitsViewport(page);
}

async function refreshStatus(page: Page, expected: string) {
  await page.getByRole("button", { name: "Refresh status" }).tap();
  await expect(page.getByRole("heading", { name: expected, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel request" })).toHaveCount(0);
  await fitsViewport(page);
}

test("the customer can keep or cancel a pending request and staff see the cancellation", async ({ page, staff }) => {
  const reference = await requestCar(page, "v6", tripQuery(defaultTrip()));
  const cancel = page.getByRole("button", { name: "Cancel request" });
  await cancel.tap();
  await page.getByRole("button", { name: "Keep request" }).tap();
  await expect(page.getByRole("heading", { name: "Pending", exact: true })).toBeVisible();
  await cancel.tap();
  await fitsViewport(page);
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Confirm cancellation" }).tap();
  await expect(page.getByRole("heading", { name: "Cancelled", exact: true })).toBeVisible();
  await expect(cancel).toHaveCount(0);
  const card = await inbox(staff, reference);
  await expect(card).toContainText("cancelled");
  await expect(card.getByRole("button", { name: "Confirm" })).toHaveCount(0);
});

test("staff schedule, handovers, customer status and availability agree across a rental", async ({ page, staff }) => {
  const trip = defaultTrip();
  const query = tripQuery(trip);
  const reference = await requestCar(page, "v8", query);
  const fleet = await page.context().newPage();
  const available = (expected: boolean) => checkFleet(fleet, query, "Toyota Hilux", expected);
  await available(true);
  const card = await inbox(staff, reference);
  const path = draftPath(reference);
  expect((await staff.request.get(path, { maxRedirects: 0 })).status()).toBe(409);
  await card.getByRole("button", { name: "Confirm", exact: true }).tap();
  await expect(card).toContainText("confirmed");
  await refreshStatus(page, "Confirmed");
  await available(false);

  async function openSchedule() {
    await openStaffPage(staff, "Pickups & returns");
    await expect(staff).toHaveURL("/admin/dashboard/schedule");
    await expect(staff.getByRole("heading", { name: "Pickups & returns", level: 1, exact: true })).toBeVisible();
  }
  await openSchedule();
  const events = staff.getByRole("link").filter({ hasText: reference });
  await expect(events).toHaveCount(2);
  await expect(events.first()).toContainText("Pick-up");
  await expect(events.last()).toContainText("Return");
  await fitsViewport(staff);
  await events.first().tap();
  await expect(staff.getByLabel("Booking reference")).toHaveValue(reference);

  await card.getByText("Check out", { exact: true }).tap();
  await card.getByLabel("Odometer (km)").fill("12345");
  await card.getByLabel("Fuel (%)").fill("95");
  await card.getByLabel("Condition notes").fill("Small mark on left door");
  await card.getByLabel("I confirm this early pick-up").check();
  await card.getByLabel("Override payment requirement").check();
  await card.getByLabel("Override reason").fill("Approved delayed settlement for the test rental.");
  await fitsViewport(staff);
  await card.getByRole("button", { name: "Record pick-up" }).tap();
  await expect(card).toContainText("active");
  await expect(card).toContainText("12,345 km · 95% fuel");
  await expect(card).toContainText("Small mark on left door");
  await refreshStatus(page, "Active");
  await showTrip(page, phone);
  await expect(page.getByRole("article").filter({ hasText: reference })).toContainText("Toyota Hilux");
  await expect(page.getByText("Small mark on left door")).toHaveCount(0);
  await expect(page.getByText("Approved delayed settlement for the test rental.", { exact: false })).toHaveCount(0);
  await available(false);

  await card.getByRole("link", { name: "View on calendar" }).tap();
  await staff.getByRole("button", { name: "View Toyota Hilux on " + trip.pickupDate }).click();
  const dialog = staff.getByRole("dialog");
  await dialog.getByRole("button", { name: "Extend rental" }).tap();
  await expect(dialog.getByLabel("Pick-up date")).toBeDisabled();
  await expect(dialog.getByLabel("Pick-up time")).toBeDisabled();
  await expect(dialog.getByRole("radio")).toHaveCount(1);
  await expect(dialog.getByRole("radio")).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await dialog.getByRole("button", { name: "+1 day", exact: true }).tap();
  const extension = withDuration(trip, 4);
  await expect(dialog.getByLabel("Return date")).toHaveValue(extension.returnDate);
  await dialog.getByLabel("Agreed rental (RM)").fill("720");
  await dialog.getByRole("button", { name: "Save changes" }).tap();
  await expect(dialog.getByRole("heading", { name: "Booking updated" })).toBeVisible();
  await expect(dialog).toContainText(reference);
  await expect(dialog).toContainText("RM 720");
  const draft = await confirmationDraft(staff, dialog, reference, "60120003333");
  expect(draft).toContain("return time is confirmed");
  expect(draft).toContain(dayLabel(extension.returnDate));
  expect(draft).toMatch(/RM\s*720/);
  expect(draft).not.toContain("Small mark on left door");
  expect(draft).not.toContain("Approved delayed settlement for the test rental.");
  await dialog.getByRole("button", { name: "Done" }).tap();
  await refreshStatus(page, "Active");
  await expect(page.getByRole("article").filter({ hasText: reference })).toContainText(dayLabel(extension.returnDate));
  await checkFleet(fleet, tripQuery({ ...extension, pickupDate: trip.returnDate }), "Toyota Hilux", false);

  await openSchedule();
  await expect(events).toHaveCount(1);
  await expect(events).toContainText("Return");
  await events.tap();
  await card.getByText("Check in", { exact: true }).tap();
  await expect(card.getByLabel("Odometer (km)")).toHaveAttribute("min", "12345");
  await card.getByLabel("Odometer (km)").fill("12465");
  await card.getByLabel("Fuel (%)").fill("90");
  await card.getByLabel("Condition notes").fill("No new marks");
  await fitsViewport(staff);
  await card.getByRole("button", { name: "Record return" }).tap();
  await expect(card).toContainText("returned");
  expect((await staff.request.get(path, { maxRedirects: 0 })).status()).toBe(409);
  await expect(card).toContainText("12,465 km · 90% fuel");
  await expect(card).toContainText("No new marks");
  await expect(card).toContainText("Distance travelled · 120 km");
  await fitsViewport(staff);
  await refreshStatus(page, "Returned");
  await available(true);
  await openSchedule();
  await expect(staff.getByRole("heading", { name: /Next seven days/ })).toBeVisible();
  await expect(events).toHaveCount(0);
  await fitsViewport(staff);
});

test.describe("desktop fleet", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("a maintenance block hides the car for overlapping trips until staff release it", async ({ page, staff }) => {
    const trip = defaultTrip();
    const query = tripQuery(trip);
    const booking = "/booking/v2?" + query;
    await checkFleet(page, query, "Honda CR-V", true);
    await openBookings(staff);
    await openStaffPage(staff, "Cars");
    await expect(staff).toHaveURL(/\/admin\/vehicles/);
    await staff.getByRole("combobox", { name: "Car", exact: true }).selectOption("v2");
    await staff.getByLabel("Start", { exact: true }).fill(trip.pickupDate + "T11:00");
    await staff.getByLabel("End", { exact: true }).fill(trip.returnDate + "T09:00");
    await staff.getByLabel("Reason").fill("Scheduled servicing");
    await staff.getByRole("button", { name: "Block dates" }).click();
    await expect(staff.getByText(/Dates blocked/i)).toBeVisible();
    await expect(staff.getByText("Scheduled servicing")).toBeVisible();
    await fitsViewport(staff);

    await checkFleet(page, query, "Honda CR-V", false);
    await page.goto(booking);
    await expect(page.getByRole("alert").filter({ hasText: /booked for those dates/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Review request" })).toHaveCount(0);
    // A same-day rental that ends exactly when maintenance starts is still valid.
    const adjacent = tripQuery({ ...trip, returnDate: trip.pickupDate, returnTime: "11:00" });
    await checkFleet(page, adjacent, "Honda CR-V", true);

    await staff.getByRole("button", { name: /^Delete block .*Scheduled servicing/ }).click();
    const review = staff.getByRole("dialog");
    await expect(review).toContainText("Scheduled servicing");
    await review.getByLabel("Type DELETE to confirm").fill("DELETE");
    await review.getByRole("button", { name: "Delete permanently" }).click();
    await expect(staff.getByText("Scheduled servicing")).toHaveCount(0);
    await expect(review).toBeHidden();
    await checkFleet(page, query, "Honda CR-V", true);
    await page.goto(booking);
    await expect(page.getByRole("button", { name: "Review request" })).toBeVisible();
    await fitsViewport(page);
  });
});

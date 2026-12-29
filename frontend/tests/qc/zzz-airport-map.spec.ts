import { expect, test, type Page } from "@playwright/test";
import { defaultTrip, tripQuery } from "../../src/lib/rental";
import { fillTrip, reviewRequest } from "../e2e/customer-request";
import { signIn } from "../e2e/staff-login";

const path = "/booking/v3?" + tripQuery(defaultTrip(new Date(Date.now() + 370 * 86_400_000)));
const outside = "5.83876, 118.11953";

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

async function placePin(page: Page, stop: string, coordinates: string, name: string) {
  await page.getByRole("button", { name: "Choose " + stop + " on map" }).click();
  const panel = page.getByRole("dialog", { name: "Pin your " + stop });
  await expect(panel.getByRole("button", { name: "Use map centre" })).toBeVisible();
  await panel.getByText("Paste coordinates").click();
  await panel.getByLabel("Latitude, longitude").fill(coordinates);
  await panel.getByRole("button", { name: "Set pin" }).click();
  await panel.getByLabel("Address or landmark").fill(name);
  return panel;
}

test("an unset rate blocks distant pins, allows nearby GPS and keeps private data out of links", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 5.891, longitude: 118.061 });
  await page.goto(path);
  const panel = await placePin(page, "pick-up", outside, "Example lobby");
  const save = panel.getByRole("button", { name: "Use this pick-up" });
  await expect(save).toBeDisabled();
  await expect(panel).toContainText("Outside service zone");
  await panel.getByRole("button", { name: "Use my location" }).click();
  await expect(save).toBeEnabled();
  await expect(panel).toContainText("No fee");
  await expect(panel).toContainText("5.891000");
  await panel.getByLabel("Latitude, longitude").fill("0, 0");
  await panel.getByRole("button", { name: "Set pin" }).click();
  await expect(save).toBeDisabled();
  await panel.getByRole("button", { name: "Use map centre" }).click();
  await save.click();
  await expect(page.locator(".stop").first()).toContainText("Example lobby");
  await expect(page).not.toHaveURL(/118\.|5\.89|Example/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Review request" })).toBeDisabled();
  await page.getByRole("combobox", { name: "Pick-up location", exact: true }).selectOption("5");
  await expect(page.getByRole("button", { name: "Review request" })).toBeEnabled();
});

// Use the Myvi because the prior customer test edits Vios rates. Change the
// site's revision only after other tests that submit standard settingsRevision 0.
test("admin rate applies separately at both stops, including customer edits and the staff inbox", async ({ page: staff, context }) => {
  await staff.goto("/admin/locations");
  await signIn(staff);
  await staff.goto("/admin/locations");
  await staff.getByLabel("Fee per stop beyond 5 km (RM)").fill("25");
  await staff.getByRole("button", { name: "Save airport fee" }).click();
  await expect(staff.getByText("Airport fee settings saved.")).toBeVisible();
  const page = await context.newPage();
  await page.goto("/");
  const trip = defaultTrip(new Date(Date.now() + 370 * 86_400_000));
  await page.getByLabel("Pick-up date", { exact: true }).fill(trip.pickupDate);
  await page.getByLabel("Drop-off date", { exact: true }).fill(trip.returnDate);
  const totals = page.locator(".totals .total");
  const panel = await placePin(page, "pick-up", outside, "Mall entrance");
  await expect(panel).toContainText(/RM\s*25 fee/);
  await panel.getByRole("button", { name: "Use this pick-up" }).click();
  await expect(page.locator(".search-box")).toContainText("Pickup RM 25 · Return RM 0");
  await page.getByRole("button", { name: "Use pick-up pin for drop-off" }).click();
  await expect(page.locator(".search-box")).toContainText("Pickup RM 25 · Return RM 25");
  await page.getByRole("button", { name: "Search cars" }).click();
  await expect(page.locator(".pick-up .rental-value")).toContainText("Mall entrance");
  await expect(page).not.toHaveURL(/Mall|5\.83876|118\.11953/);
  await expect(page.locator(".car-card").filter({hasText: "Perodua Myvi"})).toContainText(/RM\s*305/);
  await page.getByRole("link", { name: "Perodua Myvi", exact: true }).click();
  await expect(totals).toContainText(/RM\s*305/);
  await page.getByRole("link", { name: "Request this car" }).click();
  await expect(totals).toContainText(/RM\s*305/);
  await page.getByLabel("Full name").fill("Example test guest");
  const phone = "0120005831";
  await page.getByLabel("Phone number").fill(phone);
  await fillTrip(page);
  await reviewRequest(page);
  const review = page.getByRole("dialog", { name: "Review your request" });
  await expect(review.getByRole("link", { name: /Open in Google Maps/ })).toHaveCount(2);
  await expect(review).toContainText(/Pickup fee · RM\s*25/);
  await expect(review).toContainText(/Return fee · RM\s*25/);
  await page.getByRole("button", { name: "Send request" }).click();
  const reference = await page.getByText(/^GM-[A-F0-9]{12}$/).innerText();
  await expect(totals).toContainText(/RM\s*305/);
  await staff.goto("/admin/bookings");
  const card = staff.getByRole("article").filter({ hasText: reference });
  await card.locator("details.request-row > summary").click();
  const links = card.getByRole("link", { name: /Open in Google Maps/ });
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAttribute("href", /query=5.83876%2C118.11953/);
  await page.goto("/request-status");
  await page.getByLabel("Request reference").fill(reference);
  await page.getByRole("button", { name: "Check status" }).click();
  await page.getByRole("button", { name: "Edit trip", exact: true }).click();
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("combobox", { name: "Drop-off location", exact: true }).selectOption("5");
  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(page.locator(".totals .total").last()).toContainText(/RM\s*280/);
  await page.getByRole("checkbox", { name: /I agree to the rental terms/ }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Trip updated. Your request is still pending.")).toBeVisible();
  await expect(page.locator(".rental-ticket .totals .total")).toContainText(/RM\s*280/);
  await page.close();

  await staff.goto("/admin/calendar/new?vehicleId=v3&date=" + trip.pickupDate);
  await staff.getByLabel("Drop-off date").fill(trip.returnDate);
  const manualPanel = await placePin(staff, "drop-off", outside, "Test hotel desk");
  await manualPanel.getByRole("button", { name: "Use this drop-off" }).click();
  await expect(staff.locator(".booking-review .totals .total")).toContainText(/RM\s*280/);
  await expect(staff.locator(".booking-review")).toContainText("Test hotel desk");
});

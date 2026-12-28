import { showTrip } from "./customer-request";
import { confirmationDraft } from "./whatsapp";
import { signIn } from "./staff-login";
import { expect, test } from "@playwright/test";
import { dayLabel } from "../../src/lib/format-trip";
import { defaultTrip, tripQuery, withDuration } from "../../src/lib/rental";

const editPath = "/admin/calendar/edit";

test("reading and changing calendar bookings require a staff session", async ({ request, baseURL }) => {
  const options = { headers: { Origin: new URL(baseURL!).origin }, maxRedirects: 0 };
  const read = await request.get(editPath + "?reference=GM-000000000000", options);
  expect(read.status()).toBe(401);
  const save = await request.post(editPath, { ...options, data: {} });
  expect(save.status()).toBe(401);
});

test("a calendar car swap and extension update the same booking, quote and public availability", async ({
  page, baseURL,
}) => {
  await page.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const phone = "+60 12 000 8888";
  // Leave the full 30-day search used by the monthly-rate test available.
  const trip = withDuration(defaultTrip(new Date(Date.now() + 45 * 86_400_000)), 1);
  const extended = withDuration(trip, 2);

  await page.goto("/admin/login");
  await signIn(page);
  await expect(page).toHaveURL(/\/admin\/bookings/);
  const crossSite = await page.request.post(editPath, {
    headers: { Origin: "https://other.invalid", "Sec-Fetch-Site": "cross-site" },
    data: {}, maxRedirects: 0,
  });
  expect(crossSite.status()).toBe(403);

  await page.getByRole("link", { name: "Calendar", exact: true }).click();
  await page.getByRole("link", { name: "Add booking" }).click();
  await page.getByLabel("Pick-up date").fill(trip.pickupDate);
  await page.getByLabel("Drop-off date").fill(trip.returnDate);
  await page.getByRole("radio", { name: /Toyota Alphard/ }).check();
  await page.getByLabel("Full name").fill("Calendar Edit Renter");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("checkbox", { name: "Child Seat" }).check();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/\/admin\/bookings\?.*reference=GM-[A-F0-9]{12}/);
  const reference = new URL(page.url()).searchParams.get("reference")!;
  const card = page.getByRole("article").filter({ hasText: reference });
  await expect(card).toContainText("RM 665");
  await card.getByRole("link", { name: "View on calendar" }).click();

  const grid = page.getByRole("table", { name: "Vehicle availability" });
  const cell = (id: string, date: string) => grid.locator(`tr[data-vehicle-id="${id}"] td[data-date="${date}"]`);
  await expect(cell("v1", trip.pickupDate)).toHaveAttribute("data-status", "free");
  await cell("v5", trip.pickupDate).getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(reference);
  await dialog.getByRole("button", { name: "Edit booking" }).click();
  await expect(dialog.getByLabel("Return date")).toHaveValue(trip.returnDate);
  await dialog.getByRole("button", { name: "+1 day", exact: true }).click();
  await expect(dialog.getByLabel("Return date")).toHaveValue(extended.returnDate);
  await dialog.getByRole("radio", { name: /Toyota Vios/ }).check();
  // Two days at RM 120 plus the existing child seat at RM 15 per day.
  await expect(dialog).toContainText("RM 270");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("heading", { name: "Booking updated" })).toBeVisible();
  const draft = await confirmationDraft(page, dialog, reference, "60120008888");
  expect(draft).toContain("Toyota Vios");
  expect(draft).not.toContain("Alphard");
  expect(draft).toContain(dayLabel(extended.returnDate));
  expect(draft).toMatch(/RM\s*270/);
  await dialog.getByRole("button", { name: "Close details" }).click();
  await expect(cell("v5", trip.pickupDate)).toHaveAttribute("data-status", "free");
  await expect(cell("v1", trip.pickupDate)).toHaveAttribute("data-status", "confirmed");
  await expect(cell("v1", extended.returnDate)).toHaveAttribute("data-status", "confirmed");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  // Check each day independently so a missing extension cannot pass on the initial hold.
  for (const pickupDate of [trip.pickupDate, trip.returnDate]) {
    await page.goto("/vehicles?" + tripQuery(withDuration({ ...trip, pickupDate }, 1)));
    await expect(page.getByRole("link", { name: "Toyota Alphard", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Toyota Vios", exact: true })).toHaveCount(0);
  }

  await page.goto("/request-status");
  await page.getByLabel("Request reference").fill(reference);
  await expect(page.getByLabel("Phone number")).toHaveCount(0);
  await page.getByRole("button", { name: "Check status" }).click();
  await showTrip(page, phone);
  const receipt = page.getByRole("article").filter({ hasText: reference });
  await expect(receipt.getByRole("heading", { name: "Confirmed", exact: true })).toBeVisible();
  await expect(receipt).toContainText("Toyota Vios");
  await expect(receipt).toContainText(dayLabel(extended.returnDate));
  await expect(receipt).toContainText("Child Seat");
  for (const amount of ["RM 240", "RM 30", "RM 270", "RM 300"]) {
    await expect(receipt.getByText(amount, { exact: true })).toBeVisible();
  }
});

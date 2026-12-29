import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { formatSen } from "../../src/lib/payments";
import { defaultTrip, malaysiaToday, withDuration, type Trip } from "../../src/lib/rental";
import { record } from "../qc/payment-entry";
import { openStaffPage, signIn } from "./staff-login";

const local = "http://127.0.0.1:3197";

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe(local);
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === local ? route.continue() : route.abort());
});

function futureTrip(daysAhead: number) {
  return defaultTrip(new Date(Date.now() + daysAhead * 86_400_000));
}

async function createBooking(page: Page, trip: Trip, vehicleId = "v3"): Promise<string> {
  await page.goto("/admin/login");
  await signIn(page);
  const created = await page.request.post("/admin/calendar/save", {
    headers: { Origin: local },
    data: {
      requestId: randomUUID(), vehicleId, revision: 0, addOnIds: [], source: "Phone",
      name: "Finance test renter", phone: "0120001112", trip,
    },
  });
  expect(created.status()).toBe(201);
  const { reference } = await created.json();
  await page.goto("/admin/payments?reference=" + reference);
  return reference;
}

test("signed-out users cannot read reports, payment slips or reminder drafts", async ({ page }) => {
  await page.goto("/admin/reports");
  await expect(page).toHaveURL("/admin/login");
  for (const path of [
    "/admin/reports/export?format=xlsx",
    "/admin/reports/export?format=pdf",
    "/admin/payments/slips?reference=GM-123456789ABC",
    "/admin/payments/reminder?reference=GM-123456789ABC",
  ]) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(401);
  }
});

test("a deposit flows into the live report, exports and the outstanding balance reminder", async ({ page }) => {
  const reference = await createBooking(page, futureTrip(350));
  const path = "/admin/payments/reminder?reference=" + reference;
  const previous = await page.request.get(path, { maxRedirects: 0 });
  expect(previous.status()).toBe(200);
  const { version } = await previous.json();
  await page.getByLabel("Payment type").selectOption("advance");
  await page.getByLabel("Amount (RM)").fill("48.75");
  const [saved] = await Promise.all([
    page.waitForResponse("**/admin/payments/record"),
    page.getByRole("button", { name: "Record payment" }).click(),
  ]);
  expect(saved.ok()).toBe(true);
  const { detail } = await saved.json();
  const { balance, total } = detail.booking.summary;
  expect(balance).toBe(total - 4875);
  await expect(page.getByRole("status").filter({ hasText: "Payment recorded." })).toBeVisible();
  const stale = await page.request.get(path + "&version=" + version, { maxRedirects: 0 });
  expect(stale.status()).toBe(409);

  await page.getByRole("button", { name: "Remind via WhatsApp", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Balance reminder" });
  await expect(dialog).toContainText(reference);
  await expect(dialog).toContainText(formatSen(balance));
  const link = dialog.getByRole("link", { name: "Open WhatsApp" });
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^\/admin\/payments\/reminder\?reference=GM-[A-F0-9]{12}&version=[a-f0-9]{64}$/);
  // Inspect the local redirect only. Never open WhatsApp or send a message.
  const draft = await page.request.get(href!, { maxRedirects: 0 });
  expect(draft.status()).toBe(302);
  const destination = new URL(draft.headers().location);
  expect(destination.origin + destination.pathname).toBe("https://wa.me/60120001112");
  expect(destination.searchParams.get("text")).toContain(formatSen(balance));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await openStaffPage(page, "Reports");
  await expect(page.getByRole("heading", { name: "Reports", level: 1 })).toBeVisible();
  const report = page.getByRole("region", { name: "Report details" });
  await expect(report).toContainText(reference);
  await expect(report).toContainText("48.75");
  await expect(report.getByRole("button", { name: "By car", exact: true })).toBeVisible();
  const today = malaysiaToday();
  for (const [format, group, magic] of [["xlsx", "day", "PK"], ["pdf", "month", "%PDF"]]) {
    const query = new URLSearchParams({ format, group, from: today, to: today });
    const response = await page.request.get("/admin/reports/export?" + query, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["content-disposition"]).toContain("attachment");
    expect(response.headers()["content-disposition"]).toContain("." + format);
    expect((await response.body()).subarray(0, magic.length).toString()).toBe(magic);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(report).toContainText(reference);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("a private slip can be reviewed and removed without recording a transfer", async ({ page }) => {
  const reference = await createBooking(page, futureTrip(355));
  const paymentHistory = page.getByRole("region", { name: "Payment history", exact: true });
  const toggle = page.getByRole("button", { name: "Payment slips", exact: true });
  await toggle.click();
  await page.getByLabel("Choose slip image").setInputFiles({
    name: "test-slip.png", mimeType: "image/png",
    buffer: await sharp({ create: { width: 420, height: 600, channels: 3, background: "#102e26" } }).png().toBuffer(),
  });
  await page.getByLabel("Transfer reference (optional)").fill("TEST-SLIP-42");
  await page.getByRole("button", { name: "Upload slip", exact: true }).click();
  const view = page.getByRole("link", { name: "View slip" });
  await expect(view).toBeVisible();
  await page.reload();
  await toggle.click();
  await expect(view).toBeVisible();
  await expect(page.getByRole("main")).toContainText("TEST-SLIP-42");
  const href = await view.getAttribute("href");
  expect(href).toMatch(/^\/admin\/payments\/slips\?/);
  expect(new URL(href!, local).searchParams.get("reference")).toBe(reference);
  const image = await page.request.get(href!, { maxRedirects: 0 });
  expect(image.status()).toBe(200);
  expect(image.headers()["cache-control"]).toContain("no-store");
  expect(image.headers()["content-type"]).toMatch(/^image\//);
  await expect(paymentHistory.getByRole("listitem")).toHaveCount(0);

  await page.getByRole("button", { name: "Delete slip", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete slip", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Slip deleted." })).toBeVisible();
  await expect(view).toHaveCount(0);
  expect((await page.request.get(href!, { maxRedirects: 0 })).status()).toBe(404);
  await expect(paymentHistory.getByRole("listitem")).toHaveCount(0);
});

test("confirmed rentals within 24 hours keep their balances and cannot be cancelled", async ({ page }) => {
  // Pick an open airport slot 2–19 hours ahead, even if the test runner is outside Sabah.
  const now = new Date();
  const tomorrow = defaultTrip(now);
  const today = malaysiaToday(now);
  const pickup = now.getTime() < Date.parse(today + "T17:00:00+08:00")
    ? { ...tomorrow, pickupDate: today, pickupTime: "19:00" }
    : tomorrow;
  const reference = await createBooking(page, withDuration(pickup, 1), "v7");
  await record(page, "advance", 100);
  await record(page, "security", 300);

  await page.goto("/admin/bookings?reference=" + reference);
  const card = page.getByRole("article").filter({ hasText: reference });
  await expect(card.getByText("confirmed", { exact: true })).toBeVisible();
  await expect(card.getByText(/Cancellation closed/)).toBeVisible();
  await expect(card.getByText("Manage booking", { exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Cancel booking", includeHidden: true })).toHaveCount(0);
  const totals = card.getByRole("region", { name: "Payments", exact: true });
  const amount = (label: string) => totals.getByText(label, { exact: true }).locator("..");
  await expect(amount("Rental paid")).toContainText("RM 100.00");
  await expect(amount("Rental balance")).toContainText("RM 450.00");
  await expect(amount("Security held")).toContainText("RM 300.00");
  await expect(totals).not.toContainText("Security to return");
});

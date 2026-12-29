import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { defaultTrip, withDuration } from "../../src/lib/rental";
import { signIn } from "../e2e/staff-login";
import { customerFields } from "../request-fields";

// This test deliberately changes a fleet rate. Keep it after the standard-price journey.
test("shorter trip, international phone lookup, Korean invoice and unposted slip after cancellation", async ({
  page: staff, browser, baseURL,
}) => {
  const origin = "http://127.0.0.1:3197";
  expect(baseURL).toBe(origin);
  const guest = await browser.newContext({
    baseURL, viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, serviceWorkers: "block",
  });
  try {
    for (const ctx of [guest, staff.context()]) {
      await ctx.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.endsWith("/whatsapp/send") ? route.continue() : route.abort();
      });
    }
    const customer = await guest.newPage();
    const trip = defaultTrip(new Date(Date.now() + 120 * 86_400_000));
    const response = await customer.request.post("/api/requests", {
      headers: { Origin: origin }, data: {
        ...customerFields, name: "김민준 한글", phone: "00 82 10 1234 5678", requestId: randomUUID(),
        trip, vehicleId: "v1", revision: 0,
      },
    });
    expect(response.status()).toBe(201);
    const { reference } = await response.json();
    await staff.goto("/admin/login");
    await signIn(staff);
    await staff.goto("/admin/vehicles/v1");
    const rate = staff.getByLabel("Daily rate (RM)");
    await expect(rate).toHaveValue("120");
    await rate.fill("180");
    await staff.getByRole("button", { name: "Save car" }).click();
    await expect(staff.getByRole("status").filter({ hasText: "Car saved." })).toBeVisible();

    await customer.goto("/request-status");
    await customer.getByLabel("Request reference").fill(reference);
    await customer.getByRole("button", { name: "Check status" }).tap();
    await customer.getByRole("button", { name: "Edit trip", exact: true }).tap();
    await customer.getByLabel("Phone number").fill("+82 10 1234 5678");
    await customer.getByRole("button", { name: "Continue", exact: true }).tap();
    await customer.getByLabel("Drop-off date", { exact: true }).fill(withDuration(trip, 1).returnDate);
    await customer.getByRole("button", { name: "Review changes" }).tap();
    await expect(customer.getByRole("main")).toContainText("RM 180");
    await customer.getByRole("checkbox", { name: /I agree to the rental terms/ }).check();
    await customer.getByRole("button", { name: "Save changes" }).tap();
    await expect(customer.getByText("Trip updated. Your request is still pending.")).toBeVisible();
    await expect(customer.locator(".rental-ticket .totals .total")).toContainText("RM 180");
    await expect.poll(() => customer.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

    const bookingPath = "/admin/bookings?reference=" + reference;
    await staff.goto(bookingPath);
    const card = staff.getByRole("article").filter({ hasText: reference });
    await expect(card).toContainText("RM 180");
    await card.getByRole("button", { name: "Confirm", exact: true }).click();
    await card.getByRole("link", { name: "Manage payments" }).click();
    await expect(staff.getByText(/Customers can download this in Track request/)).toBeVisible();
    const invoice = await customer.request.post("/api/requests/document", {
      headers: { Origin: origin }, data: { reference, phone: "+821012345678", type: "invoice" },
    });
    expect(invoice.status()).toBe(200);
    expect((await invoice.body()).subarray(0, 5).toString()).toBe("%PDF-");

    const toggle = staff.getByRole("button", { name: "Payment slips", exact: true });
    await toggle.click();
    await staff.getByLabel("Choose slip image").setInputFiles({
      name: "transfer.png", mimeType: "image/png",
      buffer: await sharp({ create: { width: 150, height: 240, channels: 3, background: "#e2fcee" } }).png().toBuffer(),
    });
    await staff.getByRole("button", { name: "Upload slip", exact: true }).click();
    const view = staff.getByRole("link", { name: "View slip" });
    await expect(view).toBeVisible();
    await staff.goto(bookingPath);
    await card.getByText("Manage booking", { exact: true }).click();
    await expect(card.getByText(/No money is transferred automatically/)).toBeVisible();
    await card.getByRole("button", { name: "Cancel booking" }).click();
    await expect(card).toContainText("cancelled");
    await expect(card.getByRole("link", { name: "Manage payments" })).toBeVisible();
    await staff.goto("/admin/payments");
    await staff.getByRole("link").filter({ hasText: reference }).click();
    await toggle.click();
    await expect(view).toBeVisible();
    await expect(staff.getByRole("region", { name: "Payment history" }).getByRole("listitem")).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

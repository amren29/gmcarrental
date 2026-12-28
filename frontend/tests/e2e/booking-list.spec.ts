import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { dayLabel, timeLabel } from "../../src/lib/format-trip";
import { defaultTrip } from "../../src/lib/rental";
import { customerFields } from "../request-fields";
import { signIn } from "./staff-login";

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: "reduce" });

test("rental requests start compact and open by keyboard, touch or reference", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const trip = defaultTrip(new Date(Date.now() + 340 * 86_400_000));
  async function addRequest(name: string): Promise<string> {
    const response = await page.request.post("/api/requests", {
      headers: { Origin: baseURL! },
      data: {
        requestId: randomUUID(), name, phone: "0120002970", vehicleId: "v1",
        trip, revision: 0, ...customerFields,
      },
    });
    expect(response.status()).toBe(201);
    return (await response.json()).reference;
  }

  const first = await addRequest("First Test Customer");
  const name = "Second Test Customer With A Long Name";
  const reference = await addRequest(name);
  await page.goto("/admin/login");
  await signIn(page);
  const row = (id: string) => page.getByRole("article").filter({ hasText: id }).locator("details.request-row");
  const selected = row(reference);
  const summary = selected.locator(":scope > summary");
  const confirm = selected.getByRole("button", { name: "Confirm", exact: true });
  await expect(row(first)).toHaveJSProperty("open", false);
  await expect(selected).toHaveJSProperty("open", false);
  await expect(summary).toBeVisible();
  for (const value of [name, reference, "Toyota Vios", "pending", dayLabel(trip.pickupDate),
    dayLabel(trip.returnDate), timeLabel(trip.pickupTime), "RM 360"]) {
    await expect(summary).toContainText(value);
  }
  await expect(confirm).toBeHidden();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(confirm).toBeVisible();
  await expect(selected.getByRole("button", { name: "Decline", exact: true })).toBeVisible();
  await expect(row(first)).toHaveJSProperty("open", false);
  await summary.press("Space");
  await expect(confirm).toBeHidden();

  await page.setViewportSize({ width: 360, height: 800 });
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await fits();
  await summary.tap();
  await expect(confirm).toBeVisible();
  await fits();
  await summary.tap();
  await expect(confirm).toBeHidden();

  await page.getByLabel("Booking reference", { exact: true }).fill("Second Test Customer");
  await page.getByRole("button", { name: "Find request" }).tap();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(selected).toHaveJSProperty("open", false);
  await page.getByRole("link", { name: "Pending", exact: true }).tap();
  await expect(page.getByLabel("Booking reference", { exact: true })).toHaveValue("Second Test Customer");
  await expect(row(first)).toHaveCount(0);
  await page.goto("/admin/bookings?reference=" + reference);
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(selected).toHaveJSProperty("open", true);
  await expect(confirm).toBeVisible();
  await fits();
});

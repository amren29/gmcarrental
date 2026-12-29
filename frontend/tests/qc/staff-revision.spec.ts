import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { defaultTrip } from "../../src/lib/rental";
import { customerFields } from "../request-fields";
import { signIn } from "../e2e/staff-login";

test("a filtered confirmation keeps shortcuts and stale checkout cannot attach readings to a different car", async ({ page, baseURL }) => {
  const origin = "http://127.0.0.1:3197";
  expect(baseURL).toBe(origin);
  await page.context().route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const trip = defaultTrip(new Date(Date.now() + 310 * 86_400_000));
  const headers = { Origin: origin };
  const response = await page.request.post("/api/requests", {
    headers, data: {
      requestId: randomUUID(), name: "Staff handover test", phone: "0120009870",
      trip, vehicleId: "v3", revision: 0, ...customerFields,
    },
  });
  expect(response.status()).toBe(201);
  const { reference } = await response.json();
  await page.goto("/admin/login");
  await signIn(page);
  await page.goto("/admin/bookings?status=pending&reference=" + reference);
  const card = page.getByRole("article").filter({ hasText: reference });
  await card.getByRole("button", { name: "Confirm", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: "Status updated." });
  await expect(notice.getByRole("button", { name: "Send via WhatsApp" })).toBeVisible();
  await expect(notice.getByRole("link", { name: "Manage payments" })).toBeVisible();
  await expect(page).toHaveURL(/status=pending/);
  await notice.getByRole("link", { name: "Open " + reference }).click();

  await card.getByText("Check out", { exact: true }).click();
  await expect(card).toContainText("Fleet ID V3");
  await expect(card).toContainText("Security deposit due");
  await card.getByLabel("Odometer (km)").fill("43210");
  await card.getByLabel("Fuel (%)").fill("66");
  await card.getByLabel("I confirm this early pick-up").check();
  await card.getByLabel("Override payment requirement").check();
  await card.getByLabel("Override reason").fill("Test the stale handover after a vehicle swap.");

  // A second staff tab saves a car swap while the first still shows the Myvi.
  const calendar = await page.context().newPage();
  const path = "/admin/calendar/edit";
  const { booking } = await (await calendar.request.get(path + "?reference=" + reference)).json();
  const swap = await calendar.request.post(path, {
    headers, data: { action: "save", reference, version: booking.version, vehicleId: "v1", revision: 0, trip },
  });
  expect(swap.status()).toBe(200);
  await card.getByRole("button", { name: "Record pick-up" }).click();
  await expect(page.getByText(/Nothing saved/)).toBeVisible();
  await expect(card).toContainText("Toyota Vios");
  await expect(card).toContainText("confirmed");
  await expect(card).not.toContainText("43,210 km");
  await card.getByText("Check out", { exact: true }).click();
  await expect(card.getByLabel("Odometer (km)")).toHaveValue("");
});

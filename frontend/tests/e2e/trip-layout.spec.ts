import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { defaultTrip, tripQuery } from "../../src/lib/rental";
import { signIn } from "./staff-login";

test.use({ viewport: { width: 1356, height: 590 }, reducedMotion: "reduce" });

for (const booked of [false, true]) {
  test(`change search leaves the ${booked ? "booked" : "available"} car summary`, async ({ page, baseURL }) => {
    expect(baseURL).toBe("http://127.0.0.1:3197");
    const trip = defaultTrip(new Date(Date.now() + (booked ? 245 : 235) * 86_400_000));
    if (booked) {
      await page.goto("/admin/login");
      await signIn(page);
      await expect(page).toHaveURL("/admin/bookings");
      const saved = await page.request.post("/admin/calendar/save", {
        headers: { Origin: baseURL! },
        data: {
          requestId: randomUUID(), vehicleId: "v1", revision: 0, trip, addOnIds: [],
          source: "Phone", name: "Layout test", phone: "0120001234",
        },
      });
      expect(saved.status()).toBe(201);
    }

    await page.goto("/vehicles/v1?" + tripQuery(trip));
    const summary = page.locator(".review-side .summary");
    if (booked) await expect(summary.getByRole("alert")).toContainText("booked for those dates");
    else await expect(summary.getByRole("link", { name: "Request this car" })).toBeVisible();

    await expect(page.getByRole("heading", { name: "Edit your trip" })).toHaveCount(0);
    await expect(page.getByLabel("Drop-off time")).toHaveCount(0);
    await summary.getByRole("link", { name: "Change search" }).click();
    await expect(page).toHaveURL("/vehicles?" + tripQuery(trip));
    await expect(page.getByLabel("Pick-up date")).toHaveValue(trip.pickupDate);
    await expect(page.getByLabel("Drop-off date")).toHaveValue(trip.returnDate);
    await page.getByLabel("Drop-off time").selectOption("11:00");
    await page.getByRole("button", { name: "Search cars" }).click();
    await expect(page).toHaveURL(/returnTime=11%3A00/);
    await expect(page.getByLabel("Drop-off time")).toHaveValue("11:00");
  });
}

test("an invalid trip links back to the search form without offering a booking", async ({ page }) => {
  const trip = defaultTrip();
  const query = tripQuery({ ...trip, returnDate: trip.pickupDate });
  await page.goto("/vehicles/v1?" + query);
  await expect(page.locator(".summary").getByRole("alert")).toContainText("Return must be after pickup");
  await expect(page.getByRole("link", { name: "Request this car" })).toHaveCount(0);
  await page.getByRole("link", { name: "Change search" }).click();
  await expect(page).toHaveURL("/vehicles?" + query);
  await expect(page.getByLabel("Drop-off date")).toHaveValue(trip.pickupDate);
});

import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { defaultTrip, tripQuery } from "../../src/lib/rental";
import { signIn } from "./staff-login";

test.use({ viewport: { width: 1356, height: 590 }, reducedMotion: "reduce" });

for (const booked of [false, true]) {
  test(`trip editor stays clear of the ${booked ? "booked" : "available"} car summary`, async ({ page, baseURL }) => {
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

    // Reproduce scrolling partway down, with the full editor at the screen bottom.
    const editor = page.locator("#edit-trip");
    await editor.evaluate(element => element.scrollIntoView({ block: "end", behavior: "instant" }));
    const card = await summary.boundingBox();
    const form = await editor.boundingBox();
    expect(card!.y + card!.height).toBeLessThanOrEqual(form!.y);

    await editor.getByLabel("Drop-off time").selectOption("11:00");
    await editor.getByRole("button", { name: "Update trip" }).click();
    await expect(page).toHaveURL(/returnTime=11%3A00/);
  });
}

import { expect, test } from "@playwright/test";
import { defaultTrip } from "../../src/lib/rental";
import { signIn } from "../e2e/staff-login";

const origin = "http://127.0.0.1:3197";
const scenes = new Map([
  ["v6", "/sabah-x50.png"],
  ["v2", "/sabah-drive.png"],
  ["v1", "/sabah-toyota-vios.png"],
  ["v3", "/sabah-perodua-myvi.png"],
  ["v4", "/sabah-bmw-5-series.png"],
]);

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe(origin);
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
});

for (const { device, viewport } of [
  { device: "desktop", viewport: { width: 1440, height: 960 } },
  { device: "mobile", viewport: { width: 390, height: 844 } },
]) {
  test.describe(device, () => {
    const mobile = device === "mobile";
    test.use({ viewport, isMobile: mobile, hasTouch: mobile });

    test("five distinct scenic images match the featured cars", async ({ page }) => {
      await page.goto("/");
      const link = page.locator(".featured-model a");
      const next = page.getByRole("button", { name: "Next featured car" });
      const active = page.locator(".hero-scene img.visible");
      const currentLink = () => link.evaluate((anchor: HTMLAnchorElement) => anchor.href);
      const first = await currentLink();
      const seen = new Set<string>();
      for (let index = 0; index < scenes.size; index++) {
        const href = await currentLink();
        const vehicle = new URL(href).pathname.split("/").pop() ?? "";
        expect(scenes.has(vehicle), href).toBe(true);
        await expect(active).toHaveCount(1);
        await expect(active).toBeInViewport();
        await expect(active).toHaveCSS("opacity", "1");
        await expect.poll(() => active.evaluate((image: HTMLImageElement) =>
          image.complete && image.naturalWidth > image.naturalHeight && image.naturalHeight > 0
        ), { timeout: 15_000 }).toBe(true);
        const source = new URL(await active.evaluate((image: HTMLImageElement) => image.currentSrc));
        expect(source.pathname).toBe("/_next/image");
        expect(source.searchParams.get("url")).toBe(scenes.get(vehicle));
        seen.add(vehicle);
        if (mobile) await next.tap();
        else await next.click();
        await expect.poll(currentLink).not.toBe(href);
      }
      expect(seen.size).toBe(scenes.size);
      await expect.poll(currentLink).toBe(first);
    });
  });
}

test("manual booking adds the outside fee automatically for Kota Kinabalu", async ({ page }) => {
  const trip = defaultTrip(new Date(Date.now() + 240 * 86_400_000));
  await page.goto("/admin/login");
  await signIn(page);
  await page.goto("/admin/calendar/new?vehicleId=v1&date=" + trip.pickupDate);
  await expect(page.getByRole("radio", { name: /Toyota Vios/ })).toBeChecked();
  await page.getByLabel("Drop-off date").fill(trip.returnDate);
  const destination = page.getByLabel(/^Destination/);
  const outside = page.getByRole("checkbox", { name: "Travel outside Sandakan" });
  const totals = page.locator(".booking-review .totals");
  const fee = totals.locator("div").filter({ hasText: "Outside Sandakan" });
  const total = totals.locator(".total dd");

  await destination.fill("Sandakan");
  await expect(outside).not.toBeChecked();
  await expect(outside).toBeEnabled();
  await expect(total).toHaveText("RM 360");
  await expect(fee).toHaveCount(0);

  await destination.fill("Kota Kinabalu");
  await expect(outside).toBeChecked();
  await expect(outside).toBeDisabled();
  await expect(fee).toContainText("Outside Sandakan · 3 days");
  await expect(fee.locator("dd")).toHaveText("RM 150");
  await expect(total).toHaveText("RM 510");
});

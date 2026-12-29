import { expect, test, type Locator } from "@playwright/test";
import { submitLogin } from "../e2e/staff-login";

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

async function expectPicker(field: Locator, open: boolean) {
  await expect.poll(() => field.evaluate(element => element.matches(":open"))).toBe(open);
}

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1440, height: 960 }]) {
  const mobile = viewport.width < 700;
  test.describe("menu at " + viewport.width + "px", () => {
    test.use({
      isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce",
      viewport,
    });

    test("a visible location row changes pickup and the time picker respects branch hours", async ({ page }) => {
      await page.goto("/");
      const place = page.getByRole("combobox", { name: "Pick-up location", exact: true });
      const time = page.getByRole("combobox", { name: "Pick-up time", exact: true });
      const disabledAt = (value: string) => time.locator(`option[value="${value}"]`)
        .evaluate((option: HTMLOptionElement) => option.disabled);
      await expect(place).toHaveValue("5");
      await expect(place).toHaveCSS("appearance", "base-select");
      await expect.poll(() => disabledAt("07:30")).toBe(false);
      if (mobile) await place.tap();
      else await place.click();
      await expectPicker(place, true);

      // Use the actual row hit area so clipping or an overlay cannot be
      // masked by setting the underlying select value programmatically.
      const city = place.locator('option[value="9"]');
      await expect(city).toHaveAttribute("data-detail", "8:00 am – 8:00 pm");
      await expect(city).toBeInViewport({ ratio: 0.99 });
      await expect(place.locator("option[data-stop]").last()).toBeInViewport({ ratio: 0.99 });
      const box = await city.boundingBox();
      if (!box) throw new Error("Missing pickup location row");
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      if (mobile) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      await expectPicker(place, false);
      await expect(place).toHaveValue("9");
      await expect(page.locator(".pick-up .rental-value")).toContainText("Sandakan City Centre");

      await expect.poll(() => disabledAt("07:30")).toBe(true);
      await expect.poll(() => disabledAt("08:00")).toBe(false);
      await expect(time).toHaveCSS("appearance", "base-select");
      if (mobile) await time.tap();
      else await time.click();
      await expectPicker(time, true);
      await page.keyboard.press("Escape");
      await expectPicker(time, false);
      await expect(time).toHaveValue("10:00");
    });
  });
}

test("staff can change the collection period by keyboard", async ({ page }) => {
  await page.goto("/admin/login");
  await submitLogin(page);
  await expect(page).toHaveURL("/admin/dashboard");
  const period = page.getByRole("combobox", { name: "Collection period", exact: true });
  await expect(period).toHaveCSS("appearance", "base-select");
  await expect(period).toHaveValue("7");
  await period.press("Space");
  await expectPicker(period, true);
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expectPicker(period, false);
  await expect(period).toHaveValue("30");
});

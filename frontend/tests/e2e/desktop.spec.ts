import { expect, test } from "@playwright/test";
import { defaultTrip, withDuration } from "../../src/lib/rental";

test.use({ viewport: { width: 1440, height: 960 } });

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

test("weekly and monthly rates open the matching dates and estimate", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Next featured car" }).click();
  await expect(page.getByRole("link", { name: /Honda CR-V/ })).toBeVisible();
  await page.getByRole("button", { name: "Weekly" }).click();
  const vios = page.getByRole("article").filter({ hasText: "Toyota Vios" });
  await expect(vios).toContainText("RM 700 / week");
  await page.getByRole("button", { name: "Monthly" }).click();
  await expect(vios).toContainText("RM 2,400 / month");
  await vios.getByRole("link", { name: "Toyota Vios" }).click();
  await expect(page.getByText("Rental · 30 days")).toBeVisible();
  await expect(page.getByText("Estimated total").locator("..")).toContainText("RM 2,400");
  expect(new URL(page.url()).searchParams.get("returnDate")).toEqual(withDuration(defaultTrip(), 30).returnDate);
});

test("compare cars, edit dates and refuse to quote stale trip details", async ({ page }) => {
  await page.goto("/vehicles");
  for (const model of ["Toyota Vios", "Proton X50", "Honda CR-V"]) {
    await page.getByRole("checkbox", { name: "Compare " + model }).check();
  }
  await expect(page.getByRole("checkbox", { name: "Compare Toyota Hilux" })).toBeDisabled();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const comparison = page.getByRole("dialog");
  await expect(comparison).toContainText("Separate deposit");
  await expect(comparison).toContainText("3 days total");
  await expect(comparison).toContainText("RM 480");
  await comparison.getByRole("button", { name: "Close comparison" }).click();
  await page.getByLabel("Pick-up time").selectOption("12:00");
  const link = page.getByRole("link", { name: "Toyota Vios", exact: true });
  await expect(link).not.toBeVisible();
  await page.getByRole("button", { name: "Undo changes" }).click();
  await link.click();
  await expect(page.getByRole("link", { name: "Request this car" })).toBeVisible();
  await page.getByLabel("Drop-off time").selectOption("11:00");
  await expect(page.getByRole("link", { name: "Request this car" })).toHaveCount(0);
  await page.getByRole("button", { name: "Update trip" }).click();
  await expect(page.getByText("Rental · 4 days")).toBeVisible();
  await page.getByRole("link", { name: "Request this car" }).click();
  await page.getByLabel("Full name").fill("Example Renter");
  await page.getByRole("checkbox", { name: "Child Seat" }).check();
  await page.getByRole("link", { name: "Edit trip" }).click();
  await page.getByLabel("Drop-off time").selectOption("10:00");
  await page.getByRole("button", { name: "Update trip" }).click();
  await expect(page.getByText("Rental · 3 days")).toBeVisible();
  await page.getByRole("link", { name: "Request this car" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Example Renter");
  await expect(page.getByRole("checkbox", { name: "Child Seat" })).toBeChecked();
  await expect(page.locator(".totals .total")).toContainText("RM 405");
});

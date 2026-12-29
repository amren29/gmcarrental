import { fillTrip } from "./customer-request";
import { expect, test } from "@playwright/test";
import { defaultTrip, withDuration, tripQuery } from "../../src/lib/rental";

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

test("change search dates and keep the customer draft when returning to a car", async ({ page }) => {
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
  await expect(page.getByRole("link", { name: "Edit trip" })).toHaveCount(0);
  await page.getByRole("link", { name: "Change search" }).click();
  await page.getByLabel("Drop-off time").selectOption("11:00");
  await expect(link).not.toBeVisible();
  await page.getByRole("button", { name: "Search cars" }).click();
  await link.click();
  await expect(page.getByText("Rental · 4 days")).toBeVisible();
  await page.getByRole("link", { name: "Request this car" }).click();
  await page.getByLabel("Full name").fill("Example Renter");
  await fillTrip(page, true);
  await expect(page.getByRole("link", { name: "Edit trip" })).toHaveCount(0);
  await page.getByRole("link", { name: "Change search" }).click();
  await expect(page.getByLabel("Drop-off time")).toHaveValue("11:00");
  await page.getByLabel("Drop-off time").selectOption("10:00");
  await page.getByRole("button", { name: "Search cars" }).click();
  await link.click();
  await expect(page.getByText("Rental · 3 days")).toBeVisible();
  await page.getByRole("link", { name: "Request this car" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Example Renter");
  await expect(page.getByLabel("Destination", { exact: true })).toHaveValue("Lahad Datu");
  await expect(page.getByLabel("Rental purpose", { exact: true })).toHaveValue("Family visit");
  await expect(page.getByRole("radio", { name: "Outside Sandakan" })).toBeChecked();
  await expect(page.locator(".totals .total")).toContainText("RM 510");
});

test("a known outside destination automatically adds the surcharge for every rental day", async ({ page }) => {
  await page.goto("/booking/v1?" + tripQuery(defaultTrip()));
  await fillTrip(page);
  const local = page.getByRole("radio", { name: "Sandakan", exact: true });
  await expect(local).toBeChecked();
  await expect(page.locator(".totals .total")).toContainText("RM 360");
  await page.getByLabel("Destination", { exact: true }).fill("Kota Kinabalu");
  await expect(page.getByRole("radio", { name: "Outside Sandakan" })).toBeChecked();
  await expect(local).toBeDisabled();
  await expect(page.locator(".totals .total")).toContainText("RM 510");
});

test("a one-day trip outside Sandakan cannot reach the terms dialog", async ({ page }) => {
  await page.goto("/booking/v1?" + tripQuery(withDuration(defaultTrip(), 1)));
  await page.getByLabel("Full name").fill("Test Renter");
  await page.getByLabel("Phone number").fill("0120003333");
  await fillTrip(page, true);
  const review = page.getByRole("button", { name: "Review request" });
  await expect(review).toBeDisabled();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("at least two days");
  const local = page.getByRole("radio", { name: "Sandakan", exact: true });
  await expect(local).toBeDisabled();
  await page.getByLabel("Destination", { exact: true }).fill("Sandakan");
  await expect(local).toBeEnabled();
  await local.check();
  await expect(review).toBeEnabled();
  await expect(page.locator(".totals .total")).toContainText("RM 120");
  await page.getByLabel("Email", { exact: true }).fill("");
  await review.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
});

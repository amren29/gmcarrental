import { expect, type Page } from "@playwright/test";
import { customerFields } from "../request-fields";

export async function fillTrip(page: Page, outside = false) {
  await page.getByLabel("Email", { exact: true }).fill(customerFields.email);
  await page.getByLabel("Destination", { exact: true }).fill(outside ? "Lahad Datu" : customerFields.destination);
  await page.getByLabel("Rental purpose", { exact: true }).fill(customerFields.purpose);
  await page.getByRole("radio", { name: outside ? "Outside Sandakan" : "Sandakan", exact: true }).check();
}

export async function reviewRequest(page: Page) {
  await page.getByRole("button", { name: "Review request" }).click();
  const review = page.getByRole("dialog", { name: "Review your request" });
  await expect(review).toBeVisible();
  await expect(review).toContainText("24 hours of pickup");
  await expect(review.getByRole("button", { name: "Send request" })).toBeDisabled();
  await review.getByRole("checkbox", { name: /I agree to the rental terms/ }).check();
}

export async function showTrip(page: Page, phone: string) {
  await page.getByRole("button", { name: "View trip details" }).click();
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Show trip" }).click();
}

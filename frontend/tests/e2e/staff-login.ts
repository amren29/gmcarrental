import { expect, type Page } from "@playwright/test";

// Submit in place so rejected credentials and protected-page redirects can be tested independently.
export async function submitLogin(page: Page, username = "superadmin", password = process.env.GM_E2E_PASSWORD!) {
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

export async function openStaffPage(page: Page, name: string) {
  const link = { name, exact: true };
  if ((page.viewportSize()?.width ?? 1280) < 1100) {
    await page.getByRole("button", { name: "Open navigation", exact: true }).tap();
    const drawer = page.getByRole("dialog");
    await drawer.getByRole("link", link).tap();
    await expect(drawer).toBeHidden();
  } else {
    await page.getByRole("navigation", { name: "Staff", exact: true }).getByRole("link", link).click();
  }
}

// Existing operational flows start in Rental requests. Use the real dashboard navigation to reach it.
export async function signIn(page: Page, username?: string, password?: string) {
  await submitLogin(page, username, password);
  await expect(page).toHaveURL("/admin/dashboard");
  await openStaffPage(page, "Rental requests");
  await expect(page).toHaveURL("/admin/bookings");
}

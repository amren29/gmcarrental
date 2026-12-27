import type { Page } from "@playwright/test";

// Submit the login form in place so tests can also exercise protected-page redirects.
export async function signIn(page: Page, username = "superadmin", password = process.env.GM_E2E_PASSWORD!) {
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

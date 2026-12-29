import { randomBytes } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn, submitLogin } from "./staff-login";

const users = "/admin/users";
const login = /\/admin\/login(?:\?|$)/;
const password = () => randomBytes(24).toString("base64url");

async function setNewPassword(form: Locator, value: string) {
  await form.getByLabel("New password", { exact: true }).fill(value);
  await form.getByLabel("Confirm new password", { exact: true }).fill(value);
}

async function expectSignedOut(page: Page) {
  await page.goto(users);
  await expect(page).toHaveURL(login);
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
}

async function expectRejected(page: Page, username: string, value: string) {
  await submitLogin(page, username, value);
  await expect(page).toHaveURL(/\/admin\/login\?error=invalid/);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
}

test("admin controls a staff account while staff can change only their own password", async ({
  page: admin, browser, baseURL,
}) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  const employee = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    for (const context of [admin.context(), employee]) {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    }
    const staff = await employee.newPage();
    const username = "desk" + randomBytes(5).toString("hex");
    const initial = password(), personal = password(), reset = password();

    await expectSignedOut(admin);
    await admin.goto("/admin/locations");
    await expect(admin).toHaveURL(login);
    await signIn(admin);
    await expect(admin.getByRole("link", { name: "Locations", exact: true })).toBeVisible();
    await admin.getByRole("link", { name: "Staff accounts", exact: true }).click();
    await expect(admin.getByRole("heading", { name: "Staff accounts" })).toBeVisible();
    await admin.locator("summary").filter({ hasText: "Create user" }).click();
    const create = admin.getByRole("form", { name: "Create user" });
    await create.getByLabel("Full name", { exact: true }).fill("Test " + username);
    await create.getByLabel("Username", { exact: true }).fill(username);
    await create.getByRole("combobox", { name: "Role", exact: true }).selectOption("staff");
    await setNewPassword(create, initial);
    await create.getByRole("button", { name: "Create user" }).click();
    const account = admin.getByRole("article", { name: username, exact: true });
    await expect(account).toContainText("Test " + username);
    await account.locator("summary").filter({ hasText: "Edit account" }).click();
    const edit = account.getByRole("form", { name: "Edit account" });
    await edit.getByLabel("Full name", { exact: true }).fill("Updated " + username);
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect(account).toContainText("Updated " + username);

    await expectSignedOut(staff);
    await signIn(staff, username, initial);
    await expect(staff).toHaveURL(/\/admin\/bookings/);
    await expect(staff.getByRole("link", { name: "Locations", exact: true })).toHaveCount(0);
    await expect(staff.getByRole("link", { name: "Reports", exact: true })).toHaveCount(0);
    const nav = staff.getByRole("navigation", { name: "Staff", exact: true });
    await expect(nav.getByRole("link", { name: "Staff accounts", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "My account", exact: true })).toHaveAttribute("href", users);
    await expect(nav.getByRole("link", { name: "Cars", exact: true })).toHaveAttribute("href", "/admin/vehicles");
    await staff.goto("/admin/reports");
    await expect(staff).toHaveURL("/admin/payments");
    for (const format of ["pdf", "xlsx"]) {
      expect((await staff.request.get("/admin/reports/export?format=" + format, { maxRedirects: 0 })).status()).toBe(403);
    }
    await staff.goto("/admin/enquiries");
    await expect(staff.getByRole("heading", { name: "Messages", exact: true })).toBeVisible();
    await expect(staff.getByText("WhatsApp alerts", { exact: false })).toHaveCount(0);
    await expect(staff.locator("input[name=number]")).toHaveCount(0);
    await staff.goto("/admin/locations");
    await expect(staff).toHaveURL("/admin/payments");
    await expect(staff.getByLabel("WhatsApp number")).toHaveCount(0);
    await staff.goto("/admin/payments/setup");
    await expect(staff).toHaveURL("/admin/payments");
    await expect(staff.getByRole("link", { name: "Payment setup" })).toHaveCount(0);
    await expect(staff.getByLabel("Bank name")).toHaveCount(0);
    const save = await staff.request.post("/admin/payments/setup/save", {
      headers: { Origin: baseURL! }, maxRedirects: 0,
    });
    expect(save.status()).toBe(403);

    await staff.goto(users);
    await expect(staff.getByRole("heading", { name: "My account" })).toBeVisible();
    await expect(staff.getByRole("heading", { name: "Staff accounts" })).toHaveCount(0);
    await expect(staff.getByRole("article")).toHaveCount(0);
    await expect(staff.locator("summary").filter({ hasText: "Create user" })).toHaveCount(0);
    const change = staff.getByRole("form", { name: "Change my password" });
    await change.getByLabel("Current password", { exact: true }).fill(initial);
    await setNewPassword(change, personal);
    await change.getByRole("button", { name: "Change password" }).click();
    await expect(staff).toHaveURL(login);
    await expectRejected(staff, username, initial);
    await signIn(staff, username, personal);
    await expect(staff).toHaveURL(/\/admin\/bookings/);

    // Changing the password advanced the account revision in the other browser.
    await admin.reload();
    // The existing session must stop working immediately and stay revoked after re-enabling.
    await account.locator("summary").filter({ hasText: "Disable account" }).click();
    await account.getByRole("button", { name: "Confirm disable" }).click();
    await expect(account.locator("summary").filter({ hasText: "Enable account" })).toBeVisible();
    await expectSignedOut(staff);
    await expectRejected(staff, username, personal);
    await account.locator("summary").filter({ hasText: "Enable account" }).click();
    await account.getByRole("button", { name: "Confirm enable" }).click();
    await expect(account.locator("summary").filter({ hasText: "Disable account" })).toBeVisible();
    await expectSignedOut(staff);
    await signIn(staff, username, personal);
    await expect(staff).toHaveURL(/\/admin\/bookings/);

    await account.locator("summary").filter({ hasText: "Reset password" }).click();
    const recovery = account.getByRole("form", { name: "Reset password" });
    await setNewPassword(recovery, reset);
    await recovery.getByRole("button", { name: "Reset password" }).click();
    await expect(admin).toHaveURL(/[?&]notice=reset(?:&|$)/);
    await expectSignedOut(staff);
    await expectRejected(staff, username, personal);
    await signIn(staff, username, reset);
    await expect(staff).toHaveURL(/\/admin\/bookings/);
    await staff.getByRole("button", { name: "Sign out" }).click();
    await expect(staff).toHaveURL(login);
    await expectSignedOut(staff);
    await admin.reload();
    await expect(account).toBeVisible();
  } finally {
    await employee.close();
  }
});

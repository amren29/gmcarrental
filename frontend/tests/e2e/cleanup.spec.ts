import { customerFields } from "../request-fields";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { defaultTrip } from "../../src/lib/rental";
import { signIn } from "./staff-login";

const cleanup = "/admin/cleanup";
const deleteLink = (page: Page) => page.getByRole("link", { name: "Delete data", exact: true });

async function createAccount(owner: Page, role: "staff" | "admin") {
  const username = role + randomBytes(5).toString("hex");
  const password = randomBytes(24).toString("base64url");
  await owner.goto("/admin/users");
  await owner.locator("summary").filter({ hasText: "Create user" }).click();
  const form = owner.getByRole("form", { name: "Create user" });
  await form.getByLabel("Full name", { exact: true }).fill("Test " + username);
  await form.getByLabel("Username", { exact: true }).fill(username);
  await form.getByRole("combobox", { name: "Role" }).selectOption(role);
  await form.getByLabel("New password", { exact: true }).fill(password);
  await form.getByLabel("Confirm new password", { exact: true }).fill(password);
  await form.getByRole("button", { name: "Create user" }).click();
  await expect(owner.getByRole("article", { name: username, exact: true })).toBeVisible();
  return { username, password };
}

async function expectNoAccess(page: Page, account: { username: string; password: string }) {
  await page.goto("/admin/login");
  await signIn(page, account.username, account.password);
  await expect(page).toHaveURL("/admin/bookings");
  await expect(deleteLink(page)).toHaveCount(0);
  await page.goto(cleanup);
  await expect(page).toHaveURL("/admin/bookings");
  await expect(page.getByRole("button", { name: "Review deletion" })).toHaveCount(0);
}

test("only Super Admin can review, cancel and permanently delete a selected account", async ({
  page: owner, browser, baseURL,
}) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    for (const context of [owner.context(), other]) {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    }
    await owner.goto(cleanup);
    await expect(owner).toHaveURL("/admin/login");
    await signIn(owner);
    await expect(owner).toHaveURL("/admin/bookings");
    const retained = await createAccount(owner, "admin");
    const target = await createAccount(owner, "staff");

    const employee = await other.newPage();
    await expectNoAccess(employee, retained);
    await employee.getByRole("button", { name: "Sign out" }).click();
    await expect(employee).toHaveURL("/admin/login");
    await expectNoAccess(employee, target);

    await owner.setViewportSize({ width: 360, height: 800 });
    await owner.getByRole("button", { name: "Open navigation" }).click();
    await deleteLink(owner).click();
    await expect(owner).toHaveURL(cleanup);
    const row = (username: string) => owner.getByRole("checkbox", { name: new RegExp(username) });
    const review = owner.getByRole("button", { name: "Review deletion" });
    const confirm = owner.getByLabel("Type DELETE to confirm");
    const remove = owner.getByRole("button", { name: "Delete permanently" });
    await expect(row("superadmin")).toHaveCount(0);
    await expect(row(retained.username)).not.toBeChecked();
    await expect(review).toBeDisabled();
    await row(target.username).check();
    expect(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await review.click();
    await expect(remove).toBeDisabled();
    await confirm.fill("DELET");
    await expect(remove).toBeDisabled();
    await confirm.fill("DELETE");
    await expect(remove).toBeEnabled();
    expect(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await owner.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(review).toBeVisible();

    // Reload from the test database to ensure cancellation made no changes.
    await owner.goto(cleanup);
    await row(target.username).check();
    await review.click();
    await expect(confirm).toHaveValue("");
    await confirm.fill("DELETE");
    await remove.click();
    await expect(row(retained.username)).toBeVisible();
    await expect(row(target.username)).toHaveCount(0);

    await owner.goto("/admin/users");
    await expect(owner.getByRole("article", { name: "superadmin", exact: true })).toBeVisible();
    await expect(owner.getByRole("article", { name: retained.username, exact: true })).toBeVisible();
    await expect(owner.getByRole("article", { name: target.username, exact: true })).toHaveCount(0);
    await employee.goto("/admin/users");
    await expect(employee).toHaveURL("/admin/login");
  } finally {
    await other.close();
  }
});

test("a filtered bulk selection deletes only the reviewed requests and protects a linked car", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const prefix = "Sample " + randomBytes(5).toString("hex");
  const trip = defaultTrip(new Date(Date.now() + 41 * 86400000));
  for (const suffix of ["A", "B"]) {
    const result = await page.request.post("/api/requests", {
      headers: { Origin: baseURL! },
      data: {
        requestId: randomUUID(), name: prefix + suffix, phone: "0120001111", vehicleId: "v1",
        trip, revision: 0, ...customerFields,
      },
    });
    expect(result.status()).toBe(201);
  }
  await page.goto("/admin/login");
  await signIn(page);
  await expect(page).toHaveURL("/admin/bookings");
  await deleteLink(page).click();
  const fleet = page.getByRole("region", { name: "Fleet cars" });
  const car = fleet.getByRole("checkbox", { name: /Toyota Vios/ });
  await car.check();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("still has bookings");
  const review = page.getByRole("button", { name: "Review deletion" });
  await expect(review).toBeDisabled();
  await car.uncheck();
  await page.getByRole("searchbox").fill(prefix);
  await page.getByRole("button", { name: "Select matches" }).click();
  await expect(page.getByText("2 selected")).toBeVisible();
  await review.click();
  await expect(page.getByRole("listitem").filter({ hasText: prefix })).toHaveCount(2);
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByRole("status")).toContainText("Selected records deleted");
  await expect(page.getByText(prefix)).toHaveCount(0);
  await expect(car).not.toBeChecked();
});

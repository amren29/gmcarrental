import { customerFields } from "../request-fields";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { defaultTrip } from "../../src/lib/rental";
import { signIn } from "./staff-login";

const cleanup = "/admin/cleanup";
const bulkLink = (page: Page) => page.getByRole("link", { name: "Bulk delete", exact: true });
const deleteButton = (page: Page, reference: string) =>
  page.getByRole("button", { name: "Delete booking " + reference, exact: true });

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
  await expect(bulkLink(page)).toHaveCount(0);
  const remove = page.getByRole("button", { name: /^Delete (booking|user|car|block) / });
  await expect(remove).toHaveCount(0);
  for (const path of ["/admin/payments", "/admin/users", "/admin/vehicles"]) {
    await page.goto(path);
    await expect(page).toHaveURL(path);
    await expect(remove).toHaveCount(0);
  }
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
    const row = (username: string) => owner.getByRole("article", { name: username, exact: true });
    const review = row(target.username).getByRole("button", { name: /Delete user/ });
    const dialog = owner.getByRole("dialog");
    const confirm = dialog.getByLabel("Type DELETE to confirm");
    const remove = dialog.getByRole("button", { name: "Delete permanently" });
    await expect(row("superadmin").getByRole("button", { name: /Delete user/ })).toHaveCount(0);
    await expect(row(retained.username).getByRole("button", { name: /Delete user/ })).toBeVisible();
    await expect.poll(() => owner.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await review.click();
    await expect(dialog).toContainText(target.username);
    await expect(dialog).not.toContainText(retained.username);
    await expect(remove).toBeDisabled();
    await confirm.fill("DELET");
    await expect(remove).toBeDisabled();
    await confirm.fill("DELETE");
    await expect(remove).toBeEnabled();
    await expect.poll(() => owner.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(review).toBeVisible();

    // Reload from the test database to ensure cancellation made no changes.
    await owner.reload();
    await review.click();
    await expect(confirm).toHaveValue("");
    await confirm.fill("DELETE");
    await remove.click();
    await expect(dialog).toBeHidden();
    await expect(owner).toHaveURL(/\/admin\/users(?:\?|$)/);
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
  const references: string[] = [];
  for (const suffix of ["A", "B"]) {
    const result = await page.request.post("/api/requests", {
      headers: { Origin: baseURL! },
      data: {
        requestId: randomUUID(), name: prefix + suffix, phone: "0120001111", vehicleId: "v1",
        trip, revision: 0, ...customerFields,
      },
    });
    expect(result.status()).toBe(201);
    references.push((await result.json()).reference);
  }
  await page.goto("/admin/login");
  await signIn(page);
  await expect(page).toHaveURL("/admin/bookings");
  await expect(page.getByRole("navigation", { name: "Staff", exact: true })
    .getByRole("link", { name: /delete/i })).toHaveCount(0);
  const dialog = page.getByRole("dialog");
  await deleteButton(page, references[0]).click();
  await expect(dialog).toContainText(references[0]);
  await expect(dialog).not.toContainText(references[1]);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page).toHaveURL("/admin/bookings");

  await page.goto("/admin/vehicles");
  await page.getByRole("button", { name: /^Delete car .*Toyota Vios/i }).click();
  await expect(dialog).toContainText(/linked/i);
  await expect(dialog.getByRole("button", { name: "Delete permanently" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.goto("/admin/bookings");
  await bulkLink(page).click();
  await expect(page).toHaveURL(cleanup);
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

test("deleting from a filtered payment list reviews the booking and removes its linked payment", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/admin/login");
  await signIn(page);
  const result = await page.request.post("/admin/calendar/save", {
    headers: { Origin: baseURL! },
    data: {
      requestId: randomUUID(), vehicleId: "v1", revision: 0, addOnIds: [], source: "Phone",
      name: "Deletion test booking", phone: "0120001111", trip: defaultTrip(new Date(Date.now() + 310 * 86_400_000)),
    },
  });
  expect(result.status()).toBe(201);
  const { reference } = await result.json();
  const detail = "/admin/payments?reference=" + reference;
  await page.goto(detail);
  await page.getByLabel("Payment type").selectOption("advance");
  await page.getByLabel("Amount (RM)").fill("30.50");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Payment recorded." })).toBeVisible();

  const search = "/admin/payments?filter=outstanding&q=" + reference;
  await page.goto(search);
  await deleteButton(page, reference).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(reference);
  await expect(dialog).toContainText(/booking/i);
  await expect(dialog).toContainText(/1 payment/i);
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(search);
  await expect(page.getByText("No matching bookings")).toBeVisible();
  await page.goto("/admin/bookings?reference=" + reference);
  await expect(page.getByText("No matching request in this view")).toBeVisible();
  await page.goto(detail);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Booking not found");
});

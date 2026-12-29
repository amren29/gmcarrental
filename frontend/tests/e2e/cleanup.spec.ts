import { customerFields } from "../request-fields";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { dayLabel } from "../../src/lib/format-trip";
import { defaultTrip, malaysiaToday } from "../../src/lib/rental";
import { signIn } from "./staff-login";

const cleanup = "/admin/cleanup";
const bulkLink = (page: Page) => page.getByRole("link", { name: "Bulk delete", exact: true });
const deleteButton = (page: Page, reference: string) =>
  page.getByRole("button", { name: "Delete booking " + reference, exact: true });

const deletePayment = "/admin/payments/delete";
const editPayment = "/admin/payments/edit";
const paymentAction = /^Delete payment /;
const editAction = /^Edit payment /;
const changesToggle = (page: Page) => page.getByRole("button", { name: "Payment change history", exact: true });
type RecordedPayment = { reference: string; entryId: string; version: string };

async function bookingWithDeposit(owner: Page, baseURL: string, daysAhead: number): Promise<RecordedPayment> {
  const result = await owner.request.post("/admin/calendar/save", {
    headers: { Origin: baseURL },
    data: {
      requestId: randomUUID(), vehicleId: "v1", revision: 0, addOnIds: [], source: "Phone",
      name: "Payment correction test", phone: "0120001111", trip: defaultTrip(new Date(Date.now() + daysAhead * 86_400_000)),
    },
  });
  expect(result.status()).toBe(201);
  const { reference } = await result.json();
  await owner.goto("/admin/payments?reference=" + reference);
  await owner.getByLabel("Payment type").selectOption("advance");
  await owner.getByLabel("Amount (RM)").fill("30.50");
  const [response] = await Promise.all([
    owner.waitForResponse("**/admin/payments/record"),
    owner.getByRole("button", { name: "Record payment" }).click(),
  ]);
  await expect(owner.getByRole("status").filter({ hasText: "Payment recorded." })).toBeVisible();
  const { detail } = await response.json();
  return { reference, entryId: detail.entries[0].id, version: detail.version };
}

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

async function expectCorrectionsDenied(page: Page, origin: string, payment: RecordedPayment, status: 401 | 403) {
  const options = { headers: { Origin: origin }, maxRedirects: 0 };
  const removal = await page.request.post(deletePayment, { ...options, data: { ...payment, reason: "Duplicate entry" } });
  expect(removal.status()).toBe(status);
  const change = await page.request.post(editPayment, {
    ...options, data: { ...payment, reason: "Wrong amount", amount: "35.25", method: "Bank transfer", paidOn: malaysiaToday() },
  });
  expect(change.status()).toBe(status);
  const history = await page.request.get("/admin/payments/history?reference=" + payment.reference, options);
  expect(history.status()).toBe(status);
}

async function expectNoAccess(
  page: Page, account: { username: string; password: string }, payment: RecordedPayment,
) {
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
  await page.goto("/admin/payments?reference=" + payment.reference);
  await expect(page.getByRole("region", { name: "Payment history" })).toContainText("Booking deposit");
  await expect(page.getByRole("button", { name: paymentAction })).toHaveCount(0);
  await expect(page.getByRole("button", { name: editAction })).toHaveCount(0);
  await expect(changesToggle(page)).toHaveCount(0);
  await expectCorrectionsDenied(page, new URL(page.url()).origin, payment, 403);
  await page.goto("/admin/bookings?reference=" + payment.reference);
  await expect(page.getByRole("region", { name: "Payments", exact: true })).toBeVisible();
  await expect(changesToggle(page)).toHaveCount(0);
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
    const payment = await bookingWithDeposit(owner, baseURL!, 300);
    const retained = await createAccount(owner, "admin");
    const target = await createAccount(owner, "staff");

    const employee = await other.newPage();
    await expectCorrectionsDenied(employee, baseURL!, payment, 401);
    await expectNoAccess(employee, retained, payment);
    await employee.getByRole("button", { name: "Sign out" }).click();
    await expect(employee).toHaveURL("/admin/login");
    await expectNoAccess(employee, target, payment);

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
  const fleet = page.getByRole("region", { name: "Cars", exact: true });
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

test("Super Admin can correct a payment without deleting the booking or other payments", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/admin/login");
  await signIn(page);
  const { reference, version } = await bookingWithDeposit(page, baseURL!, 310);
  const history = page.getByRole("region", { name: "Payment history" });
  const entries = history.getByRole("listitem");
  const receipt = page.getByRole("group", { name: "Payment receipt PDF" }).getByRole("button", { name: "Download PDF" });
  const charges = page.getByRole("region", { name: "Rental charges" });
  const balance = charges.getByText("Rental balance", { exact: true }).locator("..").locator("dd");
  const paid = charges.getByText("Paid towards rental").locator("..").locator("dd");
  await expect(balance).toHaveText("RM 329.50");
  await page.getByLabel("Payment type").selectOption("rental");
  await page.getByLabel("Amount (RM)").fill("329.50");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(entries).toHaveCount(2);
  await expect(balance).toHaveText("RM 0.00");

  const search = "/admin/payments?q=" + reference;
  await page.goto(search);
  const row = page.getByRole("listitem").filter({ hasText: reference });
  await expect(row.locator('[data-amount="paid"]')).toHaveText("RM 360.00");
  await expect(deleteButton(page, reference)).toHaveCount(0);
  await row.getByRole("link").click();
  const mistaken = entries.filter({ hasText: "Rental payment" }).getByRole("button", { name: paymentAction });
  await mistaken.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(reference);
  await expect(dialog).toContainText("RM 329.50");
  await dialog.getByLabel("Reason for change").fill("Cancelled deletion");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(entries).toHaveCount(2);
  await expect(balance).toHaveText("RM 0.00");

  await mistaken.click();
  const confirm = dialog.getByRole("button", { name: "Delete payment", exact: true });
  await expect(dialog.getByLabel("Reason for change")).toHaveValue("");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Wrong booking" }).click();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText(["Booking deposit"]);
  await expect(paid).toHaveText("RM 30.50");
  await expect(balance).toHaveText("RM 329.50");
  await expect(receipt).toBeEnabled();
  // A PDF prepared before the mistaken payment must stay stale even when the entry count returns to one.
  const pdf = "/admin/payments/pdf?type=receipt&reference=" + reference;
  expect((await page.request.get(pdf + "&version=" + version)).status()).toBe(409);
  await page.reload();
  await expect(entries).toHaveCount(1);
  await expect(balance).toHaveText("RM 329.50");
  await page.goto(search);
  for (const [key, amount] of Object.entries({ bookingDeposit: "30.50", paid: "30.50", balance: "329.50" })) {
    await expect(row.locator('[data-amount="' + key + '"]')).toHaveText("RM " + amount);
  }

  await row.getByRole("link").click();
  await entries.getByRole("button", { name: paymentAction }).click();
  await dialog.getByLabel("Reason for change").fill("Test deposit");
  await confirm.click();
  await expect(entries).toHaveCount(0);
  await expect(paid).toHaveText("RM 0.00");
  await expect(balance).toHaveText("RM 360.00");
  await expect(receipt).toBeDisabled();
  expect((await page.request.get(pdf)).status()).toBe(409);
  await page.goto("/admin/bookings?reference=" + reference);
  const booking = page.getByRole("article").filter({ hasText: reference });
  await expect(booking).toContainText("Payment correction test");
  await expect(booking.getByRole("region", { name: "Payments" })).toContainText("Unpaid");
});

test("Super Admin can edit a payment in place and the balance persists across views", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/admin/login");
  await signIn(page);
  const { reference, entryId } = await bookingWithDeposit(page, baseURL!, 320);
  await page.getByLabel("Payment type").selectOption("rental");
  await page.getByLabel("Amount (RM)").fill("100.00");
  const [recorded] = await Promise.all([
    page.waitForResponse("**/admin/payments/record"),
    page.getByRole("button", { name: "Record payment" }).click(),
  ]);
  const { detail: before } = await recorded.json();
  const history = page.getByRole("region", { name: "Payment history" });
  const entries = history.getByRole("listitem");
  const deposit = entries.filter({ hasText: "Booking deposit" });
  const rental = entries.filter({ hasText: "Rental payment" });
  const charges = page.getByRole("region", { name: "Rental charges" });
  const balance = charges.getByText("Rental balance", { exact: true }).locator("..").locator("dd");
  const paid = charges.getByText("Paid towards rental").locator("..").locator("dd");
  await expect(entries).toHaveCount(2);
  await page.getByRole("link", { name: /Payment history/ }).click();
  const edit = deposit.getByRole("button", { name: editAction });
  const dialog = page.getByRole("dialog", { name: "Edit payment", exact: true });
  const amount = dialog.getByLabel("Amount (RM)", { exact: true });
  const method = dialog.getByRole("combobox", { name: "Payment method", exact: true });
  const date = dialog.getByLabel("Payment date", { exact: true });

  await edit.click();
  await expect(amount).toHaveValue("30.50");
  await expect(method).toHaveValue("Cash");
  await method.click();
  await expect.poll(() => method.evaluate(el => el.matches(":open"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(method).toHaveValue("Cash");
  await amount.fill("80.00");
  await dialog.getByRole("button", { name: "Wrong amount" }).click();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(deposit).toContainText("RM 30.50");
  await expect(balance).toHaveText("RM 229.50");

  await edit.click();
  await expect(amount).toHaveValue("30.50");
  const paidOn = malaysiaToday(new Date(Date.now() - 2 * 86_400_000));
  await amount.fill("55.25");
  await date.fill(paidOn);
  await method.selectOption("Bank transfer");
  await expect(dialog.getByLabel("Reason for change")).toHaveValue("");
  await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await dialog.getByLabel("Reason for change").fill("Corrected after checking the transfer");
  const [updated] = await Promise.all([
    page.waitForResponse("**" + editPayment),
    dialog.getByRole("button", { name: "Save changes", exact: true }).click(),
  ]);
  expect(updated.ok()).toBe(true);
  const { detail: after } = await updated.json();
  expect(after.entries).toContainEqual(expect.objectContaining({ id: entryId, amount: 5525, paidOn, method: "Bank transfer" }));
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: /^Payment updated[.]/ })).toBeVisible();
  const checkTotals = async () => {
    await expect(entries).toHaveCount(2);
    await expect(rental).toContainText("RM 100.00");
    await expect(deposit).toContainText("RM 55.25");
    await expect(deposit).toContainText("Bank transfer");
    await expect(deposit.locator("time").first()).toHaveAttribute("datetime", paidOn);
    await expect(paid).toHaveText("RM 155.25");
    await expect(balance).toHaveText("RM 204.75");
  };
  await checkTotals();
  const pdf = "/admin/payments/pdf?type=receipt&reference=" + reference;
  expect((await page.request.get(pdf + "&version=" + before.version)).status()).toBe(409);
  await page.reload();
  await checkTotals();
  await page.goto("/admin/payments?q=" + reference);
  const row = page.getByRole("listitem").filter({ hasText: reference });
  for (const [key, value] of Object.entries({ bookingDeposit: "55.25", paid: "155.25", balance: "204.75" })) {
    await expect(row.locator('[data-amount="' + key + '"]')).toHaveText("RM " + value);
  }
});

test("Super Admin can see edits and deletions even after the last payment is removed", async ({ page, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.goto("/admin/login");
  await signIn(page);
  const { reference } = await bookingWithDeposit(page, baseURL!, 330);
  const active = page.getByRole("region", { name: "Payment history", exact: true });
  const history = page.getByRole("region", { name: "Payment changes", exact: true });
  const changes = history.getByRole("listitem");
  const dialog = page.getByRole("dialog");
  await changesToggle(page).click();
  await expect(history).toBeVisible();
  await expect(changes).toHaveCount(0);
  await active.getByRole("button", { name: editAction }).click();
  const date = dialog.getByLabel("Payment date", { exact: true });
  const originalDate = await date.inputValue();
  const paidOn = malaysiaToday(new Date(Date.now() - 3 * 86_400_000));
  await dialog.getByLabel("Amount (RM)", { exact: true }).fill("72.25");
  await date.fill(paidOn);
  await dialog.getByRole("combobox", { name: "Payment method" }).selectOption("DuitNow QR");
  await dialog.getByLabel("Reason for change").fill("Checked the original transfer");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();

  const checkEdit = async () => {
    const edit = changes.last();
    for (const value of ["Edited", "@superadmin", "Booking deposit", "RM 30.50", "Cash", dayLabel(originalDate),
      "RM 72.25", "DuitNow QR", dayLabel(paidOn), "Checked the original transfer"]) {
      await expect(edit).toContainText(value);
    }
    await expect(edit).toContainText(/\d{1,2}:\d{2}/);
  };
  await expect(changes).toHaveCount(1);
  await checkEdit();

  await active.getByRole("button", { name: paymentAction }).click();
  await dialog.getByRole("button", { name: "Duplicate entry" }).click();
  await expect(dialog.getByLabel("Reason for change")).toHaveValue("Duplicate entry");
  await dialog.getByRole("button", { name: "Delete payment", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(active.getByRole("listitem")).toHaveCount(0);
  const checkHistory = async () => {
    await expect(changes).toHaveCount(2);
    await expect(history).toContainText(/Sabah time/i);
    const removal = changes.first();
    for (const value of ["Deleted", "@superadmin", "Duplicate entry", "Booking deposit", "RM 72.25", "DuitNow QR", dayLabel(paidOn)]) {
      await expect(removal).toContainText(value);
    }
    await expect(removal).toContainText(/\d{1,2}:\d{2}/);
    await checkEdit();
  };
  await checkHistory();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/admin/bookings?reference=" + reference);
  await changesToggle(page).click();
  await checkHistory();
  await expect.poll(() => history.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

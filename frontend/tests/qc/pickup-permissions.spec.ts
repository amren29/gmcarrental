import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { EditData } from "../../src/lib/booking-edit";
import { defaultTrip, tripQuery, withDuration } from "../../src/lib/rental";
import { signIn } from "../e2e/staff-login";
import { customerFields } from "../request-fields";
import { record } from "./payment-entry";

const origin = "http://127.0.0.1:3197";
const card = (page: Page, reference: string) => page.getByRole("article").filter({ hasText: reference });
const bookingURL = (reference: string) => "/admin/bookings?reference=" + reference;
const pickup = (row: Locator) => row.getByRole("button", { name: "Record pick-up" });

async function createAccount(owner: Page, employee: Page, role: "staff" | "admin") {
  const username = role + randomBytes(5).toString("hex");
  const password = randomBytes(24).toString("base64url");
  await owner.goto("/admin/users");
  await owner.locator("summary").filter({ hasText: "Create user" }).click();
  const create = owner.getByRole("form", { name: "Create user" });
  await create.getByLabel("Full name", { exact: true }).fill("Test " + role);
  await create.getByLabel("Username", { exact: true }).fill(username);
  await create.getByRole("combobox", { name: "Role", exact: true }).selectOption(role);
  await create.getByLabel("New password", { exact: true }).fill(password);
  await create.getByLabel("Confirm new password", { exact: true }).fill(password);
  await create.getByRole("button", { name: "Create user" }).click();
  await expect(owner.getByRole("article", { name: username, exact: true })).toBeVisible();
  await employee.goto("/admin/login");
  await signIn(employee, username, password);
}

async function confirm(owner: Page, vehicleId: string) {
  const response = await owner.request.post("/api/requests", {
    headers: { Origin: origin }, data: {
      ...customerFields, requestId: randomUUID(), name: "Payment check", phone: "0120009871",
      trip: defaultTrip(new Date(Date.now() + 90 * 86_400_000)), vehicleId, revision: 0,
    },
  });
  expect(response.status()).toBe(201);
  const { reference } = await response.json();
  await owner.goto(bookingURL(reference));
  await card(owner, reference).getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(card(owner, reference)).toContainText("confirmed");
  return reference as string;
}

async function checkCalendarPrices(owner: Page, employees: Page[], reference: string) {
  const headers = { Origin: origin };
  const path = "/admin/calendar/edit";
  const read = async () => {
    const response = await owner.request.get(path + "?reference=" + reference);
    expect(response.status()).toBe(200);
    return (await response.json() as EditData).booking;
  };
  const original = await read();
  const { vehicleId, version, trip } = original;
  const edit = { reference, vehicleId, version, trip, revision: 0 };
  const manual = {
    vehicleId, revision: 0, trip: defaultTrip(new Date(Date.now() + 140 * 86_400_000)),
    name: "Manual payment check", phone: "0120009872", source: "WhatsApp", addOnIds: [],
    destination: "Sandakan", purpose: "Test rental", outsideSandakan: false, settingsRevision: 0,
  };
  const confirmAvailable = async () => {
    const response = await owner.request.get("/admin/calendar/availability?" + tripQuery(manual.trip));
    expect(response.status()).toBe(200);
    expect((await response.json()).unavailable).not.toContain(vehicleId);
  };
  await confirmAvailable();
  for (const employee of employees) {
    const extension = await employee.request.post(path, {
      headers, data: { ...edit, action: "preview", trip: withDuration(trip, 4) },
    });
    expect(extension.status()).toBe(200);
    expect((await extension.json()).quote).toMatchObject({ days: 4, rental: 880, deposit: 500 });
    for (const amount of [{ rentalOverride: 659 }, { depositOverride: 499 }]) {
      const change = await employee.request.post(path, {
        headers, data: { ...edit, action: "save", ...amount },
      });
      expect(change.status()).toBe(403);
      const create = await employee.request.post("/admin/calendar/save", {
        headers, data: { ...manual, requestId: randomUUID(), ...amount },
      });
      expect(create.status()).toBe(403);
    }
  }
  const discount = await owner.request.post(path, {
    headers, data: { ...edit, action: "preview", rentalOverride: 659, depositOverride: 499 },
  });
  expect(discount.status()).toBe(200);
  expect((await discount.json()).quote).toMatchObject({ rental: 659, deposit: 499 });
  expect(await read()).toEqual(original);
  await confirmAvailable();
}

async function checkout(page: Page, reference: string) {
  await page.goto(bookingURL(reference));
  const row = card(page, reference);
  await row.getByText("Check out", { exact: true }).click();
  return row;
}

async function blocked(page: Page, reference: string) {
  const row = await checkout(page, reference);
  await expect(row).toContainText("Pick-up blocked");
  await expect(row.getByRole("link", { name: "Manage payments", exact: true })).toBeVisible();
  await expect(row.getByLabel("Override payment requirement")).toHaveCount(0);
  await expect(pickup(row)).toHaveCount(0);
}

async function readings(row: Locator) {
  await row.getByLabel("Odometer (km)").fill("15800");
  await row.getByLabel("Fuel (%)").fill("90");
  await row.getByLabel("I confirm this early pick-up").check();
}

test("staff and admins need both amounts in full, only Super Admin can override without changing the ledger", async ({
  page: owner, browser, baseURL,
}) => {
  expect(baseURL).toBe(origin);
  const staff = await browser.newPage({ baseURL, serviceWorkers: "block" });
  const admin = await browser.newPage({ baseURL, serviceWorkers: "block" });
  try {
    for (const page of [owner, staff, admin]) {
      await page.context().route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.endsWith("/whatsapp/send") ? route.continue() : route.abort();
      });
    }
    await owner.goto("/admin/login");
    await signIn(owner);
    await createAccount(owner, staff, "staff");
    await createAccount(owner, admin, "admin");

    const normal = await confirm(owner, "v2");
    await checkCalendarPrices(owner, [staff, admin], normal);
    for (const employee of [staff, admin]) await blocked(employee, normal);
    await owner.goto("/admin/payments?reference=" + normal);
    await record(owner, "rental", 660);
    await record(owner, "security", 499.99);
    // Rent is paid, but even one sen missing from the separate deposit keeps the keys locked.
    for (const employee of [staff, admin]) await blocked(employee, normal);
    await record(owner, "security", 0.01);
    for (const employee of [admin, staff]) {
      const row = await checkout(employee, normal);
      await expect(row.getByLabel("Override payment requirement")).toHaveCount(0);
      await expect(pickup(row)).toBeVisible();
    }
    const settled = card(staff, normal);
    await readings(settled);
    await pickup(settled).click();
    await expect(settled).toContainText("active");
    await expect(settled).not.toContainText("Payment override");

    const exception = await confirm(owner, "v6");
    await owner.goto("/admin/payments?reference=" + exception);
    await record(owner, "advance", 100);
    await record(owner, "security", 400);
    // A fully funded security deposit cannot pay down the rental.
    for (const employee of [staff, admin]) await blocked(employee, exception);
    const row = await checkout(owner, exception);
    const reason = "Private credit arrangement for the test rental";
    await readings(row);
    await row.getByLabel("Override payment requirement").check();
    await row.getByLabel("Override reason").fill(reason);
    await pickup(row).click();
    await expect(row).toContainText("active");
    await staff.goto(bookingURL(exception));
    const audit = card(staff, exception);
    await expect(audit).toContainText("Payment override");
    await expect(audit).toContainText(reason);
    const totals = audit.getByRole("region", { name: "Payments", exact: true });
    await expect(totals).toContainText("RM 100.00");
    await expect(totals).toContainText("RM 380.00");
    await expect(totals).toContainText("RM 400.00");
  } finally {
    await staff.close();
    await admin.close();
  }
});

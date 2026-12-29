import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { fillTrip, reviewRequest, showTrip } from "../e2e/customer-request";
import { openStaffPage, signIn } from "../e2e/staff-login";
import { confirmationDraft } from "../e2e/whatsapp";

const local = "http://127.0.0.1:3197";

async function download(page: Page, trigger: Locator, signature: string) {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), trigger.click()]);
  const bytes = await readFile(await file.path());
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.subarray(0, signature.length).toString()).toBe(signature);
  return file.suggestedFilename();
}

async function report(staff: Page, net: number, balance: number, held: number, refund: number) {
  await staff.goto("/admin/reports");
  const collections = staff.getByRole("heading", { name: "Net rental collections" }).locator("..");
  await expect(collections.locator("strong")).toHaveText("RM " + net + ".00");
  const current = staff.getByRole("region", { name: "Current balances" });
  const amounts = { "Balance due": balance, "Security held": held, "Refunds due": refund };
  for (const [name, amount] of Object.entries(amounts)) {
    await expect(current.getByRole("link", { name: new RegExp(name) }).locator("strong")).toHaveText("RM " + amount + ".00");
  }
}

async function record(staff: Page, kind: "advance" | "rental" | "security" | "release", amount: number) {
  await staff.getByLabel("Payment type").selectOption(kind);
  await staff.getByLabel("Amount (RM)").fill(String(amount));
  await staff.getByLabel("Payment method").selectOption({ label: "Bank transfer" });
  await staff.getByLabel("Note").fill("QC " + kind);
  await staff.getByRole("button", { name: kind === "release" ? "Record refund" : "Record payment" }).click();
  const entries = staff.getByRole("region", { name: "Payment history" }).getByRole("listitem");
  await expect(entries.filter({ hasText: "QC " + kind })).toHaveCount(1);
}

test("one mobile request through payment, pickup, return and complete security release", async ({ browser, page: staff, baseURL }) => {
  expect(baseURL).toBe(local);
  const guest = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  try {
    for (const context of [guest, staff.context()]) {
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        return url.origin === local && !url.pathname.endsWith("/whatsapp/send") ? route.continue() : route.abort();
      });
    }
    const customer = await guest.newPage();
    const phone = "0120009876";
    await staff.goto("/admin/login");
    await signIn(staff);
    await report(staff, 0, 0, 0, 0);

    await customer.goto("/");
    await customer.getByRole("button", { name: "Search cars" }).tap();
    await expect(customer).toHaveURL(/\/vehicles\?/);
    const search = customer.url();
    const car = customer.getByRole("link", { name: "Toyota Vios", exact: true });
    await car.tap();
    await customer.getByRole("link", { name: "Request this car" }).tap();
    await customer.getByLabel("Full name").fill("GM QC Handover");
    await customer.getByLabel("Phone number").fill(phone);
    await fillTrip(customer);
    await reviewRequest(customer);
    await customer.getByRole("button", { name: "Send request" }).tap();
    const reference = await customer.getByText(/^GM-[A-F0-9]{12}$/).innerText();
    await expect(customer.locator(".totals .total")).toContainText("RM 360");

    async function track(status: string) {
      await customer.goto("/request-status");
      await customer.getByLabel("Request reference").fill(reference);
      await customer.getByRole("button", { name: "Check status" }).tap();
      await expect(customer.getByRole("heading", { name: status, exact: true })).toBeVisible();
      await showTrip(customer, phone);
      await expect(customer.getByRole("article").filter({ hasText: reference })).toContainText("Toyota Vios");
      await expect(customer.getByText("Private condition check")).toHaveCount(0);
      expect(await customer.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    async function available(expected: boolean) {
      await customer.goto(search);
      await expect(customer.getByRole("link", { name: "Perodua Myvi", exact: true })).toBeVisible();
      await expect(car).toHaveCount(expected ? 1 : 0);
    }

    await track("Pending");
    await available(true);
    await openStaffPage(staff, "Rental requests");
    const card = staff.getByRole("article").filter({ hasText: reference });
    await card.locator("details.request-row > summary").click();
    await expect(card).toContainText("Terms accepted");
    await card.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(card).toContainText("confirmed");
    const draft = await confirmationDraft(staff, card, reference, "6" + phone);
    expect(draft).toContain("Toyota Vios");
    await available(false);
    await track("Confirmed");
    await expect(customer.getByRole("button", { name: /Download receipt/i })).toHaveCount(0);

    const payments = "/admin/payments?reference=" + reference;
    await card.getByRole("link", { name: "Manage payments" }).click();
    await expect(staff).toHaveURL(payments);
    await record(staff, "advance", 100);
    await report(staff, 100, 260, 0, 0);
    await staff.goto(payments);
    await record(staff, "rental", 260);
    await record(staff, "security", 300);
    await report(staff, 360, 0, 300, 0);

    const events = staff.getByRole("link").filter({ hasText: reference });
    async function handover(pickup: boolean) {
      await openStaffPage(staff, "Schedule");
      await expect(events).toHaveCount(pickup ? 2 : 1);
      await events.first().click();
      await card.getByText(pickup ? "Check out" : "Check in", { exact: true }).click();
      await card.getByLabel("Odometer (km)").fill(pickup ? "12400" : "12640");
      await card.getByLabel("Fuel (%)").fill(pickup ? "95" : "80");
      await card.getByLabel("Condition notes").fill("Private condition check");
      if (pickup) await card.getByLabel("I confirm this early pick-up").check();
      await card.getByRole("button", { name: pickup ? "Record pick-up" : "Record return" }).click();
      await expect(card).toContainText(pickup ? "active" : "returned");
      await expect(card).toContainText(pickup ? "12,400 km · 95% fuel" : "12,640 km · 80% fuel");
    }

    await handover(true);
    await track("Active");
    await available(false);
    await handover(false);
    await expect(card).toContainText("Distance travelled · 240 km");
    await available(true);
    await report(staff, 360, 0, 300, 300);
    await staff.goto(payments);
    await record(staff, "release", 300);
    await report(staff, 360, 0, 0, 0);
    await track("Returned");

    for (const kind of ["invoice", "receipt"]) {
      const filename = await download(customer, customer.getByRole("button", { name: "Download " + kind }), "%PDF-");
      expect(filename).toBe(reference + "-" + kind + ".pdf");
    }
    expect(await download(staff, staff.getByRole("link", { name: "Excel", exact: true }), "PK")).toMatch(/\.xlsx$/);
    expect(await download(staff, staff.getByRole("link", { name: "Export PDF" }), "%PDF-")).toMatch(/\.pdf$/);
    await openStaffPage(staff, "Schedule");
    await expect(staff).toHaveURL("/admin/dashboard/schedule");
    await expect(events).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

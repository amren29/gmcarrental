import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { defaultTrip } from "../../src/lib/rental";

const recordPath = "/admin/payments/record";
const pdfPath = (reference: string, type: "invoice" | "receipt") =>
  "/admin/payments/pdf?" + new URLSearchParams({ reference, type });
const chatPath = (reference: string, document: "invoice" | "receipt") =>
  "/admin/bookings/whatsapp?" + new URLSearchParams({ reference, document });

test.beforeEach(async ({ context, baseURL }) => {
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

test("payments, recording and customer PDFs require a staff session", async ({ page, baseURL }) => {
  await page.goto("/admin/payments");
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  const response = await page.request.post(recordPath, {
    headers: { Origin: new URL(baseURL!).origin }, data: {}, maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
  const pdf = await page.request.get(pdfPath("GM-123456789ABC", "invoice"), { maxRedirects: 0 });
  expect(pdf.status()).toBe(401);
  const draft = await page.request.get(chatPath("GM-123456789ABC", "receipt"), { maxRedirects: 0 });
  expect(draft.status()).toBe(401);
});

test("a booking deposit reduces rent while a separate security deposit can be held and returned", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Password").fill(process.env.GM_E2E_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/bookings/);
  const crossSite = await page.request.post(recordPath, {
    headers: { Origin: "https://other.invalid", "Sec-Fetch-Site": "cross-site" },
    data: {}, maxRedirects: 0,
  });
  expect(crossSite.status()).toBe(403);

  // A one-day booking outside the date ranges used by the other staff tests.
  const { pickupDate } = defaultTrip(new Date(Date.now() + 90 * 86_400_000));
  await page.goto("/admin/calendar/new?vehicleId=v1&date=" + pickupDate);
  await expect(page.getByRole("radio", { name: /Toyota Vios/ })).toBeChecked();
  await page.getByLabel("Full name").fill("Payment Test Renter");
  await page.getByLabel("Phone number").fill("+60 12 000 9999");
  await page.getByLabel("Notes (optional)").fill("Private booking instruction");
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/\/admin\/bookings\?.*reference=GM-[A-F0-9]{12}/);
  const reference = new URL(page.url()).searchParams.get("reference")!;
  const card = page.getByRole("article").filter({ hasText: reference });
  await card.getByRole("link", { name: "Manage payments" }).click();
  await expect(page).toHaveURL("/admin/payments?reference=" + reference);
  await expect(page.getByRole("heading", { name: "Booking payments" })).toBeVisible();
  await expect(page.getByText("Payment Test Renter", { exact: true })).toBeVisible();

  const charges = page.getByRole("region", { name: "Rental charges" });
  const balance = charges.getByText("Rental balance", { exact: true }).locator("..").locator("dd");
  const held = page.getByText("Security held", { exact: true }).locator("..").locator("dd");
  const history = page.getByRole("region", { name: "Payment history" });
  const entries = history.getByRole("listitem");
  const documents = page.getByRole("region", { name: "Customer documents" });
  const invoice = documents.getByRole("group", { name: "Invoice PDF" });
  const receipt = documents.getByRole("group", { name: "Payment receipt PDF" });
  async function checkPdf(kind: "invoice" | "receipt") {
    const response = await page.request.get(pdfPath(reference, kind), { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["cache-control"]).toContain("private");
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["content-type"]).toMatch(/^application\/pdf\b/i);
    expect(headers["content-disposition"]).toMatch(/^attachment\b/i);
    expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");

    const group = kind === "invoice" ? invoice : receipt;
    await expect(group.getByRole("button", { name: "Share", exact: true })).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      group.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    expect(download.suggestedFilename()).toContain(reference);
    expect(download.suggestedFilename().toLowerCase()).toContain(kind);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const bytes = await readFile(await download.path());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const chatLink = group.getByRole("link", { name: "Open WhatsApp" });
    await expect(chatLink).toHaveAttribute("href", chatPath(reference, kind));
    await expect(chatLink).toHaveAttribute("target", "_blank");
  }

  const type = page.getByLabel("Payment type");
  const amount = page.getByLabel("Amount (RM)");
  async function record(kind: "advance" | "security" | "rental" | "release", value: string, note: string) {
    await type.selectOption(kind);
    await amount.fill(value);
    await page.getByLabel("Payment method").selectOption({ label: "Bank transfer" });
    await page.getByLabel("Note").fill(note);
    const refund = kind === "release";
    await page.getByRole("button", { name: refund ? "Record refund" : "Record payment" }).click();
    await expect(entries.filter({ hasText: note })).toHaveCount(1);
    await expect(page.getByRole("status").filter({
      hasText: refund ? "Refund recorded." : "Payment recorded.",
    })).toBeVisible();
  }

  await expect(balance).toHaveText(/^RM\s*120(?:\.00)?$/);
  await expect(charges.getByText(/^Unpaid$/i)).toBeVisible();
  await expect(receipt.getByRole("button", { name: "Download PDF" })).toBeDisabled();
  await expect(receipt.getByRole("button", { name: "Share" })).toBeDisabled();
  expect((await page.request.get(pdfPath(reference, "receipt"), { maxRedirects: 0 })).status()).toBe(409);
  expect((await page.request.get(chatPath(reference, "receipt"), { maxRedirects: 0 })).status()).toBe(409);
  await checkPdf("invoice");
  await record("advance", "40.50", "Reservation transfer");
  await expect(balance).toHaveText(/^RM\s*79\.50$/);
  await checkPdf("receipt");
  const stale = pdfPath(reference, "receipt") + "&version=" + "0".repeat(64);
  expect((await page.request.get(stale, { maxRedirects: 0 })).status()).toBe(409);

  // Inspect the local redirect without opening WhatsApp or sending a document.
  const draft = await page.request.get(chatPath(reference, "receipt"), { maxRedirects: 0 });
  expect(draft.status()).toBe(302);
  expect(draft.headers()["referrer-policy"]).toBe("no-referrer");
  expect(draft.headers()["cache-control"]).toContain("no-store");
  const chat = new URL(draft.headers().location);
  expect(chat.origin).toBe("https://wa.me");
  expect(chat.pathname).toBe("/60120009999");
  const text = chat.searchParams.get("text");
  expect(text).toContain(reference);
  expect(text).toMatch(/receipt/i);
  expect(text).not.toMatch(/Reservation transfer|Private booking instruction|\/admin\//i);

  await record("security", "100.00", "Key handover");
  await expect(held).toHaveText(/^RM\s*100(?:\.00)?$/);
  await expect(balance).toHaveText(/^RM\s*79\.50$/);

  await page.reload();
  await expect(entries).toHaveCount(2);
  const advance = entries.filter({ hasText: "Reservation transfer" });
  await expect(advance).toContainText(/Booking deposit/i);
  await expect(advance).toContainText(/RM\s*40\.50/);
  await expect(advance).toContainText("Bank transfer");
  await expect(entries.filter({ hasText: "Key handover" })).toContainText(/Security deposit/i);
  await expect(charges.getByText(/^Part paid$/i)).toBeVisible();
  await expect(balance).toHaveText(/^RM\s*79\.50$/);
  await expect(held).toHaveText(/^RM\s*100(?:\.00)?$/);

  await page.getByRole("link", { name: "All payments" }).click();
  const filters = page.getByRole("navigation", { name: "Filter balances" });
  await filters.getByRole("link", { name: "Security held" }).click();
  await page.getByLabel("Find a booking").fill(reference.toLowerCase());
  await page.getByRole("button", { name: "Search payments" }).click();
  const row = page.getByRole("listitem").filter({ hasText: reference });
  await expect(row).toContainText("Payment Test Renter");
  await expect(row).toContainText(/RM\s*79\.50/);
  await expect(row).toContainText(/RM\s*100\.00/);
  await filters.getByRole("link", { name: "Paid", exact: true }).click();
  await expect(page.getByText("No matching bookings")).toBeVisible();
  await filters.getByRole("link", { name: "Balance due" }).click();
  await row.getByRole("link").click();
  await expect(entries).toHaveCount(2);

  await record("rental", "79.50", "Rental settled");
  await expect(balance).toHaveText(/^RM\s*0(?:\.00)?$/);
  await expect(held).toHaveText(/^RM\s*100(?:\.00)?$/);
  await record("release", "100.00", "Security returned");
  await page.reload();
  await expect(entries).toHaveCount(4);
  await expect(entries.filter({ hasText: "Rental settled" })).toContainText(/Rental payment/i);
  await expect(entries.filter({ hasText: "Security returned" })).toContainText(/Deposit return/i);
  await expect(balance).toHaveText(/^RM\s*0(?:\.00)?$/);
  await expect(held).toHaveText(/^RM\s*0(?:\.00)?$/);
  await expect(charges.getByText(/^Paid$/i)).toBeVisible();

  await page.getByRole("link", { name: "View booking" }).click();
  const summary = card.getByRole("region", { name: "Payments" });
  await expect(summary.getByText(/^Paid$/i)).toBeVisible();
  await expect(summary.getByText("Rental paid").locator("..")).toContainText(/RM\s*120\.00/);
  await card.getByRole("link", { name: "View on calendar" }).click();
  await page.getByRole("button", { name: "View Toyota Vios on " + pickupDate }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Payments" }).click();
  await expect(page).toHaveURL("/admin/payments?reference=" + reference);
  await expect(entries).toHaveCount(4);
});

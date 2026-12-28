import { showTrip } from "./customer-request";
import { readFile } from "node:fs/promises";
import { expect, test, type Page, type Request } from "@playwright/test";
import sharp from "sharp";
import { defaultTrip } from "../../src/lib/rental";
import { closeWhatsApp, inspectDraft, openWhatsApp } from "./whatsapp";
import { signIn } from "./staff-login";

const recordPath = "/admin/payments/record";
const setupPath = "/admin/payments/setup";
const optionsPath = (reference: string) => "/admin/bookings/whatsapp/options?reference=" + encodeURIComponent(reference);
const preparePath = "/admin/bookings/whatsapp/prepare";
const qrPath = "/admin/bookings/whatsapp/qr";
const pdfPath = (reference: string, type: "invoice" | "receipt") =>
  "/admin/payments/pdf?" + new URLSearchParams({ reference, type });
const chatPath = (reference: string, document: "invoice" | "receipt") =>
  "/admin/bookings/whatsapp?" + new URLSearchParams({ reference, document });
const requestPath = (reference: string, amount: string, version: string) =>
  "/admin/bookings/whatsapp?" + new URLSearchParams({ reference, document: "request", amount, version });

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

const testBank = { name: "Local Test Bank", holder: "Test Fleet Only", account: "0000000001" };

async function saveAndReloadBank(page: Page) {
  const save = page.getByRole("button", { name: "Save payment details" });
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "I verified these payment details" })).toHaveCount(0);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByRole("status").filter({ hasText: "Payment details saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Bank name")).toHaveValue(testBank.name);
  await expect(page.getByLabel("Account holder")).toHaveValue(testBank.holder);
  await expect(page.getByLabel("Account number")).toHaveValue(testBank.account);
}

async function setupTestBank(page: Page) {
  await page.goto(setupPath);
  await expect(page.getByRole("heading", { name: "Payment setup" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Verify changes" })).toHaveCount(0);
  await expect(page.getByText("Add bank details", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Choose QR image", { exact: true })).toHaveCount(0);
  const save = page.getByRole("button", { name: "Save payment details" });
  const account = page.getByLabel("Account number");
  const upload = page.getByLabel("Merchant QR", { exact: true });
  const preview = page.getByRole("img", { name: "Merchant QR preview" });
  // Exercise image decoding without using real merchant or banking information.
  const qr = {
    name: "test-merchant.png", mimeType: "image/png",
    buffer: await sharp({ create: { width: 256, height: 256, channels: 3, background: "#102e26" } }).png().toBuffer(),
  };

  await expect(save).toBeDisabled();
  await upload.setInputFiles(qr);
  await expect(preview).toBeVisible();
  await expect(save).toBeEnabled();
  await page.getByRole("button", { name: "Remove QR" }).click();
  await expect(save).toBeDisabled();

  await page.getByLabel("Bank name").fill(testBank.name);
  await page.getByLabel("Account holder").fill(testBank.holder);
  await expect(save).toBeDisabled();
  await account.fill("123");
  await expect(save).toBeDisabled();
  await account.fill("0000-0000-01");
  await expect(save).toBeEnabled();

  await upload.setInputFiles({ name: "invalid.txt", mimeType: "text/plain", buffer: Buffer.from("not a QR") });
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "Reset upload" }).click();
  await saveAndReloadBank(page);
  await expect(preview).toHaveCount(0);
  return qr;
}

async function mockDeviceSharing(page: Page) {
  // Capture the in-memory file at the device share boundary. Never call the real share menu.
  await page.evaluate(() => {
    const blockClipboard = async () => { throw new Error("Clipboard access is disabled in this test"); };
    Object.defineProperties(navigator, {
      clipboard: { value: { writeText: blockClipboard, write: async (items: ClipboardItem[]) => {
        if (items.length !== 1) throw new Error("Expected one payment image");
        const file = await items[0].getType("image/png");
        if (document.body.dataset.copyMode === "deny") {
          throw new DOMException("Clipboard denied by test", "NotAllowedError");
        }
        if (document.body.dataset.copyMode === "pause") {
          document.body.dataset.copyPending = "yes";
          await new Promise<void>(resolve => {
            document.addEventListener("finish-test-copy", () => resolve(), { once: true });
          });
        }
        document.body.dataset.copied = Array.from(new Uint8Array(await file.slice(0, 8).arrayBuffer())).join(",");
      } } },
      canShare: { value: (data: ShareData) => data.files?.length === 1 &&
        ["application/pdf", "image/png"].includes(data.files[0].type) },
      share: { value: async (data: ShareData) => {
        if (data.files?.length !== 1) throw new Error("Expected one shared file");
        const file = data.files[0];
        const signature = file.type === "image/png"
          ? Array.from(new Uint8Array(await file.slice(0, 8).arrayBuffer())).join(",")
          : await file.slice(0, 5).text();
        document.body.dataset.message = data.text ?? "";
        document.body.dataset.shared = [file.name, file.type, signature].join("|");
      } },
    });
  });
}

async function checkDepositRequest(page: Page, reference: string) {
  await mockDeviceSharing(page);
  const options = await page.request.get(optionsPath(reference), { maxRedirects: 0 });
  expect(options.status()).toBe(200);
  expect(options.headers()["cache-control"]).toContain("no-store");
  const { version } = await options.json();
  expect(typeof version).toBe("string");
  let preparations = 0;
  let downloads = 0;
  const countPreparation = (request: Request) => {
    if (new URL(request.url()).pathname === preparePath) preparations++;
  };
  const countDownload = () => { downloads++; };
  page.on("request", countPreparation);
  page.on("download", countDownload);
  const dialog = await openWhatsApp(page, page);
  await expect(dialog.getByRole("combobox", { name: "Document" })).toHaveValue("request");
  const amount = dialog.getByLabel("Booking deposit (RM)");
  const download = dialog.getByRole("link", { name: "Download PDF" });
  const draft = dialog.getByRole("link", { name: "Request payment", exact: true });

  async function checkTextLink(value: string) {
    await expect(draft).toBeVisible();
    await expect(draft).toHaveAttribute("target", "_blank");
    await expect(draft).toHaveAttribute("rel", "noopener noreferrer");
    await expect(draft).toHaveAttribute("href", /^\/admin\/bookings\/whatsapp\?/);
    const href = (await draft.getAttribute("href"))!;
    const url = new URL(href, page.url());
    expect(url.origin).toBe(new URL(page.url()).origin);
    const expected = new URL(requestPath(reference, value, version), page.url());
    expect([...url.searchParams].sort()).toEqual([...expected.searchParams].sort());
    // Inspect the local redirect only. Never click the link or follow it to WhatsApp.
    const response = await page.request.get(href, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
    const chat = new URL(response.headers().location);
    expect(chat.origin + chat.pathname).toBe("https://wa.me/60120009999");
    const text = chat.searchParams.get("text")!;
    expect(text).toContain(reference);
    expect(text).toContain("Toyota Vios");
    expect(text).toMatch(/booking deposit/i);
    expect(text).toContain("RM " + value);
    expect(text).toContain(testBank.name);
    expect(text).toContain(testBank.holder);
    expect(text).toContain(testBank.account);
    expect(text).not.toMatch(/Private booking instruction|https?:|\/admin\//i);
    return text;
  }

  for (const invalid of ["", "0", "120.01"]) {
    await amount.fill(invalid);
    await expect(draft).toHaveCount(0);
  }
  await amount.fill("40.50");
  const message = await checkTextLink("40.50");
  await expect(download).toHaveCount(0);
  expect(preparations).toBe(0);
  expect(downloads).toBe(0);
  page.off("request", countPreparation);
  page.off("download", countDownload);

  const prepare = (kind: string, amount: string, origin = new URL(page.url()).origin) =>
    page.request.post(preparePath, {
      headers: { Origin: origin }, data: { reference, version, kind, amount }, maxRedirects: 0,
    });
  expect((await prepare("request", "40.50", "https://other.invalid")).status()).toBe(403);
  for (const invalid of ["", "0", "40.501", "120.01"]) {
    const response = await page.request.get(requestPath(reference, invalid, version), { maxRedirects: 0 });
    expect(response.status()).toBe(400);
    expect((await prepare("request", invalid)).status()).toBe(400);
  }
  for (const kind of ["invoice", "receipt"]) {
    expect((await prepare(kind, "")).status()).toBe(409);
  }

  await dialog.getByRole("button", { name: "Prepare PDF" }).click();
  await dialog.getByRole("button", { name: "Share PDF" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", reference + "-request.pdf|application/pdf|%PDF-");
  await expect(page.locator("body")).toHaveAttribute("data-message", message);
  await expect(download).toHaveAttribute("href", /^blob:/);
  const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.pdf$/i);
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe("%PDF-");
  // Editing the amount updates the text immediately and discards the obsolete PDF.
  await amount.fill("41.50");
  await expect(download).toHaveCount(0);
  expect(await checkTextLink("41.50")).not.toContain("RM 40.50");
  await amount.fill("");
  await expect(draft).toHaveCount(0);
  await closeWhatsApp(dialog);
}

async function checkQrRequest(page: Page, reference: string, qr: Awaited<ReturnType<typeof setupTestBank>>) {
  // Adding the optional QR must preserve the existing bank account.
  await page.goto(setupPath);
  await page.getByLabel("Merchant QR", { exact: true }).setInputFiles(qr);
  const preview = page.getByRole("img", { name: "Merchant QR preview" });
  await expect(preview).toBeVisible();
  await saveAndReloadBank(page);
  await expect(preview).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  await page.goto("/admin/payments?reference=" + reference);
  await mockDeviceSharing(page);
  const adminUrl = page.url();
  const origin = new URL(adminUrl).origin;
  const chatRequests: Request[] = [];
  const sends: Request[] = [];
  // Stop at the local handoff. A 204 keeps the current tab open without following a redirect.
  await page.context().route(url => url.origin === origin && url.pathname === "/admin/bookings/whatsapp", route => {
    chatRequests.push(route.request());
    return route.fulfill({ status: 204 });
  });
  await page.context().route(url => url.origin === origin && url.pathname === "/admin/bookings/whatsapp/send", route => {
    sends.push(route.request());
    return route.abort();
  });
  const pdfRequests: string[] = [];
  const trackPdf = (request: Request) => {
    if (new URL(request.url()).pathname === preparePath) pdfRequests.push(request.url());
  };
  page.on("request", trackPdf);
  const options = page.waitForResponse("**" + optionsPath(reference));
  const dialog = await openWhatsApp(page, page);
  const { version, hasQR } = await (await options).json();
  expect(hasQR).toBe(true);
  const amount = dialog.getByLabel("Booking deposit (RM)");
  const imagePreview = dialog.getByRole("img", { name: "Payment QR preview" });
  const share = dialog.getByRole("button", { name: "Share QR via WhatsApp", exact: true, disabled: false });
  const requestPayment = dialog.getByRole("button", { name: "Request payment", exact: true });
  const body = page.locator("body");
  await expect(requestPayment).toHaveCount(0);
  for (const value of ["38.50", "40.50"]) {
    const image = page.waitForResponse("**" + qrPath);
    await amount.fill(value);
    const response = await image;
    expect(response.request().method()).toBe("POST");
    expect(response.request().postDataJSON()).toEqual({ reference, version, kind: "request", amount: value });
    expect(response.status()).toBe(200);
    await expect(imagePreview).toBeVisible();
    await share.click();
    await expect(body).toHaveAttribute("data-shared", /\|image\/png\|137,80,78,71,13,10,26,10$/);
    await expect(body).toHaveAttribute("data-message", new RegExp("RM " + value.replace(".", "\\.")));
    const caption = await body.getAttribute("data-message");
    for (const field of [reference, testBank.name, testBank.holder, testBank.account]) {
      expect(caption).toContain(field);
    }
    expect(caption).toMatch(/deposit/i);
    expect(caption).toMatch(/\bQR\b/i);
    expect(caption).not.toMatch(/Private booking instruction|\/admin\/|\.pdf/i);
    await expect(body).not.toHaveAttribute("data-copied", /.+/);
    await expect(requestPayment).toBeEnabled();
    if (value === "38.50") {
      await page.evaluate(() => { document.body.dataset.copyMode = "deny"; });
      await requestPayment.click();
      await expect(dialog.getByRole("alert")).toContainText(/couldn[’']t copy/i);
      await expect(dialog.getByRole("link", { name: "Open customer chat", exact: true })).toBeVisible();
      await expect(body).not.toHaveAttribute("data-copied", /.+/);
      await expect(page).toHaveURL(adminUrl);
      expect(chatRequests).toHaveLength(0);
      expect(sends).toHaveLength(0);
      await page.evaluate(() => { delete document.body.dataset.copyMode; });
      // The standalone copy action must still work without navigating.
      await dialog.getByRole("button", { name: "Copy QR image" }).click();
      await expect(body).toHaveAttribute("data-copied", "137,80,78,71,13,10,26,10");
      await expect(dialog.getByText(/QR image copied/)).toBeVisible();
      expect(chatRequests).toHaveLength(0);
      await page.evaluate(() => { delete document.body.dataset.copied; });
    } else {
      // Hold the mock write open to verify navigation waits for successful copying.
      await page.evaluate(() => { document.body.dataset.copyMode = "pause"; });
      await requestPayment.click();
      await expect(body).toHaveAttribute("data-copy-pending", "yes");
      expect(chatRequests).toHaveLength(0);
      await page.evaluate(() => { document.dispatchEvent(new Event("finish-test-copy")); });
      await expect(body).toHaveAttribute("data-copied", "137,80,78,71,13,10,26,10");
      await expect.poll(() => chatRequests.length).toBe(1);
      const handoff = chatRequests[0];
      expect(handoff.isNavigationRequest()).toBe(true);
      expect(handoff.frame()).toBe(page.mainFrame());
      expect(handoff.method()).toBe("GET");
      const path = requestPath(reference, value, version) + "&media=qr";
      expect(handoff.url()).toBe(origin + path);
      expect(await inspectDraft(page, path, reference, "60120009999")).toBe(caption);
    }
    // Clearing the amount must immediately prevent sharing the old image.
    await amount.fill("");
    await expect(share).toHaveCount(0);
    await expect(imagePreview).toHaveCount(0);
    await expect(requestPayment).toHaveCount(0);
  }
  await closeWhatsApp(dialog);
  expect(sends).toHaveLength(0);
  page.off("request", trackPdf);
  expect(pdfRequests).toEqual([]);
  // Use the version issued after changing settings so recording money is what invalidates it.
  return version;
}

test("payments, setup, recording and admin PDF routes require a staff session", async ({ page, baseURL }) => {
  await page.goto("/admin/payments");
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  await page.goto(setupPath);
  await expect(page).toHaveURL(/\/admin\/login/);
  const save = await page.request.post(setupPath + "/save", { maxRedirects: 0 });
  expect(save.status()).toBe(401);
  const response = await page.request.post(recordPath, {
    headers: { Origin: new URL(baseURL!).origin }, data: {}, maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
  const pdf = await page.request.get(pdfPath("GM-123456789ABC", "invoice"), { maxRedirects: 0 });
  expect(pdf.status()).toBe(401);
  const draft = await page.request.get(chatPath("GM-123456789ABC", "receipt"), { maxRedirects: 0 });
  expect(draft.status()).toBe(401);
  const request = await page.request.get(requestPath("GM-123456789ABC", "40.50", "0".repeat(64)), { maxRedirects: 0 });
  expect(request.status()).toBe(401);
  const options = await page.request.get(optionsPath("GM-123456789ABC"), { maxRedirects: 0 });
  expect(options.status()).toBe(401);
  const prepare = await page.request.post(preparePath, {
    headers: { Origin: new URL(baseURL!).origin }, data: {}, maxRedirects: 0,
  });
  expect(prepare.status()).toBe(401);
  const qr = await page.request.post(qrPath, {
    headers: { Origin: new URL(baseURL!).origin }, data: {}, maxRedirects: 0,
  });
  expect(qr.status()).toBe(401);
  const send = await page.request.post("/admin/bookings/whatsapp/send", {
    headers: { Origin: new URL(baseURL!).origin }, data: {}, maxRedirects: 0,
  });
  expect(send.status()).toBe(401);
});

test("a booking deposit reduces rent while a separate security deposit can be held and returned", async ({ page, browser, baseURL }) => {
  await page.goto("/admin/login");
  await signIn(page);
  await expect(page).toHaveURL(/\/admin\/bookings/);
  const crossSite = await page.request.post(recordPath, {
    headers: { Origin: "https://other.invalid", "Sec-Fetch-Site": "cross-site" },
    data: {}, maxRedirects: 0,
  });
  expect(crossSite.status()).toBe(403);
  const qr = await setupTestBank(page);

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
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      group.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    expect(download.suggestedFilename()).toContain(reference);
    expect(download.suggestedFilename().toLowerCase()).toContain(kind);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const bytes = await readFile(await download.path());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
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
  expect((await page.request.get(pdfPath(reference, "receipt"), { maxRedirects: 0 })).status()).toBe(409);
  expect((await page.request.get(chatPath(reference, "receipt"), { maxRedirects: 0 })).status()).toBe(409);
  expect((await page.request.get(chatPath(reference, "invoice"), { maxRedirects: 0 })).status()).toBe(409);
  await checkDepositRequest(page, reference);
  await checkPdf("invoice");
  const version = await checkQrRequest(page, reference, qr);
  await page.reload();
  await expect(charges.getByText(/^Unpaid$/i)).toBeVisible();
  await expect(entries).toHaveCount(0);
  await record("advance", "40.50", "Reservation transfer");
  await expect(balance).toHaveText(/^RM\s*79\.50$/);
  await checkPdf("receipt");
  const stale = pdfPath(reference, "receipt") + "&version=" + "0".repeat(64);
  expect((await page.request.get(stale, { maxRedirects: 0 })).status()).toBe(409);
  const staleDraft = await page.request.post(preparePath, {
    headers: { Origin: new URL(page.url()).origin }, maxRedirects: 0,
    data: { reference, version, kind: "request", amount: "40.50" },
  });
  expect(staleDraft.status()).toBe(409);
  const staleLink = await page.request.get(requestPath(reference, "40.50", version), { maxRedirects: 0 });
  expect(staleLink.status()).toBe(409);
  await mockDeviceSharing(page);
  const downloaded: string[] = [];
  page.on("download", item => downloaded.push(item.suggestedFilename()));
  const dialog = await openWhatsApp(page, page);
  const documentType = dialog.getByRole("combobox", { name: "Document" });
  await expect(documentType).toHaveValue("receipt");
  const share = dialog.getByRole("button", { name: "Share PDF" });
  await share.click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", reference + "-receipt.pdf|application/pdf|%PDF-");
  await expect(page.locator("body")).toHaveAttribute("data-message", "");
  await documentType.selectOption("invoice");
  await expect(documentType).toHaveValue("invoice");
  await share.click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", reference + "-invoice.pdf|application/pdf|%PDF-");
  expect(downloaded).toEqual([]);
  await closeWhatsApp(dialog);

  // Inspect the local redirect without opening WhatsApp or sending a document.
  for (const kind of ["invoice", "receipt"] as const) {
    const text = await inspectDraft(page, chatPath(reference, kind), reference, "60120009999");
    expect(text.toLowerCase()).toContain(kind);
    expect(text).not.toMatch(/Reservation transfer|Private booking instruction|https?:|\/admin\/|[+]60 /i);
  }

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
  async function expectRowAmounts(paid: string, balance: string, held: string) {
    const amounts = { total: "120.00", bookingDeposit: "40.50", paid, balance, held };
    for (const [key, amount] of Object.entries(amounts)) {
      const field = row.locator(`[data-amount="${key}"]`);
      await expect(field).toBeVisible();
      await expect(field).toHaveText("RM " + amount);
    }
  }
  await expectRowAmounts("40.50", "79.50", "100.00");
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 800 });
  await expectRowAmounts("40.50", "79.50", "100.00");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize(desktop);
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

  await page.getByRole("link", { name: "All payments" }).click();
  await filters.getByRole("link", { name: "Paid", exact: true }).click();
  await expectRowAmounts("120.00", "0.00", "0.00");
  await row.getByRole("link").click();
  await page.getByRole("link", { name: "View booking" }).click();
  const summary = card.getByRole("region", { name: "Payments" });
  await expect(summary.getByText(/^Paid$/i)).toBeVisible();
  await expect(summary.getByText("Rental paid").locator("..")).toContainText(/RM\s*120\.00/);
  await card.getByRole("link", { name: "View on calendar" }).click();
  await page.getByRole("button", { name: "View Toyota Vios on " + pickupDate }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Payments" }).click();
  await expect(page).toHaveURL("/admin/payments?reference=" + reference);
  await expect(entries).toHaveCount(4);

  // Verify both files from a fresh customer browser without the staff login.
  const guest = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    await guest.route("**/*", route =>
      new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    const customer = await guest.newPage();
    await customer.goto("/request-status");
    await customer.getByLabel("Request reference").fill(reference);
    await customer.getByRole("button", { name: "Check status" }).click();
    await expect(customer.getByRole("heading", { name: "Confirmed" })).toBeVisible();
    await expect(customer.getByRole("button", { name: /Download (invoice|receipt)/i })).toHaveCount(0);
    const denied = await customer.request.post("/api/requests/document", {
      headers: { Origin: baseURL! }, data: { reference, type: "receipt", phone: "0120000001" },
    });
    expect(denied.status()).toBe(404);
    expect(denied.headers()["cache-control"]).toContain("no-store");
    await showTrip(customer, "0120009999");
    for (const kind of ["invoice", "receipt"]) {
      const [download] = await Promise.all([
        customer.waitForEvent("download"),
        customer.getByRole("button", { name: "Download " + kind }).click(),
      ]);
      expect(download.suggestedFilename()).toBe(reference + "-" + kind + ".pdf");
      expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");
    }
    await customer.getByRole("button", { name: "Hide trip details" }).click();
    await expect(customer.getByRole("button", { name: /Download (invoice|receipt)/i })).toHaveCount(0);
    await expect(customer.getByText("Private booking instruction")).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

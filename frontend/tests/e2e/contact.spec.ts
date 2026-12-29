import { expect, test, type Page } from "@playwright/test";
import { submitLogin } from "./staff-login";

test.beforeEach(async ({ context, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
});

const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main", exact: true });
const fits = async (page: Page) =>
  // The admin sidebar animates closed as we cross its mobile breakpoint.
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("mobile menu, footer and FAQ open contact separately from pickup locations", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.locator("#support").getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/contact");
  const menu = page.getByRole("button", { name: "Open menu" });
  await menu.click();
  await mainNav(page).getByRole("link", { name: "Contact", exact: true }).click();
  await expect(page).toHaveURL("/contact");
  await expect(page.getByRole("heading", { name: "Contact us" })).toBeVisible();
  await expect(page.locator("#support").getByRole("button", { name: "Send message" })).toBeVisible();
  await expect(page.locator('a[href^="tel:"], a[href^="mailto:"], a[href^="https://wa.me/"]')).toHaveCount(0);
  await fits(page);
  await menu.click();
  await expect(mainNav(page).getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("aria-current", "page");
  await mainNav(page).getByRole("link", { name: "Locations", exact: true }).click();
  await expect(page).toHaveURL("/locations");
  await expect(page.getByRole("heading", { name: "Pickup locations" })).toBeVisible();
  await fits(page);
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Customer service" }).click();
  await expect(page).toHaveURL("/contact");
  await page.goto("/faq");
  await page.getByRole("link", { name: "Contact customer service" }).click();
  await expect(page).toHaveURL("/contact");
  await page.goto("/contact-us");
  await expect(page).toHaveURL("/contact");
  await page.goto("/contact#support");
  await expect(page.locator("#support")).toBeInViewport();
  await expect(page.getByRole("link", { name: "Pickup locations", exact: true }).first()).toHaveAttribute("href", "/locations");
});

test("a customer's message reaches the private inbox with a reference and can be resolved", async ({ page, browser, baseURL }) => {
  await page.goto("/admin/enquiries");
  await expect(page).toHaveURL("/admin/login");
  await page.goto("/contact");
  const send = page.getByRole("button", { name: "Send message" });
  await page.getByLabel("Your name", { exact: true }).fill("Sample renter");
  const contact = page.getByLabel("Phone number or email", { exact: true });
  await contact.fill("wrong");
  await page.getByLabel("Message", { exact: true }).fill("Do you deliver to hotels?\nTwo child seats, please.");
  await send.click();
  await expect(page.getByRole("form").getByRole("alert")).toContainText(/phone number or email/i);
  await contact.fill("hello@example.test");
  await send.click();
  await expect(page.getByRole("heading", { name: "Message received" })).toBeVisible();
  const reference = await page.getByText(/^EN-[A-F0-9]{12}$/).innerText();
  await expect(page).toHaveURL("/contact");
  await expect(page.getByRole("link", { name: "Track a request", exact: true }).first()).toHaveAttribute("href", "/request-status");
  await fits(page);
  const staff = await browser.newPage({ baseURL });
  try {
    await staff.goto("/admin/login");
    await submitLogin(staff);
    await expect(staff).toHaveURL("/admin/dashboard");
    await staff.getByRole("main").getByRole("link", { name: /open messages?/i }).click();
    await expect(staff).toHaveURL("/admin/enquiries");
    const row = staff.getByRole("article").filter({ hasText: reference });
    await expect(row).toContainText("Sample renter");
    await expect(row).toContainText("Two child seats, please.");
    await expect(row.getByRole("link", { name: "Email" })).toHaveAttribute("href", /^mailto:hello@example\.test/);
    await row.getByRole("button", { name: "Mark resolved" }).click();
    await expect(row).toHaveCount(0);
    await staff.getByRole("link", { name: "Resolved", exact: true }).click();
    await expect(row).toBeVisible();
    await staff.setViewportSize({ width: 360, height: 800 });
    await fits(staff);
    await row.getByRole("button", { name: "Reopen" }).click();
    await expect(row).toHaveCount(0);
    await staff.getByRole("link", { name: "Open", exact: true }).click();
    await row.getByRole("button", { name: /Delete message/ }).click();
    const dialog = staff.getByRole("dialog", { name: /Delete message/ });
    await expect(dialog.getByRole("button", { name: "Delete permanently" })).toBeDisabled();
    await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
    await dialog.getByRole("button", { name: "Delete permanently" }).click();
    await expect(row).toHaveCount(0);
  } finally {
    await staff.close();
  }
});

test("a lost response preserves the message and lets the customer retry without a duplicate", async ({ page }) => {
  const attempts: string[] = [];
  await page.route("**/api/enquiries", async route => {
    attempts.push(route.request().postDataJSON().requestId);
    if (attempts.length === 1) return route.abort();
    await route.fulfill({ status: 201, json: { reference: "EN-123456ABCDEF" } });
  });
  await page.goto("/contact");
  await page.getByLabel("Your name", { exact: true }).fill("Sample visitor");
  await page.getByLabel("Phone number or email", { exact: true }).fill("012 345 6789");
  const message = page.getByLabel("Message", { exact: true });
  await message.fill("Is airport pickup available?");
  const send = page.getByRole("button", { name: "Send message" });
  await send.click();
  await expect(page.getByRole("form").getByRole("alert")).toContainText("couldn’t confirm delivery");
  await expect(message).toHaveValue("Is airport pickup available?");
  await send.click();
  await expect(page.getByText("EN-123456ABCDEF")).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toBe(attempts[0]);
  await page.getByRole("button", { name: "Send another message" }).click();
  await expect(message).toHaveValue("");
});

test("WhatsApp alerts have private, editable admin settings and a missing sender never blocks the form", async ({ page, browser, baseURL }) => {
  await page.goto("/admin/login");
  await submitLogin(page);
  await expect(page).toHaveURL("/admin/dashboard");
  await page.goto("/admin/enquiries");
  const summary = page.locator("summary").filter({ hasText: "WhatsApp alerts" });
  await expect(summary).toContainText("Off");
  await summary.click();
  const panel = page.locator("details").filter({ has: summary });
  await expect(panel.getByText("WhatsApp alerts cannot send yet.")).toBeVisible();
  const enabled = panel.getByLabel("Enable WhatsApp alerts");
  const number = panel.getByLabel("Admin WhatsApp number");
  const save = panel.getByRole("button", { name: "Save alert settings" });
  await enabled.check();
  await save.click();
  await expect(panel.getByRole("alert")).toContainText("valid WhatsApp number");
  await number.fill("012 345 6789");
  await save.click();
  await expect(panel.getByText("Alert settings saved.")).toBeVisible();
  await expect(summary).toContainText("Setup required");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.reload();
  await summary.click();
  await expect(number).toHaveValue("+60123456789");
  await expect(enabled).toBeChecked();
  await fits(page);

  const guest = await browser.newPage({ baseURL });
  try {
    await guest.goto("/contact");
    expect(await guest.content()).not.toContain("60123456789");
    await guest.getByLabel("Your name").fill("Private alert test");
    await guest.getByLabel("Phone number or email").fill("guest@example.test");
    await guest.getByLabel("Message", { exact: true }).fill("Can we meet at the terminal?");
    const sent = guest.waitForResponse(res => res.url().endsWith("/api/enquiries"));
    await guest.getByRole("button", { name: "Send message" }).click();
    const result = await (await sent).json();
    expect(result).toEqual({ reference: expect.stringMatching(/^EN-[A-F0-9]{12}$/) });
    await expect(guest.getByText(result.reference)).toBeVisible();
    await page.reload();
    const row = page.getByRole("article").filter({ hasText: result.reference });
    await expect(row).toContainText("WhatsApp skipped");
    await summary.click();
    await enabled.uncheck();
    await number.clear();
    await save.click();
    await expect(summary).toContainText("Off");
    await page.reload();
    await summary.click();
    await expect(number).toHaveValue("");
    await expect(enabled).not.toBeChecked();
  } finally {
    await guest.close();
  }
});

import { expect, type Locator, type Page } from "@playwright/test";

export function draftPath(reference: string) {
  return "/admin/bookings/whatsapp?reference=" + encodeURIComponent(reference);
}

export async function openWhatsApp(page: Page, container: Page | Locator) {
  await container.getByRole("button", { name: "Send via WhatsApp", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Send via WhatsApp", exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function closeWhatsApp(dialog: Locator) {
  await dialog.getByRole("button", { name: "Close WhatsApp", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

// Inspect the local response only. The browser must never follow this redirect in a test.
export async function inspectDraft(page: Page, path: string, reference: string, number: string) {
  expect(path.startsWith(draftPath(reference))).toBe(true);
  const response = await page.request.get(path, { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  const destination = new URL(response.headers().location);
  expect(destination.origin).toBe("https://wa.me");
  expect(destination.pathname).toBe("/" + number);
  expect([...destination.searchParams.keys()]).toEqual(["text"]);
  const text = destination.searchParams.get("text")!;
  expect(text).toContain(reference);
  expect(text).not.toContain(number);
  return text;
}

export async function confirmationDraft(page: Page, container: Locator, reference: string, number: string) {
  const dialog = await openWhatsApp(page, container);
  const link = dialog.getByRole("link", { name: "Open confirmation in WhatsApp", exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("href", draftPath(reference));
  await closeWhatsApp(dialog);
  return inspectDraft(page, draftPath(reference), reference, number);
}

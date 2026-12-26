import { expect, type Locator, type Page } from "@playwright/test";

export function draftPath(reference: string) {
  return "/admin/bookings/whatsapp?reference=" + encodeURIComponent(reference);
}

// Inspect the local response only. The browser must never follow this redirect in a test.
export async function confirmationDraft(page: Page, container: Locator, reference: string, number: string) {
  const link = container.getByRole("link", { name: "Send via WhatsApp", exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("href", draftPath(reference));
  const response = await page.request.get(draftPath(reference), { maxRedirects: 0 });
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

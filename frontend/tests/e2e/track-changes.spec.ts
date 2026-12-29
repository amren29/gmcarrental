import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { dayLabel } from "../../src/lib/format-trip";
import { defaultTrip, withDuration } from "../../src/lib/rental";
import { customerFields } from "../request-fields";
import { signIn } from "./staff-login";
import { inspectDraft } from "./whatsapp";

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test("mobile trip edits go to staff for confirmed bookings and WhatsApp drafts reflect each decision", async ({ page, browser, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const trip = defaultTrip(new Date(Date.now() + 285 * 86_400_000));
  const phone = "0120002950";
  const response = await page.request.post("/api/requests", {
    headers: { Origin: baseURL! },
    data: {
      requestId: randomUUID(), name: "Mobile trip edit", phone, vehicleId: "v1",
      trip, revision: 0, ...customerFields,
    },
  });
  expect(response.status()).toBe(201);
  const { reference } = await response.json();

  await page.goto("/request-status");
  await page.getByLabel("Request reference").fill(reference);
  await page.getByRole("button", { name: "Check status" }).tap();
  await page.getByRole("button", { name: "Edit trip", exact: true }).tap();
  const dropOff = page.getByLabel("Drop-off date", { exact: true });
  await expect(dropOff).toHaveCount(0);
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Continue", exact: true }).tap();
  await expect(dropOff).toHaveValue(trip.returnDate);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const revised = withDuration(trip, 4);
  await page.getByRole("combobox", { name: "Car", exact: true }).selectOption("v3");
  await page.getByRole("combobox", { name: "Drop-off location", exact: true }).selectOption("9");
  await dropOff.fill(revised.returnDate);
  await page.getByLabel("Destination", { exact: true }).fill("Lahad Datu");
  await expect(page.getByRole("radio", { name: "Outside Sandakan" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Sandakan", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Review changes" }).tap();
  // Four days at RM85 plus RM50 per day outside Sandakan.
  await expect(page.getByRole("main")).toContainText("RM 540");
  await page.getByRole("checkbox", { name: /I agree to the rental terms/ }).check();
  await page.getByRole("button", { name: "Save changes" }).tap();
  await expect(page.getByText("Trip updated. Your request is still pending.")).toBeVisible();
  const ticket = page.locator(".rental-ticket");
  await expect(ticket).toContainText(reference);
  await expect(ticket).toContainText(dayLabel(revised.returnDate));
  await expect(ticket.locator(".totals .total")).toContainText("RM 540");
  await expect(page).toHaveURL("/request-status");

  const staff = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    await staff.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    const inbox = await staff.newPage();
    await inbox.goto("/admin/login");
    await signIn(inbox);
    await expect(inbox).toHaveURL("/admin/bookings");
    const card = inbox.getByRole("article").filter({ hasText: reference });
    await expect(card).toHaveCount(1);
    const row = card.locator("details.request-row > summary");
    await row.click();
    await expect(card).toContainText("Perodua Myvi · 4 days");
    await expect(card).toContainText("Sandakan City Centre");
    await expect(card).toContainText("Lahad Datu");
    const returnAt = (date: string) => card.locator("time[datetime='" + date + "T" + revised.returnTime + ":00+08:00']");
    await expect(returnAt(revised.returnDate)).toBeVisible();
    await expect(card.getByText("Estimate", { exact: true }).locator("..")).toContainText("RM 540");
    await card.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(card.getByText("confirmed", { exact: true })).toBeVisible();

    async function requestExtension(days: number, current: string, proposed: string) {
      const original = withDuration(trip, days - 1);
      await page.getByRole("button", { name: "Refresh status" }).tap();
      await expect(page.getByRole("heading", { name: "Confirmed", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit trip", exact: true }).tap();
      await expect(dropOff).toHaveValue(original.returnDate);
      await dropOff.fill(withDuration(trip, days).returnDate);
      await page.getByRole("button", { name: "Review changes" }).tap();
      await expect(page.getByRole("main")).toContainText(proposed);
      await page.getByRole("checkbox", { name: /I agree to the rental terms/ }).check();
      await page.getByRole("button", { name: "Request changes" }).tap();
      await expect(page.getByText(/Change request sent/)).toBeVisible();
      await expect(ticket.locator(".totals .total")).toContainText(current);

      // Start with the whole queue, clearing the direct reference from the last decision.
      await inbox.goto("/admin/bookings");
      await inbox.getByRole("link", { name: /Change requests/i }).click();
      await expect(inbox).toHaveURL(/\bstatus=changes\b/);
      await row.click();
      await expect(card.getByText("Current total", { exact: true }).locator("..")).toContainText(current);
      await expect(card.getByText("Proposed total", { exact: true }).locator("..")).toContainText(proposed);
      await expect(returnAt(original.returnDate)).toBeVisible();
    }

    const extended = withDuration(trip, 5);
    const update = { name: "Send update via WhatsApp", exact: true };
    async function checkDecision(outcome: "approved" | "declined") {
      await expect(inbox).toHaveURL(/\bstatus=changes\b/);
      const link = inbox.getByRole("status").getByRole("link", update);
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      const path = (await link.getAttribute("href"))!;
      const text = await inspectDraft(inbox, path, reference, "6" + phone);
      expect(text.toLowerCase()).toContain(outcome);
      expect(text).toContain("Perodua Myvi");
      expect(text).toContain(dayLabel(extended.returnDate));
      expect(text).toMatch(/RM\s*675/);
      if (outcome === "declined") {
        expect(text.toLowerCase()).toContain("remains confirmed");
        expect(text).not.toMatch(/RM\s*810/);
      }
      await inbox.goto("/admin/bookings?reference=" + reference);
      await expect(card.getByRole("link", update)).toHaveAttribute("href", path);
      await expect(card).toContainText("Perodua Myvi · 5 days");
      await expect(returnAt(extended.returnDate)).toBeVisible();
      await expect(card.getByText("Estimate", { exact: true }).locator("..")).toContainText("RM 675");
      return path;
    }

    await requestExtension(5, "RM 540", "RM 675");
    await card.getByRole("button", { name: "Approve changes" }).click();
    const approvedPath = await checkDecision("approved");
    // The customer session cannot use a copied staff link. A draft also cannot
    // be redirected to a different recipient by adding a phone parameter.
    expect((await page.request.get(approvedPath, { maxRedirects: 0 })).status()).toBe(401);
    expect((await inbox.request.get(approvedPath + "&phone=0120002000", { maxRedirects: 0 })).status()).toBe(400);
    await requestExtension(6, "RM 675", "RM 810");
    await card.getByRole("button", { name: "Decline changes" }).click();
    await checkDecision("declined");
    const stale = await inbox.request.get(approvedPath, { maxRedirects: 0 });
    expect(stale.status()).toBe(409);
    expect(stale.headers().location).toBeUndefined();
  } finally {
    await staff.close();
  }
});

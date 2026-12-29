import { fillTrip, reviewRequest } from "./customer-request";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { defaultTrip, tripQuery, withDuration } from "../../src/lib/rental";
import { signIn } from "./staff-login";

test.use({ viewport: { width: 1440, height: 960 } });

async function saveCar(staff: Page) {
  await staff.getByRole("button", { name: "Save car" }).click();
  await expect(staff.getByRole("status").filter({ hasText: /Car (added|saved)\./ })).toBeVisible();
}

async function setRates(staff: Page, daily: number, weekly: number, monthly: number, deposit: number) {
  await staff.getByLabel("Daily rate (RM)").fill(String(daily));
  await staff.getByLabel("Weekly rate (RM)").fill(String(weekly));
  await staff.getByLabel("Monthly rate (RM)").fill(String(monthly));
  await staff.getByLabel("Deposit (RM)").fill(String(deposit));
}

test("staff can publish a car, revise a customer estimate and hide the listing without losing its request", async ({
  page: staff, browser, baseURL, viewport,
}) => {
  const brand = "Sabah";
  const model = "Tourer " + randomUUID().slice(0, 8);
  const car = brand + " " + model;
  const query = tripQuery(withDuration(defaultTrip(), 3));
  const phone = "+60 12 000 5555";
  const guest = await browser.newContext({ baseURL, viewport, serviceWorkers: "block" });
  try {
    for (const context of [staff.context(), guest]) {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    }
    const customer = await guest.newPage();
    await staff.goto("/admin/vehicles");
    await expect(staff).toHaveURL(/\/admin\/login/);
    const unsigned = await staff.request.post("/admin/vehicles/save", { headers: { origin: baseURL! } });
    expect(unsigned.status()).toBe(401);
    await signIn(staff);
    await staff.getByRole("link", { name: "Fleet", exact: true }).click();
    const crossSite = await staff.request.post("/admin/vehicles/save", { headers: { origin: "https://example.invalid" } });
    expect(crossSite.status()).toBe(403);
    await staff.getByRole("link", { name: "Add car" }).click();
    await staff.getByLabel("Brand").fill(brand);
    await staff.getByLabel("Model").fill(model);
    await setRates(staff, 120, 700, 2400, 300);
    await staff.getByLabel("Add photos").setInputFiles([
      "public/fleet/toyota-vios.jpg", "public/fleet/proton-x50.jpg",
    ]);
    await expect(staff.getByRole("button", { name: "Remove photo 2" })).toBeVisible();
    const listed = staff.getByRole("checkbox", { name: "Show on website" });
    await listed.check();
    await saveCar(staff);

    await staff.getByLabel("Search fleet").fill(model);
    const row = staff.getByRole("listitem").filter({ hasText: car });
    await expect(row).toContainText("RM 120");
    const edit = staff.getByRole("link", { name: "Edit " + car, exact: true });
    await edit.click();
    await expect(listed).toBeChecked();
    const cover = staff.getByRole("img", { name: "Car photo 1" });
    await expect(cover).toHaveAttribute("src", /\/api\/fleet-photos\//);
    const first = await cover.getAttribute("src");
    const second = await staff.getByRole("img", { name: "Car photo 2" }).getAttribute("src");
    if (!first || !second) throw new Error("Both stored photos should have a source");
    expect(second).not.toEqual(first);

    await customer.goto("/vehicles?" + query);
    const publicLink = customer.getByRole("link", { name: car, exact: true });
    await publicLink.click();
    await expect(customer).toHaveURL(/\/vehicles\/c[a-f0-9]{12}\?/);
    await expect(customer.getByRole("heading", { name: car, exact: true })).toBeVisible();
    const details = customer.url();
    const photo = customer.getByRole("figure", { name: car + " gallery" }).getByRole("img");
    // Hydrated image elements may resolve their src to an absolute URL.
    const currentPhoto = () => photo.evaluate(el => (el as HTMLImageElement).src);
    await expect.poll(currentPhoto).toBe(new URL(first, details).href);
    await customer.getByRole("button", { name: "Show photo 2" }).click();
    await expect.poll(currentPhoto).toBe(new URL(second, details).href);
    await expect.poll(() => photo.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await customer.getByRole("link", { name: "Request this car" }).click();
    await expect(customer).toHaveURL(/\/booking\/c[a-f0-9]{12}\?/);
    await customer.getByLabel("Full name").fill("Fleet Test Renter");
    await customer.getByLabel("Phone number").fill(phone);
    const booking = customer.url();
    await fillTrip(customer, true);
    const dropOff = customer.getByRole("combobox", { name: "Drop-off location", exact: true });
    await dropOff.selectOption("9");
    const outside = customer.getByRole("radio", { name: "Outside Sandakan" });
    const total = customer.locator(".totals .total");
    await expect(total).toContainText("RM 510");

    // Change rates while the customer is reviewing the original three-day estimate.
    await staff.getByRole("button", { name: "Make photo 2 cover" }).click();
    await expect.poll(() => cover.evaluate(el => (el as HTMLImageElement).src)).toBe(new URL(second, details).href);
    await setRates(staff, 155, 900, 3200, 400);
    await saveCar(staff);
    await expect(row).toContainText("RM 155");
    await expect(row).toContainText("RM 900");
    await expect(row).toContainText("RM 3,200");

    await reviewRequest(customer);
    const send = customer.getByRole("button", { name: "Send request" });
    await send.click();
    await expect(customer.getByRole("alert").filter({ hasText: "This listing changed." })).toBeVisible();
    await expect(send).toHaveCount(0);
    await customer.getByRole("button", { name: "Refresh estimate" }).click();
    await expect(total).toContainText("RM 615");
    await expect(dropOff).toHaveValue("9");
    await expect(customer.getByLabel("Full name")).toHaveValue("Fleet Test Renter");
    await expect(customer.getByLabel("Phone number")).toHaveValue(phone);
    await expect(outside).toBeChecked();
    await expect(customer.getByLabel("Destination", { exact: true })).toHaveValue("Lahad Datu");
    await reviewRequest(customer);
    await send.click();
    await expect(customer.getByRole("heading", { name: "Request received" })).toBeVisible();
    const reference = await customer.getByText(/^GM-[A-F0-9]{12}$/).innerText();
    await expect(total).toContainText("RM 615");
    await customer.goto(details);
    await expect.poll(currentPhoto).toBe(new URL(second, details).href);

    await edit.click();
    await listed.uncheck();
    await saveCar(staff);
    await expect(row).toContainText("inactive");
    expect((await guest.request.get(second)).status()).toBe(404);
    const hiddenPhoto = second.replace("/api/", "/admin/");
    expect((await staff.request.get(hiddenPhoto)).status()).toBe(200);
    expect((await guest.request.get(hiddenPhoto, { maxRedirects: 0 })).status()).toBe(307);
    await customer.goto("/vehicles?" + query);
    await expect(customer.getByRole("link", { name: "Toyota Vios", exact: true })).toBeVisible();
    await expect(publicLink).toHaveCount(0);
    for (const url of [details, booking]) {
      await customer.goto(url);
      await expect(customer.getByRole("heading", { name: /couldn.t find that page/i })).toBeVisible();
    }

    await staff.goto("/admin/bookings?reference=" + reference);
    const request = staff.getByRole("article").filter({ hasText: reference });
    await expect(request).toContainText(car);
    await expect(request).toContainText("RM 615");
    await expect(request).toContainText("RM 400");
  } finally {
    await guest.close();
  }
});

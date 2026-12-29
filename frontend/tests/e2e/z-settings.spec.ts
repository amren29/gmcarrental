import { expect, test } from "@playwright/test";
import { signIn } from "./staff-login";
import { defaultTrip } from "../../src/lib/rental";

// Run after the isolated sample-catalogue tests that depend on the starting revision.
test("admin settings reach the public contact links, fleet selection and fee breakdown", async ({ page: admin, browser, baseURL }) => {
  expect(baseURL).toBe("http://127.0.0.1:3197");
  const guest = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    for (const context of [admin.context(), guest]) {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    }
    const customer = await guest.newPage();
    const name = "Test hotel entrance";
    await admin.goto("/admin/locations");
    await expect(admin).toHaveURL(/\/admin\/login/);
    await signIn(admin);
    await admin.goto("/admin/dashboard");
    const setup = admin.getByRole("link", { name: "Set up customer contacts" });
    await expect(setup).toBeVisible();
    await setup.click();
    await expect(admin).toHaveURL(/\/admin\/locations#customer-service$/);
    await admin.getByLabel("Phone number").fill("089 123 456");
    await admin.getByLabel("WhatsApp number").fill("012 345 6789");
    await admin.getByLabel("Email address").fill("desk@example.test");
    await admin.getByRole("button", { name: "Save contacts" }).click();
    await expect(admin.getByText("Customer service contacts saved.")).toBeVisible();
    await admin.getByRole("button", { name: "Add location" }).click();
    await admin.getByLabel("Location name").fill(name);
    await admin.getByLabel("Address or meeting point").fill("Front desk");
    await admin.getByLabel("Opens").selectOption("12:00");
    await admin.getByLabel("Closes").selectOption("18:00");
    await admin.getByLabel("Pickup fee (RM)").fill("12");
    await admin.getByLabel("Return fee (RM)").fill("7");
    await admin.getByRole("button", { name: "Save location" }).click();
    const edit = admin.getByRole("button", { name: "Edit " + name });
    await expect(edit).toBeVisible();

    await customer.goto("/contact");
    await expect(customer.getByRole("heading", { name: "Contact us" })).toBeVisible();
    const spot = customer.getByRole("link", { name: new RegExp(name) });
    const links = customer.locator("#support");
    await expect(links.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", "https://wa.me/60123456789");
    await expect(links.getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:+6089123456");
    await expect(links.getByRole("link", { name: /Email/ })).toHaveAttribute("href", "mailto:desk@example.test");

    await customer.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Locations", exact: true }).click();
    await expect(customer).toHaveURL("/locations");
    await expect(spot).toContainText(/Pickup RM\s*12 · Return RM\s*7/);
    await admin.goto("/admin/vehicles/v1");
    await admin.getByRole("checkbox", { name }).check();
    await admin.getByRole("button", { name: "Save car" }).click();
    await expect(admin.getByRole("status").filter({ hasText: "Car saved." })).toBeVisible();
    const route = await spot.getAttribute("href");
    expect(route).toMatch(/^\/vehicles\?pickup=l[a-f0-9]+$/);
    const { pickupDate } = defaultTrip(new Date(Date.now() + 175 * 86_400_000));
    await customer.goto(route + "&pickupDate=" + pickupDate);
    const locationOption = (label: string) => customer.getByRole("combobox", { name: label, exact: true })
      .locator("option").filter({ hasText: name });
    await expect(locationOption("Pick-up location")).toHaveAttribute("data-detail", /12:00 pm – 6:00 pm · RM\s*12 fee/);
    const dropOff = customer.getByRole("combobox", { name: "Drop-off location", exact: true });
    const hotel = new URL(route!, baseURL).searchParams.get("pickup")!;
    await expect(dropOff).toBeVisible();
    await expect(dropOff).toHaveValue(hotel);
    await expect(locationOption("Drop-off location")).toHaveAttribute("data-detail", /12:00 pm – 6:00 pm · RM\s*7 fee/);
    await expect(customer.getByLabel("Pick-up time")).toHaveValue("12:00");
    await expect(customer.getByLabel("Drop-off time")).toHaveValue("12:00");
    await customer.getByRole("link", { name: "Toyota Vios", exact: true }).click();
    const totals = customer.locator(".totals");
    await expect(totals).toContainText("Pickup fee");
    await expect(totals).toContainText("Return fee");
    await expect(totals.locator(".total")).toContainText(/RM\s*379/);

    await customer.getByRole("link", { name: "Request this car" }).click();
    await expect(dropOff).toHaveValue(hotel);
    await dropOff.selectOption("5");
    await expect(totals).toContainText("Pickup fee");
    await expect(totals).not.toContainText("Return fee");
    await expect(totals.locator(".total")).toContainText(/RM\s*372/);
    await dropOff.selectOption(hotel);
    await expect(totals).toContainText("Return fee");
    await expect(totals.locator(".total")).toContainText(/RM\s*379/);

    await admin.goto("/admin/locations");
    await edit.click();
    await admin.getByLabel("Availability").selectOption("no");
    await admin.getByRole("button", { name: "Save location" }).click();
    await expect(admin.getByText("Location updated.")).toBeVisible();
    await customer.goto("/locations");
    await expect(customer.getByRole("heading", { name: "Pickup locations" })).toBeVisible();
    await expect(spot).toHaveCount(0);
    await admin.goto("/admin/dashboard");
    await expect(admin.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(setup).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

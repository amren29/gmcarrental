import { expect, type Page } from "@playwright/test";

export async function record(staff: Page, kind: "advance" | "rental" | "security" | "release", amount: number) {
  await staff.getByLabel("Payment type").selectOption(kind);
  await staff.getByLabel("Amount (RM)").fill(String(amount));
  await staff.getByLabel("Payment method").selectOption({ label: "Bank transfer" });
  await staff.getByLabel("Note").fill("QC " + kind + " " + amount);
  await staff.getByRole("button", { name: kind === "release" ? "Record refund" : "Record payment" }).click();
  const entries = staff.getByRole("region", { name: "Payment history" }).getByRole("listitem");
  await expect(entries.filter({ hasText: "QC " + kind + " " + amount })).toHaveCount(1);
}

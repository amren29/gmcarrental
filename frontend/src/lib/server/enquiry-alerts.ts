import type { Client } from "@libsql/client";
import { whatsAppNumber } from "../whatsapp";
import type { Identity } from "./security";
import { CloudError, enquiryCloudReady, sendEnquiryAlert } from "./whatsapp-cloud";

type Preference = { number: string; enabled: boolean; revision: number };
export type AlertStatus = "pending" | "accepted" | "failed" | "uncertain" | "skipped";
export class AlertSettingsError extends Error {}

// Only this fixed text goes to the admin UI. Never return provider credentials.
export function alertSetupHint() {
  const missing = [];
  if (!process.env.GM_WHATSAPP_TOKEN?.trim() || !process.env.GM_WHATSAPP_PHONE_ID?.trim()) {
    missing.push("the WhatsApp Business sender");
  }
  if (!process.env.GM_WHATSAPP_TEMPLATE_ENQUIRY?.trim()) missing.push("an approved enquiry template");
  return missing.length
    ? "Your site manager needs to configure " + missing.join(" and ") + " in Vercel."
    : "Ask your site manager to check the sender, API version, template name and language in Vercel.";
}

export async function getAlertSettings(db: Client) {
  const { rows: [row] } = await db.execute("SELECT number, enabled, revision FROM enquiry_alert_settings WHERE id = 1");
  return {
    number: String(row.number), enabled: row.enabled === 1, revision: Number(row.revision), ready: enquiryCloudReady(),
  };
}

export async function saveAlertSettings(db: Client, actor: Pick<Identity, "id" | "revision">, input: Preference) {
  if (typeof input.number !== "string" || input.number.length > 32 || typeof input.enabled !== "boolean" ||
      !Number.isSafeInteger(input.revision) || input.revision < 0) {
    throw new AlertSettingsError("Check the number and refresh the settings before saving.");
  }
  const number = input.number.trim() ? whatsAppNumber(input.number) : "";
  if (number === null || (!number && input.enabled)) {
    throw new AlertSettingsError("Enter a valid WhatsApp number. Use 01 for a Malaysian mobile or include the country code.");
  }
  const saved = await db.execute({
    sql: `UPDATE enquiry_alert_settings SET number = ?, enabled = ?, revision = revision + 1, changed_by = ?, changed_at = ?
      WHERE id = 1 AND revision = ? AND EXISTS (
        SELECT 1 FROM staff_users WHERE id = ? AND active = 1 AND role = 'admin' AND revision = ?
      )`,
    args: [number, Number(input.enabled), actor.id, new Date().toISOString(), input.revision, actor.id, actor.revision],
  });
  if (!saved.rowsAffected) throw new AlertSettingsError("The settings or your permissions changed. Refresh before saving again.");
}

// The candidate reference exists only for a new insert. A retry cannot enrol an old
// message after opt-in or change its destination. Only the settings revision is stored.
export function queueAlert(reference: string) {
  return {
    sql: `INSERT INTO enquiry_alerts(reference, settings_revision, created_at, status)
      SELECT ?, revision, ?, ? FROM enquiry_alert_settings WHERE id = 1 AND enabled = 1
      AND EXISTS (SELECT 1 FROM enquiries WHERE reference = ?)`,
    args: [reference, Date.now(), enquiryCloudReady() ? "pending" : "skipped", reference],
  };
}

const maxAge = 5 * 60_000;
export function alertStatus(status: unknown, since: number): AlertStatus | undefined {
  if (status === "sending") return Date.now() - since > 60_000 ? "uncertain" : "pending";
  if (status === "pending") return Date.now() - since > maxAge ? "skipped" : "pending";
  if (status === "accepted" || status === "uncertain" || status === "skipped" || status === "failed") return status;
}

// Never re-send a claimed alert, even if the provider accepted it but its response
// was lost. Claim and verify the current recipient in one atomic database write.
export async function dispatchAlert(db: Client, reference: string, send = sendEnquiryAlert) {
  const now = Date.now();
  const { rows: [claim] } = await db.execute({
    sql: `UPDATE enquiry_alerts SET attempted_at = ?, status = CASE
      WHEN created_at >= ? AND ? = 1 AND EXISTS (
        SELECT 1 FROM enquiry_alert_settings WHERE id = 1 AND enabled = 1 AND revision = enquiry_alerts.settings_revision
      ) AND EXISTS (SELECT 1 FROM enquiries WHERE reference = ? AND status = 'open')
      THEN 'sending' ELSE 'skipped' END
      WHERE reference = ? AND status = 'pending'
      RETURNING status, (SELECT number FROM enquiry_alert_settings WHERE id = 1) AS number`,
    args: [now, now - maxAge, Number(enquiryCloudReady()), reference, reference],
  });
  if (claim?.status !== "sending") return;
  let status: AlertStatus;
  let messageId: string | null = null;
  try {
    const sent = await send({ number: String(claim.number), reference });
    messageId = sent.messageId;
    status = "accepted";
  } catch (error) {
    status = error instanceof CloudError && !error.uncertain ? "failed" : "uncertain";
  }
  await db.execute({
    sql: "UPDATE enquiry_alerts SET status = ?, provider_id = ? WHERE reference = ? AND status = 'sending'",
    args: [status, messageId, reference],
  });
}

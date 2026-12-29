import { randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import type { Location } from "../../types";
import { AIRPORT_ID, airportLocation, parseCoordinates } from "../airport-pickup";
import { DEFAULT_SETTINGS, type SiteSettings } from "../site-settings";
import { timeLabel } from "../format-trip";
import { whatsAppNumber } from "../whatsapp";
import { database, isSampleCatalogue } from "./database";

export class SettingsError extends Error {}

const plain = (max: number) => z.string().max(max).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u).trim().min(1);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$/);
const fee = z.string().regex(/^\d{1,5}$/).transform(Number);
const revision = z.string().regex(/^(0|[1-9]\d{0,14})$/).transform(Number);
const locationSchema = z.strictObject({
  kind: z.literal("location"), revision,
  id: z.string().regex(/^[a-zA-Z0-9]{0,32}$/),
  name: plain(90), address: plain(180), city: plain(80),
  type: z.enum(["airport", "city", "hotel", "station"]),
  open: time, close: time,
  coordinates: z.string().max(200).trim().optional(),
  pickupFee: fee, returnFee: fee, active: z.enum(["yes", "no"]),
});
const airportSchema = z.strictObject({
  kind: z.literal("airport"), revision,
  airportPickupFee: z.string().regex(/^(?:[1-9]\d{0,4})?$/),
});
const contactSchema = z.strictObject({
  kind: z.literal("contacts"), revision,
  phone: z.string().max(32).trim(), whatsapp: z.string().max(32).trim(),
  email: z.string().max(254).trim().pipe(z.email().or(z.literal(""))),
});

export async function getSettings(db: Client): Promise<SiteSettings> {
  const { rows: [row] } = await db.execute("SELECT revision, details FROM site_settings WHERE id = 1");
  if (!row) throw new Error("Missing rental settings");
  return { ...JSON.parse(String(row.details)), revision: Number(row.revision) };
}

export function activeSettings(settings: SiteSettings): SiteSettings {
  const locations = settings.locations.filter(location => location.active !== false)
    .map(place => airportLocation(place, settings.airportPickupFee));
  return { ...settings, locations };
}

export async function publicSettings(): Promise<SiteSettings> {
  if (isSampleCatalogue()) return activeSettings(DEFAULT_SETTINGS);
  return activeSettings(await getSettings(await database()));
}

function phoneNumber(value: string) {
  if (!value) return "";
  const compact = value.replace(/\((\d+)\)/g, "$1").replace(/[ -]/g, "");
  const digits = compact.startsWith("0") && !compact.startsWith("00")
    ? "6" + compact : compact.replace(/^(?:\+|00)/, "");
  if (!/^[1-9]\d{7,14}$/.test(digits) || /^(\d)\1+$/.test(digits)) {
    throw new SettingsError("Enter a Malaysian phone number or include the country code.");
  }
  return "+" + digits;
}

function updateContacts(current: SiteSettings, input: unknown) {
  const result = contactSchema.safeParse(input);
  if (!result.success) throw new SettingsError("Check your email address and contact numbers.");
  const { revision, phone, whatsapp, email } = result.data;
  const number = whatsAppNumber(whatsapp);
  if (whatsapp && !number) throw new SettingsError("Enter a valid WhatsApp mobile number, including the country code for numbers outside Malaysia.");
  return { ...current, revision, phone: phoneNumber(phone), whatsapp: number ? "+" + number : "", email };
}

function updateAirport(current: SiteSettings, input: unknown): SiteSettings {
  const result = airportSchema.safeParse(input);
  if (!result.success) throw new SettingsError("Enter a whole-ringgit fee from RM1 to RM99,999 or leave it blank to turn off the rule.");
  const { revision, airportPickupFee } = result.data;
  const next = { ...current, revision };
  if (airportPickupFee) next.airportPickupFee = Number(airportPickupFee);
  else delete next.airportPickupFee;
  return next;
}

function updateLocation(current: SiteSettings, input: unknown) {
  const result = locationSchema.safeParse(input);
  if (!result.success) throw new SettingsError("Check the location details, opening hours and whole-ringgit fees.");
  const { id, name, address, city, type, pickupFee, returnFee, active, open, close, revision } = result.data;
  if (close !== "00:00" && close <= open) {
    throw new SettingsError("Closing time must be after opening time. Set both times to midnight for 24 hours.");
  }
  const existing = current.locations.find(place => place.id === id);
  if (id && !existing) throw new SettingsError("Location not found. Refresh before editing.");
  const point = result.data.coordinates;
  if (id === AIRPORT_ID && (point || type !== "airport")) throw new SettingsError("Sandakan Airport is the fixed centre of the pickup area.");
  const coordinates = point === undefined ? existing?.coordinates : point ? parseCoordinates(point) : undefined;
  if (point && !coordinates) throw new SettingsError("Check the coordinates. Enter latitude and longitude separated by a comma.");
  const normalized = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
  if (current.locations.some(place => place.id !== id && normalized(place.name) === normalized(name))) {
    throw new SettingsError("This location name is already in use. Edit the existing location or choose a different name.");
  }
  const location: Location = {
    id: id || "l" + randomBytes(8).toString("hex"), name, address, city, type, pickupFee, returnFee,
    ...(coordinates && { coordinates }),
    active: active === "yes",
    operatingHours: open === close ? "24 hours" : [open, close].map(value => timeLabel(value).toUpperCase()).join(" - "),
  };
  const locations = id ? current.locations.map(place => place.id === id ? location : place) : [...current.locations, location];
  if (!locations.some(place => place.active !== false)) throw new SettingsError("Keep at least one location available.");
  return { ...current, locations, revision };
}

// Keep location IDs stable for assigned vehicles and save a single change against
// the revision the administrator reviewed. Booking snapshots are never rewritten.
export async function saveSettings(db: Client, admin: { id: string; revision: number }, form: FormData) {
  if (!(form instanceof FormData) || new Set(form.keys()).size !== Array.from(form).length) {
    throw new SettingsError("Use the location, airport fee or customer service form.");
  }
  const current = await getSettings(db);
  const input = Object.fromEntries(form);
  const update = input.kind === "contacts" ? updateContacts : input.kind === "airport" ? updateAirport : updateLocation;
  const { revision: expected, ...details } = update(current, input);
  const stale = new SettingsError("Settings or account permissions changed. Refresh and review the latest details before saving.");
  if (expected !== current.revision) throw stale;
  const result = await db.execute({
    sql: `UPDATE site_settings SET revision = revision + 1, details = ?
          WHERE id = 1 AND revision = ?
            AND EXISTS (SELECT 1 FROM staff_users WHERE id = ? AND revision = ? AND active = 1 AND role = 'admin')
          RETURNING revision`,
    args: [JSON.stringify(details), expected, admin.id, admin.revision],
  });
  if (!result.rows.length) throw stale;
  return { ...details, revision: Number(result.rows[0].revision) };
}

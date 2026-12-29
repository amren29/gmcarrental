import { areaError, requiresOutside, validAreaQuote } from "../travel-area";
import { pickupName, returnName, samePickupPin } from "../airport-pickup";
import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import type { ProposedTrip, TripOptions, TripReview } from "../customer-trip";
import { estimate, rentalDays, supportsTrip, tripQuery, validateTrip } from "../rental";
import { busyPeriods, getUnavailableVehicleIds, malaysiaNow, tripRange } from "./availability";
import { getCar, listFleet } from "./fleet";
import { activeSettings, getSettings } from "./locations";
import { manualSchema, referenceSchema, RequestError, statusSchema, trackRequest, verifyBookingPhone, type StaffRequest } from "./requests";
import { digest } from "./security";
import { revisedRental } from "./revised-rental";

const token = z.string().regex(/^[a-f0-9]{64}$/);
const fields = {
  ...statusSchema.shape, version: token, vehicleId: manualSchema.shape.vehicleId,
  trip: manualSchema.shape.trip, outsideSandakan: z.boolean(),
  destination: z.string().trim().min(2).max(120).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u),
};
const input = z.strictObject({ ...statusSchema.shape, action: z.literal("open") })
  .or(z.strictObject({ ...fields, action: z.literal("review") }))
  .or(z.strictObject({ ...fields, action: z.literal("save"), reviewId: token, termsAccepted: z.literal(true) }));

const stale = () => new RequestError(409, "The trip changed. Close the editor and check your request again.");
const busy = () => new RequestError(409, "This car is unavailable for those dates. Choose another car or change the dates.");
const stamp = (values: unknown[]) => digest(JSON.stringify(values)).toString("hex");

async function currentTrip(db: Client, reference: string) {
  const { rows: [row] } = await db.execute({
    sql: `SELECT r.vehicle_id, r.details, r.status, r.updated_at, r.starts > ${malaysiaNow} AS upcoming,
          h.out_at FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference
          WHERE r.reference = ?`, args: [reference],
  });
  if (!row) return null;
  const raw = String(row.details);
  const details: StaffRequest = JSON.parse(raw);
  return { vehicleId: String(row.vehicle_id), details, reference, raw, updated: String(row.updated_at),
    status: row.status, collected: !!row.out_at, upcoming: !!row.upcoming };
}

type Current = NonNullable<Awaited<ReturnType<typeof currentTrip>>>;

// Only a pending edit or staff acceptance can move the actual rental.
// Check the reviewed versions, current status and availability in the same write.
async function applyTrip(db: Client, old: Current, proposal: ProposedTrip, submitForReview: boolean) {
  const { reference, details, raw, updated, status } = old;
  const sameCar = proposal.vehicleId === old.vehicleId;
  const revised = submitForReview ? { ...details, proposedTrip: proposal, changeOutcome: undefined, changeDecisionId: undefined } : {
    ...details, customerEditId: proposal.id, editId: proposal.id, proposedTrip: undefined,
    changeOutcome: status === "confirmed" ? "approved" : undefined,
    changeDecisionId: status === "confirmed" ? proposal.id : undefined,
    vehicleName: proposal.vehicleName, trip: proposal.trip, quote: proposal.quote,
    agreedRental: sameCar && details.agreedRental, agreedDeposit: sameCar && details.agreedDeposit,
    pickupLocation: proposal.pickupLocation, returnLocation: proposal.returnLocation,
    pickupHours: proposal.pickupHours, returnHours: proposal.returnHours,
    destination: proposal.destination, outsideSandakan: proposal.outsideSandakan,
    termsAcceptedAt: proposal.requestedAt, termsVersion: "sandakan-1",
  };
  const [start, end] = tripRange(proposal.trip);
  const [savedStart, savedEnd] = submitForReview ? tripRange(details.trip) : [start, end];
  const result = await db.execute({
    sql: `UPDATE rental_requests AS target SET vehicle_id = ?, starts = ?, ends = ?, details = ?, updated_at = ?
          WHERE reference = ? AND status = ? AND details = ? AND updated_at = ?
            AND (status = 'pending' OR starts > ${malaysiaNow}) AND ? > ${malaysiaNow}
            AND NOT EXISTS (SELECT 1 FROM rental_handovers WHERE reference = target.reference)
            AND EXISTS (SELECT 1 FROM fleet_cars WHERE id = ? AND revision = ?)
            AND EXISTS (SELECT 1 FROM site_settings WHERE id = 1 AND revision = ?)
            AND NOT EXISTS (
              SELECT 1 FROM (${busyPeriods}) AS other
              WHERE other.vehicle_id = ? AND other.reference IS NOT target.reference
                AND other.starts < ? AND (other.ends IS NULL OR other.ends > ?)
            )`,
    args: [submitForReview ? old.vehicleId : proposal.vehicleId, savedStart, savedEnd, JSON.stringify(revised),
      new Date().toISOString(), reference, String(status), raw, updated, start, proposal.vehicleId,
      proposal.carRevision, proposal.settingsRevision, proposal.vehicleId, end, start],
  });
  return result.rowsAffected === 1;
}

export async function editCustomerTrip(db: Client, body: unknown) {
  const parsed = input.safeParse(body);
  const missing = new RequestError(404, "We could not match that reference and phone number.");
  if (!parsed.success) throw new RequestError(400, "Check the trip details, booking phone number and rental terms.");
  const data = parsed.data;
  const { reference, phone } = data;
  const current = await currentTrip(db, reference);
  if (!current) throw missing;
  const { details, status } = current;
  verifyBookingPhone(details, phone);
  if (current.collected || (status !== "pending" && status !== "confirmed") ||
      (status === "confirmed" && !current.upcoming)) {
    throw new RequestError(409, "This trip can no longer be changed online. Contact the rental team.");
  }
  if (details.proposedTrip) throw new RequestError(409, "The team is reviewing your changes. Your original booking is still confirmed.");
  const settings = activeSettings(await getSettings(db));
  const { locations } = settings;
  const version = stamp([reference, status, current.updated, current.raw, settings.revision]);
  if (data.action === "open") {
    const cars = (await listFleet(db, true)).map(car => ({
      id: car.id, name: car.brand + " " + car.model,
      pickupLocations: car.pickupLocations.filter(id => locations.some(place => place.id === id)),
    })).filter(car => car.pickupLocations.length);
    if (!cars.length) throw new RequestError(409, "There are no cars available to select. Contact the rental team.");
    return { reference, status, version, trip: details.trip, vehicleId: current.vehicleId, cars, locations,
      destination: details.destination ?? "", outsideSandakan: !!details.outsideSandakan } satisfies TripOptions;
  }
  if (version !== data.version) throw stale();
  const { trip, vehicleId, outsideSandakan, destination } = data;
  // A saved pin can keep its agreed charge even if the rate has since
  // changed. A different point or label must pass today's distance checks.
  const samePickup = trip.pickup === details.trip.pickup && samePickupPin(trip.pickupPin, details.trip.pickupPin);
  const sameReturn = trip.return === details.trip.return && samePickupPin(trip.returnPin, details.trip.returnPin);
  const invalid = validateTrip({
    ...trip, pickupPin: samePickup ? undefined : trip.pickupPin, returnPin: sameReturn ? undefined : trip.returnPin,
  }, new Date(), false, locations);
  if (invalid) throw new RequestError(400, invalid);
  const days = rentalDays(trip);
  if (!outsideSandakan && requiresOutside(destination)) throw new RequestError(400, areaError);
  if (outsideSandakan && days < 2) throw new RequestError(400, "Trips outside Sandakan require at least two rental days.");
  const car = await getCar(db, vehicleId);
  if (!car || !supportsTrip(car, trip)) throw new RequestError(409, "Choose a listed car that serves both locations.");
  if ((await getUnavailableVehicleIds(trip, db, reference)).includes(vehicleId)) throw busy();
  const pickup = locations.find(place => place.id === trip.pickup)!;
  const dropOff = locations.find(place => place.id === trip.return)!;
  const sameCar = vehicleId === current.vehicleId;
  const previous = details.quote;
  const pickupLocation = pickupName(trip, locations);
  const returnLocation = returnName(trip, locations);
  const keepPickup = samePickup && pickupLocation === details.pickupLocation;
  const keepReturn = sameReturn && returnLocation === details.returnLocation;
  if (sameCar && keepPickup && keepReturn && tripQuery(trip) === tripQuery(details.trip)
      && destination === details.destination && outsideSandakan === !!details.outsideSandakan) {
    throw new RequestError(400, "Change at least one trip detail before reviewing.");
  }
  const quote = estimate(car, trip, [], locations, outsideSandakan);
  // Match staff calendar pricing. Keep agreed rates and fixed fees for unchanged services.
  if (sameCar) {
    quote.rental = revisedRental(car, details, days, quote.rental);
    quote.deposit = previous.deposit;
  }
  if (keepPickup) {
    if (previous.pickupFee) quote.pickupFee = previous.pickupFee;
    else delete quote.pickupFee;
  }
  if (keepReturn) {
    if (previous.returnFee) quote.returnFee = previous.returnFee;
    else delete quote.returnFee;
  }
  quote.extras = Math.round(previous.extras / previous.days * days);
  quote.total = quote.rental + quote.extras + (quote.pickupFee ?? 0) + (quote.returnFee ?? 0) + (quote.outsideFee ?? 0);
  const plan = { vehicleName: car.brand + " " + car.model, pickupLocation, returnLocation,
    vehicleId, trip, destination, outsideSandakan, quote, pickupHours: pickup.operatingHours, returnHours: dropOff.operatingHours,
    carRevision: car.revision, settingsRevision: settings.revision };
  const reviewId = stamp([version, plan]);
  if (data.action === "review") {
    return { reviewId, quote, vehicleName: plan.vehicleName, pickupLocation, returnLocation } satisfies TripReview;
  }
  if (data.reviewId !== reviewId) throw new RequestError(409, "The trip or rate changed. Review the updated estimate again.");
  const proposal = { ...plan, id: randomUUID(), requestedAt: new Date().toISOString() };
  if (!await applyTrip(db, current, proposal, status === "confirmed")) throw stale();
  return trackRequest(db, { reference, phone });
}

// Called from a staff-authenticated server action. The browser supplies only the
// proposal identifier and decision. All accepted trip fields come from storage.
export async function decideTripChange(db: Client, reference: string, id: string, decision: string) {
  if (!referenceSchema.safeParse(reference).success || !z.uuid().safeParse(id).success ||
    (decision !== "approve" && decision !== "decline")) return "stale";
  const current = await currentTrip(db, reference);
  const proposed = current?.details.proposedTrip;
  if (!current || current.collected || current.status !== "confirmed" || !proposed || proposed.id !== id) return "stale";
  if (decision === "approve") {
    if (!validAreaQuote(proposed)) return "area";
    return await applyTrip(db, current, proposed, false) ? "approved" : "conflict";
  }
  const result = await db.execute({
    sql: `UPDATE rental_requests AS target SET details = ?, updated_at = ?
          WHERE reference = ? AND status = 'confirmed' AND details = ? AND updated_at = ?
          AND NOT EXISTS (SELECT 1 FROM rental_handovers WHERE reference = target.reference)`,
    args: [JSON.stringify({ ...current.details, proposedTrip: undefined, changeOutcome: "declined", changeDecisionId: proposed.id }),
      new Date().toISOString(), reference, current.raw, current.updated],
  });
  return result.rowsAffected === 1 ? "rejected" : "stale";
}

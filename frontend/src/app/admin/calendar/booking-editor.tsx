import { PickupLink } from "@/components/booking/pickup-link";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, Check, CheckCircle2, RefreshCw, X } from "lucide-react";
import type { EditBooking, EditData } from "@/lib/booking-edit";
import { dayLabel } from "@/lib/format-trip";
import { rentalDays, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { SendWhatsApp } from "../bookings/copy-booking";
import { EditTripFields } from "./edit-trip-fields";
import { JourneyFields, pricedJourney } from "./journey";
import { EditCars, EditQuote } from "./edit-review";
import { editRequest, failure, useEditPreview } from "./edit-request";

type Props = {
  reference: string;
  saving: boolean;
  onSaving: (value: boolean) => void;
  back: () => void;
  close: () => void;
};

function BookingLink({ reference }: { reference: string }) {
  return <Link className="inline-flex min-h-10 items-center gap-1 font-bold hover:underline"
    href={"/admin/bookings?reference=" + encodeURIComponent(reference)}>
    View booking <ArrowUpRight size={15} aria-hidden="true" />
  </Link>;
}

function SavedDetails({ booking, close }: { booking: EditBooking; close: () => void }) {
  const { trip, quote } = booking;
  return (
    <div>
      <div className="mb-5 rounded-2xl bg-[#f0f8eb] p-4 sm:p-5">
        <p className="flex items-center gap-2 text-xs font-bold text-[#33614d]">
          <CheckCircle2 size={17} aria-hidden="true" /> {booking.reference} · {booking.status}
        </p>
        <h3 className="my-3 text-xl font-extrabold wrap-anywhere">{booking.vehicleName}</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-[#52695f]">Pick-up</dt>
            <dd className="font-bold">{dayLabel(trip.pickupDate)} · {trip.pickupTime}</dd>
            <dd className="wrap-anywhere">{booking.pickupLocation}<PickupLink pin={trip.pickupPin} label="Pick-up" /></dd>
          </div>
          <div><dt className="text-xs text-[#52695f]">Return</dt>
            <dd className="font-bold">{dayLabel(trip.returnDate)} · {trip.returnTime}</dd>
            <dd className="wrap-anywhere">{booking.returnLocation}<PickupLink pin={trip.returnPin} label="Return" /></dd>
          </div>
        </dl>
        {booking.destination && <p className="mt-3 text-sm wrap-anywhere">Destination · {booking.destination}</p>}
        {booking.purpose && <p className="mt-1 text-sm wrap-anywhere">Rental purpose · {booking.purpose}</p>}
        {booking.outsideSandakan && <p className="mt-1 text-sm">Travel outside Sandakan</p>}
        {booking.extras.length > 0 && <p className="mt-3 text-sm">Extras · {booking.extras.join(", ")}</p>}
        <p className="mt-4 border-t border-[#cedccf] pt-3 text-lg font-extrabold">New total · {formatCurrency(quote.total)}</p>
        <p className="mt-1">Separate deposit · {formatCurrency(quote.deposit)}</p>
      </div>
      <p className="mb-4 leading-relaxed text-[#52695f]">
        {booking.status === "pending" ? "The request is still pending. Confirm it separately to reserve the car. " : ""}
        No message or payment was sent.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {booking.status !== "pending" && <SendWhatsApp reference={booking.reference} />}
        <BookingLink reference={booking.reference} />
        <button type="button" onClick={close} className="ml-auto min-h-11 rounded-xl bg-[#d3fa62] px-5 font-extrabold hover:bg-[#c4ed48]">Done</button>
      </div>
    </div>
  );
}

type FormProps = Pick<Props, "saving" | "onSaving"> & {
  data: EditData;
  reload: () => void;
  complete: (booking: EditBooking) => void;
};

function EditForm({ data, saving, onSaving, reload, complete }: FormProps) {
  const { booking, cars } = data;
  const [trip, setTrip] = useState(booking.trip);
  const [vehicleId, setVehicleId] = useState(booking.vehicleId);
  const [enteredJourney, setJourney] = useState({
    destination: booking.destination ?? "",
    purpose: booking.purpose ?? "",
    outsideSandakan: !!booking.outsideSandakan,
  });
  const [rental, setRental] = useState("");
  const [deposit, setDeposit] = useState("");
  const [message, setMessage] = useState("");
  const car = cars.find(item => item.id === vehicleId);
  const active = booking.status === "active";
  const journey = pricedJourney(enteredJourney, active);
  const changes = {
    ...(journey.destination.trim() !== (booking.destination ?? "") && { destination: journey.destination.trim() }),
    ...(journey.purpose.trim() !== (booking.purpose ?? "") && { purpose: journey.purpose.trim() }),
    ...(journey.outsideSandakan !== !!booking.outsideSandakan && { outsideSandakan: journey.outsideSandakan }),
  };
  const request = { reference: booking.reference, version: booking.version, vehicleId, revision: car?.revision, trip };
  const days = rentalDays(trip);
  const needsExtension = active && trip.returnDate + trip.returnTime <= booking.trip.returnDate + booking.trip.returnTime;
  const invalid = !days ? "Set the return after the pick-up." : needsExtension ? "Choose a later return to extend this rental." : "";
  const tooShort = journey.outsideSandakan && days < 2;
  const { preview, error, retry } = useEditPreview(invalid || tooShort || !car ? null :
    JSON.stringify({ ...request, action: "preview", destination: changes.destination, outsideSandakan: changes.outsideSandakan }));
  const quote = preview?.quote;
  const changed = Object.keys(changes).length > 0 || vehicleId !== booking.vehicleId ||
    JSON.stringify(trip) !== JSON.stringify(booking.trip) ||
    (rental !== "" && Number(rental) !== booking.quote.rental) ||
    (deposit !== "" && Number(deposit) !== booking.quote.deposit);
  const canSave = !!quote && !!car && !preview.unavailable.includes(car.id) && !saving && changed;

  function revise(next: Trip, id: string) {
    setTrip(next);
    setVehicleId(id);
    setRental("");
    setDeposit("");
    setMessage("");
    retry();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    onSaving(true);
    setMessage("");
    try {
      const result = await editRequest<{ booking: EditBooking }>({ body: JSON.stringify({
        ...request, ...changes, action: "save",
        rentalOverride: rental === "" ? undefined : Number(rental),
        depositOverride: deposit === "" ? undefined : Number(deposit),
      }) });
      if (result.booking?.reference !== booking.reference) throw new Error("Check the booking before retrying. The save could not be verified.");
      complete(result.booking);
    } catch (reason) {
      setMessage(failure(reason, "Couldn’t verify the save. Reload the booking before retrying."));
      retry();
    } finally {
      onSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={save}>
      <p className="mb-4 font-bold wrap-anywhere">{booking.name} · {booking.reference} <span className="font-medium text-[#52695f]">· Sabah time</span></p>
      <fieldset disabled={saving} className="grid min-w-0 gap-5">
        <EditTripFields booking={booking} trip={trip} change={next => revise(next, vehicleId)} />
        <JourneyFields value={enteredJourney} change={next => { setJourney(next); setMessage(""); }} days={days} locked={active} />
        <EditCars data={data} days={days} vehicleId={vehicleId} choose={id => revise(trip, id)} preview={preview} />
        {invalid && <p role="status" className="font-semibold text-[#80511b]">{invalid}</p>}
        {error && <div role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">
          <p>{error}</p>
          <div className="mt-1 flex flex-wrap gap-4">
            <button type="button" className="min-h-10 font-bold underline" onClick={retry}>Check again</button>
            <button type="button" className="min-h-10 font-bold underline" onClick={reload}>Reload booking</button>
          </div>
        </div>}
        {!error && !invalid && !tooShort && !preview && <p role="status" className="font-bold text-[#52695f]">Checking availability and rates…</p>}
        {preview && !quote && <p className="rounded-xl bg-amber-50 p-3 font-bold text-amber-950" role="alert">
          This car is unavailable for those times. {active ? "Choose another return time." : "Try another car or change the dates."}
        </p>}
        {quote && <EditQuote canReduce={active || !!data.canReduce} booking={booking} quote={quote} rental={rental} deposit={deposit}
          swap={vehicleId !== booking.vehicleId} setRental={setRental} setDeposit={setDeposit} />}
      </fieldset>
      {message && <div role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-red-900">
        <p>{message}</p>
        <button type="button" onClick={reload} className="mt-1 inline-flex min-h-10 items-center gap-2 font-bold underline">
          <RefreshCw size={14} aria-hidden="true" /> Reload booking
        </button>
      </div>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#dce5df] pt-4">
        <BookingLink reference={booking.reference} />
        <button type="submit" disabled={!canSave} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#d3fa62] px-5 font-extrabold hover:bg-[#c4ed48] disabled:bg-[#e5ece7]">
          <Check size={17} /> {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}

export function BookingEditor({ reference, saving, onSaving, back, close }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<EditData>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<EditBooking>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    editRequest<EditData>({ reference }, signal).then(result => {
      if (!signal.aborted) setData(result);
    }).catch(reason => {
      if (!signal.aborted) setError(failure(reason, "Couldn’t load the booking. Please try again."));
    });
    return () => controller.abort();
  }, [reference, attempt]);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.closest("dialog")?.scrollTo(0, 0);
  }, [saved, attempt]);

  function reload() {
    setError("");
    setData(undefined);
    setAttempt(value => value + 1);
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        {!saved && <button type="button" disabled={saving} onClick={back}
          className="inline-flex min-h-11 items-center gap-1 font-bold hover:underline"><ArrowLeft size={16} /> Back</button>}
        <h2 id="editor-title" ref={title} tabIndex={-1} className="text-xl font-extrabold tracking-tight focus:outline-none sm:text-2xl">
          {saved ? "Booking updated" : data?.booking.status === "active" ? "Extend rental" : "Edit booking"}
        </h2>
        <button type="button" disabled={saving} className="grid size-11 shrink-0 place-items-center rounded-full bg-[#f4f7f5] hover:bg-[#e8f0eb]"
          aria-label="Close details" onClick={close}><X size={20} /></button>
      </div>
      {saved ? <SavedDetails booking={saved} close={close} /> :
        data ? <EditForm data={data} reload={reload} saving={saving} onSaving={onSaving} complete={item => {
          setSaved(item);
          router.refresh();
        }} /> : error ? <div role="alert">
          <p>{error}</p>
          <button type="button" className="mt-2 min-h-11 font-bold underline" onClick={reload}>Try again</button>
        </div> : <p role="status" className="py-5">Loading booking…</p>}
    </>
  );
}

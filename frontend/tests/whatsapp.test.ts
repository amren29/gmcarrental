import assert from "node:assert/strict";
import { test } from "node:test";
import { whatsAppMessage, whatsAppNumber } from "../src/lib/whatsapp";

const booking = {
  status: "confirmed",
  reference: "GM-ABCD12345678",
  name: "Private Renter",
  email: "contact@example.test",
  phone: "012-3456789",
  notes: "Staff instructions",
  vehicleName: "Toyota Vios",
  trip: {
    pickup: "5", pickupDate: "2030-05-02", pickupTime: "10:00",
    return: "5", returnDate: "2030-05-04", returnTime: "10:00",
  },
  pickupLocation: "Kota Kinabalu Airport",
  returnLocation: "Kota Kinabalu Airport",
  quote: { days: 2, rental: 240, extras: 30, total: 270, deposit: 300 },
  extras: ["Child Seat"],
};
const end = Date.parse("2030-05-04T02:00Z");

test("local Malaysian mobiles and international calling prefixes produce digits only", () => {
  for (const phone of ["012-345 6789", "(012) 3456789", "+60 12 345 6789", "0060-12-345-6789", "60123456789"]) {
    assert.equal(whatsAppNumber(phone), "60123456789");
  }
  assert.equal(whatsAppNumber("011-2345 6789"), "601123456789");
  assert.equal(whatsAppNumber("+44 7700 900123"), "447700900123");
  assert.equal(whatsAppNumber("00 65 8123 4567"), "6581234567");
  assert.equal(whatsAppNumber("1 (202) 555-0123"), "12025550123");
});

test("malformed or ambiguous contacts cannot become a chat destination", () => {
  for (const input of [
    "", "0", "0000000000", "+6012", "01234567", "012-3456789012", "01234ABC56789", "012-345-6789#99",
    "12345678", "00060123456789", "03-12345678", "+600123456789", "+60 (0) 12 3456789", "+0123456789",
    "012--3456789", "++60123456789", "0123)456789", "+1234567890123456", "https://other.invalid/60123456789",
  ]) assert.equal(whatsAppNumber(input), null, input);
});

test("the latest rental details are included without staff notes and customer contacts", () => {
  const text = whatsAppMessage(booking, null, false, end - 1)!;
  assert.match(text, /booking is confirmed/);
  assert.match(text, /GM-ABCD12345678 · Toyota Vios/);
  assert.match(text, /Return · 4 May 2030 at 10:00 am/);
  assert.match(text, /Child Seat/);
  assert.match(text, /RM\s*270/);
  assert.match(text, /RM\s*300/);
  assert.doesNotMatch(text, /Private Renter|contact@|012-3456789|Staff instructions/);
  const active = whatsAppMessage({ ...booking, status: "active" }, null, false, end - 1)!;
  assert.match(active, /return time is confirmed/);
});

test("closed, unconfirmed and overdue rentals never produce confirmation drafts", () => {
  for (const status of ["pending", "declined", "cancelled", "returned"]) {
    assert.equal(whatsAppMessage({ ...booking, status }, null, true, end - 1), null);
  }
  for (const status of ["active", "confirmed"]) {
    assert.equal(whatsAppMessage({ ...booking, status }, null, true, end), null);
    assert.equal(whatsAppMessage({ ...booking, status }, null, true, end + 1), null);
  }
});

test("document drafts are short, omit staff links and require payment history", () => {
  for (const status of ["active", "confirmed", "returned"]) {
    const item = { ...booking, status };
    assert.equal(whatsAppMessage(item, "invoice", false), null);
    assert.equal(whatsAppMessage(item, "invoice", true), "Here is your GM Car Rental invoice for booking GM-ABCD12345678.");
    assert.equal(whatsAppMessage(item, "receipt", false), null);
    assert.equal(whatsAppMessage(item, "receipt", true), "Here is your GM Car Rental receipt for booking GM-ABCD12345678.");
  }
  const cancelled = { ...booking, status: "cancelled" };
  assert.equal(whatsAppMessage(cancelled, "invoice", true), null);
  assert.equal(whatsAppMessage(cancelled, "receipt", false), null);
  assert.match(whatsAppMessage(cancelled, "receipt", true)!, /receipt/);
  for (const status of ["pending", "declined"]) {
    assert.equal(whatsAppMessage({ ...booking, status }, "invoice", true), null);
    assert.equal(whatsAppMessage({ ...booking, status }, "receipt", true), null);
  }
});

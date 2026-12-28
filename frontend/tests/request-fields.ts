// Required for customer requests. Staff bookings have a separate schema.
export const customerFields = {
  email: "renter@example.test",
  destination: "Sandakan",
  purpose: "Family visit",
  outsideSandakan: false,
  termsAccepted: true,
  settingsRevision: 0,
  addOnIds: [],
} as const;

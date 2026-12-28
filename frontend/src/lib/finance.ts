import type { PaymentKind, PaymentMethod } from "./payments";

// Dates are Sabah calendar dates (YYYY-MM-DD). All money here is integer sen.
export type FinanceRange = { from: string; to: string; group: "day" | "month" };
export type FinanceTotals = {
  count: number; advance: number; rental: number; refund: number; net: number;
  security: number; release: number;
};
export type Breakdown = FinanceTotals & { key: string };
export type FinanceTransaction = {
  reference: string; customer: string; vehicle: string; date: string;
  kind: PaymentKind; amount: number; method: PaymentMethod;
};
export type OpenBalance = {
  reference: string; customer: string; vehicle: string; pickupDate: string;
  total: number; paid: number; balance: number;
};
export type FinanceReport = FinanceRange & {
  today: string;
  totals: FinanceTotals;
  periods: Breakdown[]; // YYYY-MM-DD or YYYY-MM, ascending
  methods: Breakdown[];
  vehicles: Breakdown[];
  transactions: FinanceTransaction[]; // newest first, amounts always positive
  outstanding: OpenBalance[]; // all current amounts due regardless of date range
  balanceDue: number;
  securityHeld: number; // current, all bookings
  refundsDue: number; // current rental credits and security to return
};

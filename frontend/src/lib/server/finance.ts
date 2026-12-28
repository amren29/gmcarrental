import type { Client } from "@libsql/client";
import type { Breakdown, FinanceRange, FinanceReport, FinanceTotals, FinanceTransaction, OpenBalance } from "../finance";
import { malaysiaToday, validDate } from "../rental";
import { paymentColumns } from "./payment-sql";
import { RequestError, staffSelect } from "./requests";

const day = 86_400_000;
type Params = Record<string, string | string[] | undefined>;

export function parseFinanceRange(params: Params, now = new Date()): FinanceRange {
  const today = malaysiaToday(now);
  if ((params.from === undefined) !== (params.to === undefined)) {
    throw new RequestError(400, "Choose both a start and an end date.");
  }
  const from = params.from ?? today.slice(0, 8) + "01";
  const to = params.to ?? today;
  const group = params.group ?? "day";
  if (typeof from !== "string" || typeof to !== "string" || !validDate(from) || !validDate(to) ||
      from < "0001-01-01" || to < from || to > today || Date.parse(to) - Date.parse(from) >= 366 * day) {
    throw new RequestError(400, "Choose a valid date range of up to 366 days ending today or earlier in Sabah.");
  }
  if (group !== "day" && group !== "month") throw new RequestError(400, "Choose daily or monthly reporting.");
  return { from, to, group };
}

function blank(): FinanceTotals {
  return { count: 0, advance: 0, rental: 0, refund: 0, security: 0, release: 0, net: 0 };
}

function bucket(map: Map<string, Breakdown>, key: string, id = key) {
  let row = map.get(id);
  if (!row) {
    row = { key, ...blank() };
    map.set(id, row);
  }
  return row;
}

function add(row: FinanceTotals, { amount, kind }: FinanceTransaction) {
  row.count++;
  row[kind] += amount;
  row.net = row.advance + row.rental - row.refund;
}

const vehicleLabel = (name: string, id: string) => name + " · " + id.toUpperCase();

const byNet = (a: Breakdown, b: Breakdown) => b.net - a.net || a.key.localeCompare(b.key);

// The caller checks the Admin role. Use one read snapshot for the selected payment
// dates and today's open balances. Only fields needed in the report leave the DB.
export async function getFinanceReport(db: Client, range: FinanceRange, now = new Date()): Promise<FinanceReport> {
  const { from, to, group } = parseFinanceRange(range, now);
  const [ledger, accounts] = await db.batch([
    {
      sql: `SELECT p.reference, p.kind, p.paid_on, p.method, p.amount_sen, r.vehicle_id,
              json_extract(r.details,'$.name') AS customer,
              json_extract(r.details,'$.vehicleName') AS vehicle
            FROM booking_payments p JOIN rental_requests r ON r.reference = p.reference
            WHERE p.paid_on BETWEEN ? AND ?
            ORDER BY p.paid_on DESC, p.created_at DESC, p.rowid DESC`,
      args: [from, to],
    },
    `WITH balances AS (
        SELECT r.reference, r.status, r.vehicle_id, r.details, ${paymentColumns}
        FROM (${staffSelect}) r WHERE r.status IN ('confirmed','active','returned','cancelled')
      )
      SELECT reference, vehicle_id, paid, held, json_extract(details,'$.name') AS customer,
        json_extract(details,'$.vehicleName') AS vehicle, json_extract(details,'$.trip.pickupDate') AS pickup,
        CASE WHEN status='cancelled' THEN 0 ELSE 100 * json_extract(details,'$.quote.total') END AS total,
        CASE WHEN status IN ('cancelled','returned') THEN 0 ELSE 100 * json_extract(details,'$.quote.deposit') END AS target
      FROM balances ORDER BY pickup, reference`,
  ], "read");

  const totals = blank();
  const periods = new Map<string, Breakdown>();
  const methods = new Map<string, Breakdown>();
  const vehicles = new Map<string, Breakdown>();
  const key = (date: string) => group === "day" ? date : date.slice(0, 7);
  for (let time = Date.parse(from); time <= Date.parse(to); time += day) {
    bucket(periods, key(new Date(time).toISOString().slice(0, 10)));
  }
  const transactions = ledger.rows.map(row => {
    const entry: FinanceTransaction = {
      reference: String(row.reference), customer: String(row.customer), vehicle: vehicleLabel(String(row.vehicle), String(row.vehicle_id)),
      date: String(row.paid_on), amount: Number(row.amount_sen),
      method: row.method as FinanceTransaction["method"], kind: row.kind as FinanceTransaction["kind"],
    };
    add(totals, entry);
    add(bucket(periods, key(entry.date)), entry);
    add(bucket(methods, entry.method), entry);
    add(bucket(vehicles, entry.vehicle, String(row.vehicle_id)), entry);
    return entry;
  });

  let balanceDue = 0, securityHeld = 0, refundsDue = 0;
  const outstanding: OpenBalance[] = [];
  for (const row of accounts.rows) {
    const total = Number(row.total), paid = Number(row.paid), held = Number(row.held);
    const balance = total - paid;
    securityHeld += held;
    refundsDue += Math.max(0, -balance) + Math.max(0, held - Number(row.target));
    if (balance > 0) {
      balanceDue += balance;
      outstanding.push({
        reference: String(row.reference), customer: String(row.customer), vehicle: vehicleLabel(String(row.vehicle), String(row.vehicle_id)),
        pickupDate: String(row.pickup), total, paid, balance,
      });
    }
  }
  return {
    today: malaysiaToday(now), from, to, group, totals, transactions, outstanding, balanceDue, securityHeld, refundsDue,
    periods: Array.from(periods.values()), methods: Array.from(methods.values()).sort(byNet),
    vehicles: Array.from(vehicles.values()).sort(byNet),
  };
}

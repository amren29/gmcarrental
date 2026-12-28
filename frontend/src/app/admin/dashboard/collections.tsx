"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Overview } from "@/lib/server/overview";
import { dayLabel } from "@/lib/format-trip";
import { formatSen } from "@/lib/payments";

const short = new Intl.NumberFormat("en-MY", { notation: "compact", maximumFractionDigits: 2 });

function interval(span: number) {
  const raw = Math.max(1, span / 4);
  const unit = 10 ** Math.floor(Math.log10(raw));
  return unit * ([1, 2, 2.5, 5, 10].find(n => n * unit >= raw) ?? 10);
}

export function Collections({ days }: { days: Overview["collections"] }) {
  const [period, setPeriod] = useState(7);
  const [active, setActive] = useState<number | null>(null);
  const view = days.slice(-period);
  const amounts = view.map(d => d.amount);
  const total = amounts.reduce((sum, v) => sum + v, 0);
  const max = Math.max(0, ...amounts);
  const min = Math.min(0, ...amounts);
  const step = interval(max - min);
  const lower = Math.floor(min / step);
  const upper = Math.ceil(max / step);
  const ticks = Array.from({ length: upper - lower + 1 }, (_, i) => (upper - i) * step);
  const x = (index: number) => 600 * index / (view.length - 1);
  const y = (v: number) => (upper * step - v) / ((upper - lower || 1) * step) * 160;
  const line = amounts.map((v, i) => {
    if (!i) return "M0 " + y(v);
    const mid = (x(i - 1) + x(i)) / 2;
    return ["C", mid, y(amounts[i - 1]), mid, y(v), x(i), y(v)].join(" ");
  }).join(" ");
  const labels = period === 7 ? 7 : 5;
  const tip = active === null ? null : view[active];
  return <section className="dash-panel dash-collections">
    <div className="dash-title">
      <h2>Rental collections</h2>
      <label>
        <select aria-label="Collection period" value={period} onChange={event => {
          setActive(null);
          setPeriod(Number(event.target.value));
        }}>
          {[7, 14, 30].map(n => <option key={n} value={n}>Last {n} days</option>)}
        </select>
        <ChevronDown size={14} />
      </label>
    </div>
    <p className="dash-amount">{formatSen(total)}</p>
    <p className="dash-caption">Net of refunds · Security deposits excluded</p>
    {max === min ? <div className="dash-no-payments">
      <p>No net rental collections for these dates</p>
      <span>{dayLabel(view[0].date)} – {dayLabel(view[view.length - 1].date)}</span>
    </div> : <div className="dash-chart">
      <div className="dash-plot" onMouseLeave={() => setActive(null)}>
        {ticks.map(tick => <div className="dash-rule" key={tick} style={{ top: y(tick) / 1.6 + "%" }}>
          <span>{short.format(tick / 100)}</span>
        </div>)}
        <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="net-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#38946b" stopOpacity=".24" /><stop offset="1" stopColor="#38946b" stopOpacity=".025" />
            </linearGradient>
          </defs>
          <path d={line + " L600 " + y(0) + " L0 " + y(0) + " Z"} fill="url(#net-fill)" />
          <path d={line} stroke="#21634f" strokeWidth="3" vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round" />
        </svg>
        {view.map((day, i) => <button key={day.date} type="button"
          aria-label={dayLabel(day.date) + ", " + formatSen(day.amount)}
          style={{ left: x(i) / 6 + "%", width: 100 / (period - 1) + "%" }}
          onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          onClick={() => setActive(i)} onKeyDown={event => { if (event.key === "Escape") setActive(null); }}>
          {(period === 7 || active === i) && <i style={{ top: y(day.amount) / 1.6 + "%" }} />}
        </button>)}
        {active !== null && tip && <div className="dash-tip" style={{
          left: "clamp(45px, " + x(active) / 6 + "%, 100% - 45px)", top: y(tip.amount) / 1.6 + "%",
        }}>{dayLabel(tip.date)}<strong>{formatSen(tip.amount)}</strong></div>}
        <div className="dash-axis" data-labels={labels}>{Array.from({ length: labels }, (_, i) => {
          const idx = Math.round((period - 1) * i / (labels - 1));
          return <span key={idx} style={{ left: x(idx) / 6 + "%" }}>{dayLabel(view[idx].date).slice(0, -5)}</span>;
        })}</div>
      </div>
    </div>}
  </section>;
}

import doc from "../../data/wafers.json";
import { DEMO_CONFIG, dayToISO, generate } from "./generate";
import { joinSystems, lotKey } from "./join";
import { decodePool, type WafersDoc } from "./pool";
import type { LotRecord, Pattern, SourceRef } from "./types";

export const pool = decodePool(doc as WafersDoc);

/** The demo fab, built once per process. Deterministic: same seed, same fab. */
export const demo = (() => {
  const scenario = generate(pool, DEMO_CONFIG);
  const joined = joinSystems(scenario.exports, DEMO_CONFIG.start);
  const date = (d: number) => dayToISO(DEMO_CONFIG.start, d);
  return { scenario, joined, date, days: DEMO_CONFIG.days, start: DEMO_CONFIG.start };
})();

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const prettyDay = (d: number) => {
  const [, m, dd] = demo.date(d).split("-").map(Number);
  return `${dd} ${MONTHS[m - 1]}`;
};

export function dailyRate(lots: LotRecord[], pattern: Pattern, days: number) {
  const out = Array.from({ length: days }, (_, day) => ({ day, units: 0, defects: 0 }));
  for (const b of lots) {
    const o = out[b.day];
    if (!o) continue;
    o.units += b.units;
    o.defects += b.defects[pattern];
  }
  return out.map((o) => ({ day: o.day, rate: o.units ? o.defects / o.units : 0, units: o.units, defects: o.defects }));
}

/** The raw row(s) behind a source reference, exactly as its system stores them. */
export function recordFor(ref: SourceRef): Record<string, unknown> | null {
  const ex = demo.scenario.exports;
  switch (ref.system) {
    case "MES": {
      const rows = ex.mes.filter((r) => r.lot === ref.id);
      return rows.length ? { lot: ref.id, route: rows } : null;
    }
    case "FDC":
      return (ex.fdc.find((r) => r.run === ref.id) as unknown as Record<string, unknown>) ?? null;
    case "SORT":
      return (ex.sort.find((r) => r.wafer_id === ref.id) as unknown as Record<string, unknown>) ?? null;
    case "CMMS":
      return (ex.cmms.find((r) => r.id === ref.id) as unknown as Record<string, unknown>) ?? null;
  }
}

export const lotByAnyId = (x: string) => {
  const k = lotKey(x);
  return demo.joined.lots.find((l) => l.key === k) ?? null;
};

export const pct = (x: number, digits?: number) => `${(x * 100).toFixed(digits ?? (x < 0.01 ? 2 : 1))}%`;
export const inr = (x: number) => "₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(x);
export const lakh = (x: number) => (x >= 1e7 ? `₹${(x / 1e7).toFixed(2)} crore` : `₹${(x / 1e5).toFixed(1)} lakh`);

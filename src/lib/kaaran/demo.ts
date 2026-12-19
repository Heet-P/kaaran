import { DEMO_CONFIG, dayToISO, generate } from "./generate";
import { joinSystems } from "./join";
import type { BatchRecord, DefectType, SourceRef } from "./types";

/** The demo plant, built once per process. Deterministic: same seed, same plant. */
export const demo = (() => {
  const scenario = generate(DEMO_CONFIG);
  const joined = joinSystems(scenario.exports, DEMO_CONFIG.start);
  const date = (d: number) => dayToISO(DEMO_CONFIG.start, d);
  return { scenario, joined, date, days: DEMO_CONFIG.days, start: DEMO_CONFIG.start };
})();

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const prettyDay = (d: number) => {
  const [, m, dd] = demo.date(d).split("-").map(Number);
  return `${dd} ${MONTHS[m - 1]}`;
};

export function dailyRate(batches: BatchRecord[], defect: DefectType, days: number) {
  const out = Array.from({ length: days }, (_, day) => ({ day, units: 0, defects: 0 }));
  for (const b of batches) {
    const o = out[b.day];
    if (!o) continue;
    o.units += b.units;
    o.defects += b.defects[defect];
  }
  return out.map((o) => ({ day: o.day, rate: o.units ? o.defects / o.units : 0, units: o.units, defects: o.defects }));
}

/** The raw row behind a source reference, exactly as its system stores it. */
export function recordFor(ref: SourceRef): Record<string, unknown> | null {
  const ex = demo.scenario.exports;
  switch (ref.system) {
    case "ERP":
      return (ex.erp.find((r) => r.lot === ref.id) as unknown as Record<string, unknown>) ?? null;
    case "SCADA":
      return (ex.scada.find((r) => r.run === ref.id) as unknown as Record<string, unknown>) ?? null;
    case "MES":
      return (ex.mes.find((r) => r.batch === ref.id) as unknown as Record<string, unknown>) ?? null;
    case "LIMS":
      return (ex.lims.find((r) => r.sample_ref === ref.id) as unknown as Record<string, unknown>) ?? null;
    case "CMMS":
      return (ex.cmms.find((r) => r.id === ref.id) as unknown as Record<string, unknown>) ?? null;
  }
}

export const pct = (x: number, digits?: number) => `${(x * 100).toFixed(digits ?? (x < 0.01 ? 2 : 1))}%`;
export const inr = (x: number) => "₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(x);

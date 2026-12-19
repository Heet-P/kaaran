// Cross-system join: MES routing + FDC counters + wafer sort, keyed on one lot number.
import { PATTERNS, type FabExports, type JoinStats, type LotRecord, type Pattern, type SourceRef } from "./types";

/** "LT-24417", "lt24417", "24417.W07" -> 24417 */
export const lotKey = (x: string) => {
  const m = x.match(/(\d{4,6})/);
  return m ? parseInt(m[1], 10) : NaN;
};

/** MES writes IST "dd-mm-yyyy HH:MM". */
export const mesTime = (s: string) => {
  const [d, t] = s.split(" ");
  const [dd, mm, yyyy] = d.split("-").map(Number);
  const [h, m] = t.split(":").map(Number);
  return Date.UTC(yyyy, mm - 1, dd, h, m) - 5.5 * 3600000;
};

export interface Joined {
  lots: LotRecord[];
  stats: JoinStats;
  t0: number;
}

export function joinSystems(ex: FabExports, startISO: string): Joined {
  const t0 = Date.parse(startISO + "T00:00:00+05:30");
  const steps = new Map<number, typeof ex.mes>();
  for (const s of ex.mes) {
    const k = lotKey(s.lot);
    (steps.get(k) ?? steps.set(k, []).get(k)!).push(s);
  }
  const fdc = new Map<number, typeof ex.fdc>();
  for (const r of ex.fdc) for (const l of r.lots) {
    const k = lotKey(l);
    (fdc.get(k) ?? fdc.set(k, []).get(k)!).push(r);
  }
  const sort = new Map<number, typeof ex.sort>();
  const orphans: JoinStats["orphans"] = [];
  for (const w of ex.sort) {
    const k = lotKey(w.wafer_id);
    if (Number.isNaN(k)) {
      orphans.push({ system: "SORT", id: w.wafer_id, reason: "engineering wafer, no production lot number" });
      continue;
    }
    (sort.get(k) ?? sort.set(k, []).get(k)!).push(w);
  }

  const lots: LotRecord[] = [];
  for (const [k, st] of steps) {
    const wafers = sort.get(k);
    if (!wafers?.length) {
      orphans.push({ system: "MES", id: st[0].lot, reason: "no wafer-sort results yet (lot on hold)" });
      continue;
    }
    const by = (step: string) => st.find((s) => s.step === step);
    const litho = by("LITHO")!, etch = by("ETCH")!, cmp = by("CMP")!, wet = by("WET")!;
    const runs = fdc.get(k) ?? [];
    const etchRun = runs.find((r) => r.rf_hours != null);
    const cmpRun = runs.find((r) => r.pad_hours != null);
    const [pad, slurry] = (cmp.consumable ?? " · ").split(" · ");
    const ts = mesTime(litho.track_in);
    const defects = Object.fromEntries(PATTERNS.map((p) => [p, 0])) as Record<Pattern, number>;
    for (const w of wafers) if (w.pattern !== "None") defects[w.pattern]++;
    const refs: SourceRef[] = [
      { system: "MES", id: litho.lot },
      ...(etchRun ? [{ system: "FDC" as const, id: etchRun.run }] : []),
      ...(cmpRun ? [{ system: "FDC" as const, id: cmpRun.run }] : []),
      ...wafers.map((w) => ({ system: "SORT" as const, id: w.wafer_id })),
    ];
    lots.push({
      key: k,
      lot: litho.lot,
      name: wafers[0].source,
      wafers: wafers.map((w) => w.map),
      day: Math.floor((ts - t0) / 86400000),
      ts,
      units: wafers.length,
      defects,
      yield: wafers.reduce((s, w) => s + w.yield, 0) / wafers.length,
      scanner: litho.tool,
      etch: etch.chamber ?? etch.tool,
      cmp: cmp.tool,
      pad,
      slurry,
      wet: wet.tool,
      shift: litho.shift,
      operator: litho.operator,
      rf_hours: etchRun?.rf_hours ?? null,
      pad_hours: cmpRun?.pad_hours ?? null,
      refs,
    });
  }
  lots.sort((a, b) => a.ts - b.ts);
  return {
    lots,
    t0,
    stats: {
      systems: [
        { name: "MES", rows: ex.mes.length, idFormat: "LT-24417 · track-in dd-mm-yyyy HH:MM IST" },
        { name: "FDC", rows: ex.fdc.length, idFormat: "run ETX2B_20261117_0832 · lots lt24417" },
        { name: "SORT", rows: ex.sort.length, idFormat: "wafer 24417.W07" },
        { name: "CMMS", rows: ex.cmms.length, idFormat: "work order WO-4117 · ISO date" },
      ],
      linked: lots.length,
      orphans,
    },
  };
}

// Cross-system join: every system names the same things differently.
import type { BatchRecord, DefectType, JoinStats, PlantExports, SourceRef } from "./types";

const IST = 5.5 * 3600 * 1000;

/** "B-0117" | "b117" | 117 → 117 */
export const batchKey = (x: string | number) => (typeof x === "number" ? x : parseInt(String(x).replace(/\D/g, ""), 10));
/** "RM/24/0417" | "RM-24-417" → "RM-24-417" */
export const lotKey = (x: string) => {
  const m = x.match(/RM\D+(\d+)\D+0*(\d+)/i);
  return m ? `RM-${m[1]}-${m[2]}` : x;
};
/** "F2-1123" | "F2/1123" → "F2-1123" */
export const runKey = (x: string) => x.replace(/[\/_ ]/g, "-").toUpperCase();
/** "16-11-2026 22:41" (IST) → epoch ms */
export const mesTime = (s: string) => {
  const [d, t] = s.split(" ");
  const [dd, mm, yyyy] = d.split("-").map(Number);
  const [h, m] = t.split(":").map(Number);
  return Date.UTC(yyyy, mm - 1, dd, h, m) - IST;
};

export interface Joined {
  batches: BatchRecord[];
  stats: JoinStats;
  t0: number;
}

export function joinSystems(ex: PlantExports, startISO: string): Joined {
  const t0 = Date.parse(startISO + "T00:00:00Z") - IST;
  const lots = new Map(ex.erp.map((l) => [lotKey(l.lot), l]));
  const runs = new Map(ex.scada.map((r) => [runKey(r.run), r]));
  const runByLoad = new Map<number, (typeof ex.scada)[number]>();
  for (const r of ex.scada) for (const b of r.loads) runByLoad.set(batchKey(b), r);
  const qc = new Map(ex.lims.map((q) => [batchKey(q.batch_no), q]));
  const orphans: JoinStats["orphans"] = [];
  const mesKeys = new Set<number>();
  const batches: BatchRecord[] = [];

  for (const m of ex.mes) {
    const key = batchKey(m.batch);
    mesKeys.add(key);
    const q = qc.get(key);
    if (!q) {
      orphans.push({ system: "MES", id: m.batch, reason: "No inspection result in LIMS" });
      continue;
    }
    const run = m.furnace_run ? runs.get(runKey(m.furnace_run)) ?? runByLoad.get(key) ?? null : null;
    if (!run) orphans.push({ system: "MES", id: m.batch, reason: "Rework batch: no furnace run (kept, heat-treatment unknown)" });
    const lot = lots.get(lotKey(m.material)) ?? null;
    if (!lot) orphans.push({ system: "MES", id: m.batch, reason: `Material ${m.material} not found in ERP` });
    const ts = mesTime(m.start);
    const refs: SourceRef[] = [
      { system: "MES", id: m.batch },
      { system: "LIMS", id: q.sample_ref },
    ];
    if (run) refs.push({ system: "SCADA", id: run.run });
    if (lot) refs.push({ system: "ERP", id: lot.lot });
    const defects = { crack: q.crack, low_hardness: q.low_hardness, dimensional: q.dimensional, surface: q.surface } as Record<DefectType, number>;
    batches.push({
      key,
      batch: m.batch,
      day: Math.floor((ts - t0) / 86400000),
      ts,
      units: q.inspected,
      defects,
      hrc: q.hrc_avg,
      furnace: run?.furnace ?? null,
      run: run?.run ?? null,
      carb_avg: run?.carb_avg ?? null,
      quench_oil_c: run?.quench_oil_c ?? null,
      supplier: lot?.supplier ?? null,
      lot: lot?.lot ?? null,
      S: lot?.S ?? null,
      line: m.line,
      machine: m.machine,
      torque_tool: m.torque_tool,
      shift: m.shift,
      operator: m.operator,
      refs,
    });
  }
  for (const q of ex.lims) if (!mesKeys.has(batchKey(q.batch_no))) orphans.push({ system: "LIMS", id: q.sample_ref, reason: `Batch ${q.batch_no} does not exist in MES` });

  batches.sort((a, b) => a.ts - b.ts);
  return {
    batches,
    t0,
    stats: {
      systems: [
        { name: "ERP", rows: ex.erp.length, idFormat: "RM/24/0417" },
        { name: "SCADA", rows: ex.scada.length, idFormat: "F2-1123 · epoch seconds" },
        { name: "MES", rows: ex.mes.length, idFormat: "B-0117 · RM-24-417 · F2/1123 · dd-mm-yyyy" },
        { name: "LIMS", rows: ex.lims.length, idFormat: "QC-117 · batch 117" },
        { name: "CMMS", rows: ex.cmms.length, idFormat: "free text + asset tag" },
      ],
      linked: batches.length,
      orphans,
    },
  };
}

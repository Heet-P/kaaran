// Deterministic synthetic plant: 6 weeks of gear production across four systems,
// with root causes planted so the engine's answers can be checked.
import type { CmmsEvent, DefectType, ErpLot, LimsResult, MesBatch, PlantExports, ScadaRun } from "./types";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type R = () => number;
const pick = <T,>(r: R, xs: T[]) => xs[Math.floor(r() * xs.length)];
const normal = (r: R) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
const binom = (r: R, n: number, p: number) => {
  let k = 0;
  for (let i = 0; i < n; i++) if (r() < p) k++;
  return k;
};
const weighted = <T,>(r: R, items: [T, number][]) => {
  let x = r() * items.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of items) if ((x -= w) <= 0) return v;
  return items[items.length - 1][0];
};

/** A planted cause. `truth` is the candidate id the engine should find. */
export type PlantedCause =
  | { kind: "furnace_drift"; furnace: string; onset: number; drop: number }
  | { kind: "quench_hot"; furnace: string; onset: number }
  | { kind: "sulfur_lot"; supplier: string; day: number }
  | { kind: "tool_drift"; tool: string; onset: number }
  | { kind: "spindle_wear"; machine: string; onset: number };

export interface ScenarioConfig {
  seed: number;
  days: number;
  start: string; // ISO date of day 0 (IST)
  causes: PlantedCause[];
  /** Night shift mostly runs furnace F2, so shift C looks guilty when F2 is the cause. */
  confoundShiftWithF2: boolean;
  /** Events that look suspicious but change nothing. */
  decoys: boolean;
}

export interface Scenario {
  config: ScenarioConfig;
  exports: PlantExports;
  /** Ground truth: which defect each planted cause drives, and the candidate id expected. */
  truth: { cause: PlantedCause; defect: DefectType; candidate: string; alt: string[]; onsetDay: number }[];
}

export const DEMO_CONFIG: ScenarioConfig = {
  seed: 2026,
  days: 42,
  start: "2026-11-02",
  causes: [
    { kind: "furnace_drift", furnace: "F2", onset: 18, drop: 14 },
    { kind: "sulfur_lot", supplier: "Deccan Alloy Bars", day: 27 },
  ],
  confoundShiftWithF2: true,
  decoys: true,
};

const SUPPLIERS: [string, number][] = [
  ["Shakti Steel Works", 0.45],
  ["Narmada Special Steels", 0.35],
  ["Deccan Alloy Bars", 0.2],
];
const BASE: Record<DefectType, number> = { crack: 0.003, low_hardness: 0.004, dimensional: 0.005, surface: 0.006 };
const OPERATORS: Record<string, string[]> = {
  A: ["OP-03", "OP-07", "OP-11"],
  B: ["OP-05", "OP-09", "OP-12"],
  C: ["OP-14", "OP-16", "OP-18"],
};
const SHIFT_START: Record<string, number> = { A: 6, B: 14, C: 22 };
const IST = 5.5 * 3600 * 1000;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
export const dayToISO = (start: string, day: number) => {
  const d = new Date(Date.parse(start + "T00:00:00Z") + day * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export function generate(config: ScenarioConfig): Scenario {
  const r = rng(config.seed);
  const t0 = Date.parse(config.start + "T00:00:00Z") - IST; // midnight IST of day 0, as UTC ms
  const erp: ErpLot[] = [];
  const scada: ScadaRun[] = [];
  const mes: MesBatch[] = [];
  const lims: LimsResult[] = [];
  const cmms: CmmsEvent[] = [];

  const causes = config.causes;
  const drift = causes.filter((c) => c.kind === "furnace_drift");
  const quench = causes.filter((c) => c.kind === "quench_hot");
  const sulfur = causes.filter((c) => c.kind === "sulfur_lot");
  const tools = causes.filter((c) => c.kind === "tool_drift");
  const spindles = causes.filter((c) => c.kind === "spindle_wear");

  // Raw-material lots: each supplier rotates lots; the sulfur cause marks the lot received on its day.
  let lotSeq = 401;
  const current: Record<string, { lot: ErpLot; left: number }> = {};
  const newLot = (supplier: string, day: number): ErpLot => {
    const bad = sulfur.find((s) => s.supplier === supplier && day >= s.day && !erp.some((l) => l.supplier === supplier && l.S > 0.025));
    const lot: ErpLot = {
      lot: `RM/24/${pad(lotSeq++, 4)}`,
      supplier,
      grade: "20MnCr5",
      heat: `HT-${58000 + Math.floor(r() * 900)}`,
      received: dayToISO(config.start, Math.max(0, day - 1)),
      C: +(0.19 + r() * 0.03).toFixed(3),
      Mn: +(1.15 + r() * 0.2).toFixed(2),
      Cr: +(1.0 + r() * 0.2).toFixed(2),
      S: bad ? +(0.033 + r() * 0.004).toFixed(3) : +(0.012 + r() * 0.009).toFixed(3),
    };
    erp.push(lot);
    if (bad) cmms.push({ id: `EV-${cmms.length + 1}`, date: lot.received, asset: supplier, text: `Lot ${lot.lot} accepted under deviation waiver: mill certificate pending` });
    return lot;
  };
  const lotFor = (supplier: string, day: number) => {
    const c = current[supplier];
    const sulfurDue = sulfur.some((s) => s.supplier === supplier && day >= s.day && !erp.some((l) => l.supplier === supplier && l.S > 0.025));
    if (!c || c.left <= 0 || sulfurDue) {
      const lot = newLot(supplier, day);
      current[supplier] = { lot, left: lot.S > 0.025 ? 12 : 7 + Math.floor(r() * 5) };
    }
    current[supplier].left--;
    return current[supplier].lot;
  };

  // Maintenance events tied to planted causes, plus decoys.
  for (const c of drift) cmms.push({ id: "", date: dayToISO(config.start, c.onset), asset: c.furnace, text: `Thermocouple TC-2 replaced on ${c.furnace}; recalibration scheduled` });
  for (const c of quench) cmms.push({ id: "", date: dayToISO(config.start, c.onset), asset: c.furnace, text: `Quench oil cooler on ${c.furnace}: fan motor fault logged, running on backup` });
  for (const c of tools) cmms.push({ id: "", date: dayToISO(config.start, c.onset), asset: c.tool, text: `Torque tool ${c.tool} dropped on line; returned to service` });
  for (const c of spindles) cmms.push({ id: "", date: dayToISO(config.start, c.onset), asset: c.machine, text: `${c.machine} spindle vibration alarm acknowledged` });
  if (config.decoys) {
    cmms.push({ id: "", date: dayToISO(config.start, 20), asset: "T7", text: "Torque tool T7 calibration overdue by 6 days" });
    cmms.push({ id: "", date: dayToISO(config.start, 9), asset: "F1", text: "F1 door seal replaced" });
    cmms.push({ id: "", date: dayToISO(config.start, 31), asset: "CNC-2", text: "CNC-2 coolant concentration topped up" });
    cmms.push({ id: "", date: dayToISO(config.start, 24), asset: "L2", text: "New operator OP-18 started on line L2 (night shift)" });
  }

  let batchNo = 101;
  let runNo = 1101;
  const furnaceShiftWeights = (shift: string): [string, number][] =>
    config.confoundShiftWithF2
      ? shift === "C"
        ? [["F2", 0.7], ["F1", 0.15], ["F3", 0.15]]
        : [["F2", 0.2], ["F1", 0.4], ["F3", 0.4]]
      : [["F1", 1], ["F2", 1], ["F3", 1]];

  for (let day = 0; day < config.days; day++) {
    for (const shift of ["A", "B", "C"]) {
      // One furnace run carries the shift's two batches.
      const furnace = weighted(r, furnaceShiftWeights(shift));
      const runStart = t0 + day * 86400000 + (SHIFT_START[shift] - 4) * 3600000 + Math.floor(r() * 40) * 60000;
      const d = drift.find((c) => c.furnace === furnace && day >= c.onset);
      const q = quench.find((c) => c.furnace === furnace && day >= c.onset);
      const carb = d ? 930 - d.drop + normal(r) * 1.6 : 930 + normal(r) * 2.5;
      const oil = q ? 86 + normal(r) * 2 : 68 + normal(r) * 3;
      const run: ScadaRun = {
        run: `${furnace}-${runNo++}`,
        furnace,
        start: Math.floor(runStart / 1000),
        duration_min: 260 + Math.floor(r() * 30),
        carb_setpoint: 930,
        carb_avg: +carb.toFixed(1),
        quench_oil_c: +oil.toFixed(1),
        temper_c: +(180 + normal(r) * 2).toFixed(1),
        shift,
        operator: pick(r, OPERATORS[shift]),
        loads: [],
      };
      scada.push(run);

      for (let k = 0; k < 2; k++) {
        const no = batchNo++;
        const supplier = weighted(r, SUPPLIERS);
        const lot = lotFor(supplier, day);
        const line = r() < 0.5 ? "L1" : "L2";
        const machine = line === "L1" ? pick(r, ["CNC-1", "CNC-2"]) : pick(r, ["CNC-3", "CNC-4"]);
        const tool = pick(r, ["T3", "T4", "T5", "T6", "T7", "T8"]);
        const rework = r() < 0.012; // rework batches skip the furnace: they become join orphans
        const units = 400;
        const startMs = t0 + day * 86400000 + SHIFT_START[shift] * 3600000 + (k * 3 + 1) * 3600000 + Math.floor(r() * 50) * 60000;
        const ist = new Date(startMs + IST);
        if (!rework) run.loads.push(`b${no}`);
        mes.push({
          batch: `B-${pad(no, 4)}`,
          part: "GR-42T helical gear",
          material: lot.lot.replace(/^RM\/(\d+)\/0*(\d+)$/, "RM-$1-$2"),
          furnace_run: rework ? "" : run.run.replace("-", "/"),
          line,
          machine,
          torque_tool: tool,
          shift,
          operator: run.operator,
          start: `${pad(ist.getUTCDate())}-${pad(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()} ${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}`,
          units,
        });

        // Defect physics: rates follow the measured process values, so dose-response is real.
        const dev = 930 - carb;
        const p: Record<DefectType, number> = { ...BASE };
        if (!rework) {
          if (dev > 10) {
            p.low_hardness += (dev - 10) * 0.016;
            p.crack += (dev - 10) * 0.004;
          }
          if (oil > 80) p.crack += (oil - 80) * 0.0045;
        }
        if (lot.S > 0.025) p.crack += (lot.S - 0.025) * 3.2;
        if (tools.some((c) => c.tool === tool && day >= c.onset)) p.dimensional += 0.04;
        if (spindles.some((c) => c.machine === machine && day >= c.onset)) p.surface += 0.045;
        lims.push({
          sample_ref: `QC-${no}`,
          batch_no: no,
          inspected: units,
          crack: binom(r, units, p.crack),
          low_hardness: binom(r, units, p.low_hardness),
          dimensional: binom(r, units, p.dimensional),
          surface: binom(r, units, p.surface),
          hrc_avg: +(60.5 - Math.max(0, dev - 4) * 0.32 + normal(r) * 0.4).toFixed(1),
        });
      }
    }
  }
  // One LIMS sample keyed with a typo'd batch number: a realistic orphan.
  lims.push({ sample_ref: "QC-9117", batch_no: 9117, inspected: 50, crack: 0, low_hardness: 0, dimensional: 1, surface: 0, hrc_avg: 60.2 });

  cmms.sort((a, b) => a.date.localeCompare(b.date));
  cmms.forEach((e, i) => (e.id = `EV-${pad(i + 1, 3)}`));

  const truth: Scenario["truth"] = [];
  for (const c of causes) {
    if (c.kind === "furnace_drift") {
      truth.push({ cause: c, defect: "low_hardness", candidate: "carb_low=yes", alt: [`furnace=${c.furnace}`], onsetDay: c.onset });
      truth.push({ cause: c, defect: "crack", candidate: "carb_low=yes", alt: [`furnace=${c.furnace}`], onsetDay: c.onset });
    } else if (c.kind === "quench_hot") {
      truth.push({ cause: c, defect: "crack", candidate: "quench_hot=yes", alt: [`furnace=${c.furnace}`], onsetDay: c.onset });
    } else if (c.kind === "sulfur_lot") {
      const bad = erp.find((l) => l.supplier === c.supplier && l.S > 0.025);
      truth.push({ cause: c, defect: "crack", candidate: "sulfur_high=yes", alt: bad ? [`lot=${bad.lot}`] : [], onsetDay: c.day });
    } else if (c.kind === "tool_drift") {
      truth.push({ cause: c, defect: "dimensional", candidate: `torque_tool=${c.tool}`, alt: [], onsetDay: c.onset });
    } else {
      truth.push({ cause: c, defect: "surface", candidate: `machine=${c.machine}`, alt: [], onsetDay: c.onset });
    }
  }
  return { config, exports: { erp, scada, mes, lims, cmms }, truth };
}

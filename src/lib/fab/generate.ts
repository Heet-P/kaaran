// Simulated fab genealogy over real wafer maps.
// WM-811K publishes wafer maps but not which tools each lot ran through, so the route
// (scanner, etch chamber, CMP polisher, pad and slurry lots) and the maintenance log are
// simulated here, and each simulated lot is filled with 25 real wafers. Faults act on tool
// state: a lot that runs through a faulty tool draws more wafers of that fault's pattern.
// The maps and the classifier's calls on them are real; Kaaran is graded on finding the faults.
import { PATTERNS, type CmmsEvent, type FabExports, type FdcRun, type MesStep, type Pattern, type PoolWafer, type SortWafer, type WaferClass } from "./types";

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

export type PlantedCause =
  | { kind: "etch_wear"; chamber: string; onset: number } // PM deferred, kit wears past 400 RF h -> Edge-Ring
  | { kind: "cmp_pad"; tool: string; onset: number } // bad pad lot installed -> Center
  | { kind: "slurry_lot"; day: number } // slurry lot with agglomerates, in use 4 days -> Scratch
  | { kind: "scanner_focus"; scanner: string; onset: number }; // focus drift -> Local

export const CAUSE_PATTERN: Record<PlantedCause["kind"], Pattern> = {
  etch_wear: "Edge-Ring",
  cmp_pad: "Center",
  slurry_lot: "Scratch",
  scanner_focus: "Local",
};

export interface FabConfig {
  seed: number;
  days: number;
  start: string; // ISO date of day 0
  lotsPerDay: number;
  causes: PlantedCause[];
  confoundShift: boolean; // night shift mostly runs the first cause's tool
  decoys: boolean;
  severity?: number; // scales every fault's pattern rate; 1 = the demo's strength
}

export const SCANNERS = ["SCN-1", "SCN-2", "SCN-3"];
export const CHAMBERS = ["ETX-1/A", "ETX-1/B", "ETX-1/C", "ETX-2/A", "ETX-2/B", "ETX-2/C"];
export const POLISHERS = ["CMP-1", "CMP-2", "CMP-3"];
export const WET = ["WET-1", "WET-2"];
const OPS: Record<string, string[]> = { A: ["OP-03", "OP-07", "OP-11"], B: ["OP-02", "OP-05", "OP-09"], C: ["OP-04", "OP-12", "OP-16"] };
const WAFERS_PER_LOT = 25;
const BACKGROUND = 0.07; // chance any wafer shows some pattern regardless of route

export const DEMO_CONFIG: FabConfig = {
  seed: 2026,
  days: 42,
  start: "2026-11-02",
  lotsPerDay: 6,
  causes: [
    { kind: "etch_wear", chamber: "ETX-2/B", onset: 17 },
    { kind: "cmp_pad", tool: "CMP-2", onset: 27 },
    { kind: "slurry_lot", day: 9 },
  ],
  confoundShift: true,
  decoys: true,
};

export const dayToISO = (start: string, d: number) => new Date(Date.parse(start + "T00:00:00Z") + d * 86400000).toISOString().slice(0, 10);

export interface Truth {
  pattern: Pattern;
  candidate: string; // engine candidate id that names the cause
  alt: string[]; // equally valid names for the same thread
  onset: number;
}

export function generate(pool: PoolWafer[], cfg: FabConfig) {
  const r = rng(cfg.seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];

  const bins = new Map<WaferClass, PoolWafer[]>();
  // Draw by the dataset's human label; the engine later sees only the classifier's call (w.cls).
  for (const w of pool) {
    const truth = w.label ?? w.cls;
    (bins.get(truth) ?? bins.set(truth, []).get(truth)!).push(w);
  }
  const patterned = PATTERNS.filter((p) => (bins.get(p)?.length ?? 0) > 0);
  const drawFrom = (cls: WaferClass, used: Set<number>) => {
    const b = bins.get(cls) ?? bins.get("None")!;
    for (let t = 0; t < 8; t++) {
      const w = b[Math.floor(r() * b.length)];
      if (!used.has(w.index)) return w;
    }
    return b[Math.floor(r() * b.length)];
  };

  // Equipment state over time.
  const etch = cfg.causes.find((c) => c.kind === "etch_wear") as Extract<PlantedCause, { kind: "etch_wear" }> | undefined;
  const pad = cfg.causes.find((c) => c.kind === "cmp_pad") as Extract<PlantedCause, { kind: "cmp_pad" }> | undefined;
  const slurry = cfg.causes.find((c) => c.kind === "slurry_lot") as Extract<PlantedCause, { kind: "slurry_lot" }> | undefined;
  const scan = cfg.causes.find((c) => c.kind === "scanner_focus") as Extract<PlantedCause, { kind: "scanner_focus" }> | undefined;

  const lastPM = new Map(CHAMBERS.map((c) => [c, -Math.floor(r() * 30)]));
  const pmEvery = new Map(CHAMBERS.map((c) => [c, 27 + Math.floor(r() * 9)]));
  if (etch) lastPM.set(etch.chamber, etch.onset - 40); // kit crosses 400 RF h at onset
  const padLot = new Map(POLISHERS.map((t) => [t, `PAD-${7100 + Math.floor(r() * 400)}`]));
  const padSince = new Map(POLISHERS.map((t) => [t, -Math.floor(r() * 6)]));
  const padEvery = new Map(POLISHERS.map((t) => [t, 7 + Math.floor(r() * 3)]));
  const badPad = `PAD-${7600 + Math.floor(r() * 300)}`;
  const slurryLots: { from: number; id: string }[] = [];
  for (let d = 0, k = 0; d < cfg.days + 4; d += 4, k++) slurryLots.push({ from: d, id: `SLR-${3300 + k * 17 + Math.floor(r() * 9)}` });
  const slurryOn = (d: number) => [...slurryLots].reverse().find((s) => s.from <= d)!;
  const badSlurry = slurry ? slurryOn(slurry.day) : null;

  const cmms: CmmsEvent[] = [];
  let ev = 1;
  const event = (day: number, asset: string, text: string) => cmms.push({ id: `WO-${4100 + ev++}`, date: dayToISO(cfg.start, day), asset, text });

  const mes: MesStep[] = [];
  const fdc: FdcRun[] = [];
  const sort: SortWafer[] = [];
  const base = 24000 + (cfg.seed % 89) * 11;
  let i = 0;

  const stamp = (m: number) => {
    const ist = new Date(Date.parse(cfg.start + "T00:00:00Z") + m * 60000);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${p(ist.getUTCDate())}-${p(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()} ${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())}`;
  };
  const runId = (tool: string, m: number) => {
    const s = stamp(m);
    return `${tool.replace(/[-/]/g, "")}_${s.slice(6, 10)}${s.slice(3, 5)}${s.slice(0, 2)}_${s.slice(11, 13)}${s.slice(14, 16)}`;
  };

  for (let d = 0; d < cfg.days; d++) {
    for (const c of CHAMBERS) {
      if (etch && c === etch.chamber && d >= etch.onset - 40) continue; // PM deferred
      if (d - lastPM.get(c)! >= pmEvery.get(c)!) {
        lastPM.set(c, d);
        event(d, c, `Preventive maintenance on ${c}: chamber kit replaced`);
      }
    }
    if (etch && d === Math.max(0, etch.onset - 3)) event(d, etch.chamber, `PM on ${etch.chamber} deferred: replacement focus ring on back-order`);
    for (const t of POLISHERS) {
      if (pad && t === pad.tool && d >= pad.onset) {
        if (d === pad.onset) {
          padLot.set(t, badPad);
          padSince.set(t, d);
          event(d, t, `${t} pad changed: new pad lot ${badPad} (second-source vendor)`);
        }
        continue;
      }
      if (d - padSince.get(t)! >= padEvery.get(t)!) {
        padSince.set(t, d);
        padLot.set(t, `PAD-${7100 + Math.floor(r() * 400)}`);
        event(d, t, `${t} pad changed: pad lot ${padLot.get(t)}`);
      }
    }
    if (d === slurryOn(d).from) event(d, "CMP slurry", `Slurry lot ${slurryOn(d).id} put into use on all polishers`);
    if (scan && d === Math.max(0, scan.onset - 1)) event(d, scan.scanner, `${scan.scanner} lens heating calibration updated`);
    if (cfg.decoys) {
      if (d === 12) event(d, "SCN-3", "SCN-3 reticle cleaned and re-qualified");
      if (d === 21) event(d, "WET-1", "WET-1 SC1 bath chemistry refreshed");
      if (d === 24) event(d, "OP-16", "New operator OP-16 started on night shift C");
      if (d === 31) event(d, "CMP-3", "CMP-3 conditioner disk replaced");
    }

    for (let s = 0; s < cfg.lotsPerDay; s++, i++) {
      const id = base + i * 3 + Math.floor(r() * 3);
      const tsMin = d * 1440 + Math.floor(((s + r() * 0.8) / cfg.lotsPerDay) * 1440);
      const hour = Math.floor((tsMin % 1440) / 60);
      const shift = hour >= 6 && hour < 14 ? "A" : hour >= 14 && hour < 22 ? "B" : "C";
      let chamber = pick(CHAMBERS);
      const first = cfg.causes[0];
      // Confounder: the night shift is mostly scheduled on the first faulty tool.
      if (cfg.confoundShift && first && first.kind !== "slurry_lot") {
        const tool = first.kind === "etch_wear" ? first.chamber : null;
        if (tool && shift === "C" && r() < 0.6) chamber = tool;
        if (tool && shift !== "C" && chamber === tool && r() < 0.5) chamber = pick(CHAMBERS.filter((c) => c !== tool));
      }
      let polisher = pick(POLISHERS);
      if (cfg.confoundShift && first?.kind === "cmp_pad") {
        if (shift === "C" && r() < 0.6) polisher = first.tool;
        if (shift !== "C" && polisher === first.tool && r() < 0.5) polisher = pick(POLISHERS.filter((c) => c !== first.tool));
      }
      const scanner = pick(SCANNERS);
      const wet = pick(WET);
      const op = pick(OPS[shift]);
      const rf = (d - lastPM.get(chamber)!) * 10 + Math.floor(r() * 8);
      const padH = Math.round((d - padSince.get(polisher)!) * 14 + r() * 10);
      const slr = slurryOn(d).id;

      // Pattern rates for this lot from the state of the tools it ran through.
      const rate: Partial<Record<Pattern, number>> = {};
      const sev = cfg.severity ?? 1;
      if (etch && chamber === etch.chamber && rf > 400) rate["Edge-Ring"] = sev * Math.min(0.55, 0.1 + (rf - 400) / 450);
      if (pad && polisher === pad.tool && d >= pad.onset) rate.Center = sev * (0.12 + r() * 0.2);
      if (badSlurry && slr === badSlurry.id) rate.Scratch = sev * (0.08 + r() * 0.16);
      if (scan && scanner === scan.scanner && d >= scan.onset) rate.Local = sev * (0.12 + r() * 0.2);

      const lt = `LT-${id}`;
      const used = new Set<number>();
      for (let k = 0; k < WAFERS_PER_LOT; k++) {
        let cls: WaferClass = "None";
        for (const [p, q] of Object.entries(rate) as [Pattern, number][]) if (r() < q) cls = p;
        if (cls === "None" && r() < BACKGROUND) cls = pick(patterned);
        const w = drawFrom(cls, used);
        used.add(w.index);
        sort.push({ wafer_id: `${id}.W${String(k + 1).padStart(2, "0")}`, map: w.index, source: w.source, pattern: w.cls, confidence: w.conf, yield: w.yield, label: w.label });
      }
      mes.push({ lot: lt, step: "LITHO", tool: scanner, operator: op, shift, track_in: stamp(tsMin) });
      mes.push({ lot: lt, step: "ETCH", tool: chamber.split("/")[0], chamber, operator: op, shift, track_in: stamp(tsMin + 95) });
      mes.push({ lot: lt, step: "CMP", tool: polisher, consumable: `${padLot.get(polisher)} · ${slr}`, operator: op, shift, track_in: stamp(tsMin + 210) });
      mes.push({ lot: lt, step: "WET", tool: wet, operator: op, shift, track_in: stamp(tsMin + 260) });
      fdc.push({ run: runId(chamber, tsMin + 95), tool: chamber, rf_hours: rf, lots: [`lt${id}`] });
      fdc.push({ run: runId(polisher, tsMin + 210), tool: polisher, pad_hours: padH, lots: [`lt${id}`] });
    }
  }

  // A few rows that will not join, as in any real export.
  const none = bins.get("None")![0];
  sort.push({ wafer_id: "ENG-0042.W01", map: none.index, source: none.source, pattern: "None", confidence: none.conf, yield: none.yield, label: none.label });
  mes.push({ lot: `LT-${base + i * 3 + 4}`, step: "LITHO", tool: "SCN-1", operator: "OP-03", shift: "A", track_in: stamp(cfg.days * 1440 - 50) });

  const truth: Truth[] = cfg.causes.map((c) => {
    if (c.kind === "etch_wear") return { pattern: "Edge-Ring", candidate: "etch_worn=yes", alt: [`etch=${c.chamber}`], onset: c.onset };
    if (c.kind === "cmp_pad") return { pattern: "Center", candidate: `pad=${badPad}`, alt: [`cmp=${c.tool}`], onset: c.onset };
    if (c.kind === "slurry_lot") return { pattern: "Scratch", candidate: `slurry=${badSlurry!.id}`, alt: [], onset: badSlurry!.from };
    return { pattern: "Local", candidate: `scanner=${c.scanner}`, alt: [], onset: c.onset };
  });

  const exports: FabExports = { mes, fdc, sort, cmms };
  return { exports, truth, config: cfg };
}

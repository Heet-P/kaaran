// Explainable root-cause ranking over the joined batch genealogy.
// Greedy residual attribution: find the factor that explains the most excess defects,
// set its batches aside, and look again. Factors that only looked guilty because they
// travelled with a real cause stop being significant once it is removed ("explained away").
import type { BatchRecord, Candidate, CmmsEvent, DefectType, SourceRef, Stage, SystemName } from "./types";

type Attr = "furnace" | "carb_low" | "quench_hot" | "supplier" | "lot" | "sulfur_high" | "line" | "machine" | "torque_tool" | "shift" | "operator";

const META: Record<Attr, { stage: Stage; system: SystemName; label: (v: string) => string; specificity: number; people?: boolean }> = {
  carb_low: { stage: "Heat treatment", system: "SCADA", label: () => "Carburising temperature below spec (<920 °C)", specificity: 5 },
  quench_hot: { stage: "Heat treatment", system: "SCADA", label: () => "Quench oil above 80 °C", specificity: 5 },
  sulfur_high: { stage: "Raw material", system: "ERP", label: () => "Steel sulfur above 0.025 %", specificity: 5 },
  lot: { stage: "Raw material", system: "ERP", label: (v) => `Material lot ${v}`, specificity: 4 },
  furnace: { stage: "Heat treatment", system: "SCADA", label: (v) => `Furnace ${v}`, specificity: 3 },
  machine: { stage: "Machining", system: "MES", label: (v) => `Machine ${v}`, specificity: 3 },
  torque_tool: { stage: "Machining", system: "MES", label: (v) => `Torque tool ${v}`, specificity: 3 },
  supplier: { stage: "Raw material", system: "ERP", label: (v) => `Supplier ${v}`, specificity: 2 },
  line: { stage: "Machining", system: "MES", label: (v) => `Line ${v}`, specificity: 2 },
  shift: { stage: "People & time", system: "MES", label: (v) => `Shift ${v}${v === "C" ? " (night)" : ""}`, specificity: 1, people: true },
  operator: { stage: "People & time", system: "MES", label: (v) => `Operator ${v}`, specificity: 1, people: true },
};

/** How plausible each factor is for each defect, from heat-treatment metallurgy. */
const PRIOR: Record<DefectType, Partial<Record<Attr, number>>> = {
  low_hardness: { carb_low: 1, furnace: 0.9, quench_hot: 0.6, lot: 0.4, supplier: 0.35, sulfur_high: 0.2, machine: 0.1, line: 0.1, torque_tool: 0.05, shift: 0.25, operator: 0.25 },
  crack: { quench_hot: 1, sulfur_high: 1, lot: 0.8, carb_low: 0.7, furnace: 0.7, supplier: 0.6, machine: 0.3, line: 0.2, torque_tool: 0.2, shift: 0.25, operator: 0.25 },
  dimensional: { torque_tool: 1, machine: 0.9, line: 0.6, furnace: 0.35, carb_low: 0.2, quench_hot: 0.4, lot: 0.2, supplier: 0.2, sulfur_high: 0.1, shift: 0.25, operator: 0.25 },
  surface: { machine: 1, line: 0.6, torque_tool: 0.3, quench_hot: 0.5, furnace: 0.3, carb_low: 0.2, lot: 0.3, supplier: 0.3, sulfur_high: 0.2, shift: 0.25, operator: 0.25 },
};

const MECHANISM: Partial<Record<Attr, string>> = {
  carb_low: "Too little carbon diffuses into the gear surface at low carburising temperature, so the case never reaches full hardness.",
  quench_hot: "Hot quench oil cools the gear unevenly, leaving residual stress that opens into quench cracks.",
  sulfur_high: "High sulfur forms manganese-sulfide stringers in the steel; they act as crack starters during quenching.",
  torque_tool: "A torque tool out of calibration clamps parts unevenly during machining, pushing dimensions out of tolerance.",
  machine: "Spindle wear on one machine shows up as chatter marks on the tooth surface.",
};

function valuesOf(b: BatchRecord): [Attr, string][] {
  const out: [Attr, string][] = [
    ["line", b.line],
    ["machine", b.machine],
    ["torque_tool", b.torque_tool],
    ["shift", b.shift],
    ["operator", b.operator],
  ];
  if (b.furnace) out.push(["furnace", b.furnace]);
  if (b.carb_avg != null) out.push(["carb_low", b.carb_avg < 920 ? "yes" : "no"]);
  if (b.quench_oil_c != null) out.push(["quench_hot", b.quench_oil_c > 80 ? "yes" : "no"]);
  if (b.supplier) out.push(["supplier", b.supplier]);
  if (b.lot) out.push(["lot", b.lot]);
  if (b.S != null) out.push(["sulfur_high", b.S > 0.025 ? "yes" : "no"]);
  return out;
}

export function candidateOf(id: string): Candidate {
  const [attr, value] = id.split("=") as [Attr, string];
  const m = META[attr];
  return { id, attr, value, label: m.label(value), stage: m.stage, system: m.system };
}

// --- statistics -------------------------------------------------------------
const erfc = (x: number) => {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
};
/** One-sided two-proportion z-test p-value for rate(G) > rate(rest). */
function pValue(dG: number, nG: number, dR: number, nR: number) {
  if (nG === 0 || nR === 0) return 1;
  const p = (dG + dR) / (nG + nR);
  const se = Math.sqrt(p * (1 - p) * (1 / nG + 1 / nR));
  if (se === 0) return 1;
  const z = (dG / nG - dR / nR) / se;
  return Math.max(1e-300, 0.5 * erfc(z / Math.SQRT2));
}

export interface FactorStat {
  candidate: Candidate;
  batches: number;
  units: number;
  defects: number;
  rate: number;
  restRate: number;
  lift: number;
  excess: number; // defects above what the rest of the plant's rate predicts
  p: number;
  people: boolean;
  keys: number[];
}

function factorStats(pool: BatchRecord[], defect: DefectType): FactorStat[] {
  const groups = new Map<string, BatchRecord[]>();
  for (const b of pool) for (const [a, v] of valuesOf(b)) {
    if ((a === "carb_low" || a === "quench_hot" || a === "sulfur_high") && v === "no") continue;
    const id = `${a}=${v}`;
    (groups.get(id) ?? groups.set(id, []).get(id)!).push(b);
  }
  const U = pool.reduce((s, b) => s + b.units, 0);
  const D = pool.reduce((s, b) => s + b.defects[defect], 0);
  const out: FactorStat[] = [];
  for (const [id, g] of groups) {
    if (g.length < 3 || g.length === pool.length) continue;
    const nG = g.reduce((s, b) => s + b.units, 0);
    const dG = g.reduce((s, b) => s + b.defects[defect], 0);
    const nR = U - nG;
    const dR = D - dG;
    const rate = dG / nG;
    const restRate = nR ? dR / nR : 0;
    const attr = id.split("=")[0] as Attr;
    out.push({
      candidate: candidateOf(id),
      batches: g.length,
      units: nG,
      defects: dG,
      rate,
      restRate,
      lift: restRate > 0 ? rate / restRate : rate > 0 ? 99 : 1,
      excess: dG - nG * restRate,
      p: pValue(dG, nG, dR, nR),
      people: !!META[attr].people,
      keys: g.map((b) => b.key),
    });
  }
  return out.sort((a, b) => b.excess - a.excess);
}

const jaccard = (a: number[], b: number[]) => {
  const s = new Set(a);
  const inter = b.filter((x) => s.has(x)).length;
  return inter / (a.length + b.length - inter);
};

// --- time -------------------------------------------------------------------
export interface Onset {
  day: number;
  before: number;
  after: number;
  batchesBefore: number;
  batchesAfter: number;
}
/** Best single change point in a group's defect rate over time (binomial likelihood ratio). */
export function changePoint(group: BatchRecord[], defect: DefectType): Onset | null {
  const g = [...group].sort((a, b) => a.ts - b.ts);
  if (g.length < 8) return null;
  const ll = (d: number, n: number) => (d === 0 || d === n ? 0 : d * Math.log(d / n) + (n - d) * Math.log(1 - d / n));
  const N = g.reduce((s, b) => s + b.units, 0);
  const Dt = g.reduce((s, b) => s + b.defects[defect], 0);
  const base = ll(Dt, N);
  let best: Onset | null = null;
  let bestGain = 12; // likelihood-ratio threshold
  let n1 = 0, d1 = 0;
  for (let i = 0; i < g.length - 3; i++) {
    n1 += g[i].units;
    d1 += g[i].defects[defect];
    if (i < 2) continue;
    const gain = ll(d1, n1) + ll(Dt - d1, N - n1) - base;
    const after = (Dt - d1) / (N - n1);
    if (gain > bestGain && after > d1 / n1) {
      bestGain = gain;
      best = { day: g[i + 1].day, before: d1 / n1, after, batchesBefore: i + 1, batchesAfter: g.length - i - 1 };
    }
  }
  return best;
}

function spearman(xs: number[], ys: number[]) {
  const rank = (v: number[]) => {
    const idx = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
    const r = new Array(v.length);
    idx.forEach(([, i], k) => (r[i] = k));
    return r as number[];
  };
  const rx = rank(xs), ry = rank(ys), n = xs.length;
  if (n < 5) return 0;
  const mx = (n - 1) / 2;
  let num = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) {
    num += (rx[i] - mx) * (ry[i] - mx);
    sx += (rx[i] - mx) ** 2;
    sy += (ry[i] - mx) ** 2;
  }
  return num / Math.sqrt(sx * sy);
}

// --- investigation ----------------------------------------------------------
export interface Evidence {
  kind: "rate" | "onset" | "event" | "dose" | "mechanism" | "explained" | "corroborates";
  text: string;
  refs: SourceRef[];
}

export interface Finding {
  rank: number;
  factor: FactorStat;
  thread: FactorStat[]; // other factors describing the same batches (same causal thread)
  explainedAway: FactorStat[];
  onset: Onset | null;
  events: CmmsEvent[];
  dose: { variable: string; rho: number } | null;
  confidence: number;
  verdict: "Likely cause" | "Possible cause" | "Weak lead";
  parts: { significance: number; coverage: number; mechanism: number; timing: number; dose: number };
  evidence: Evidence[];
  mechanism: string | null;
}

export interface Investigation {
  defect: DefectType;
  batches: number;
  units: number;
  defects: number;
  rate: number;
  findings: Finding[];
  initial: FactorStat[]; // first-look ranking, before anything is explained away
  undetermined: boolean;
  alpha: number;
}

const DOSE_VAR: Partial<Record<Attr, { name: string; get: (b: BatchRecord) => number | null }>> = {
  carb_low: { name: "carburising shortfall (930 °C − actual)", get: (b) => (b.carb_avg == null ? null : 930 - b.carb_avg) },
  furnace: { name: "carburising shortfall (930 °C − actual)", get: (b) => (b.carb_avg == null ? null : 930 - b.carb_avg) },
  quench_hot: { name: "quench oil temperature", get: (b) => b.quench_oil_c },
  sulfur_high: { name: "steel sulfur %", get: (b) => b.S },
  lot: { name: "steel sulfur %", get: (b) => b.S },
};

const pct = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1)}%`;

export function investigate(all: BatchRecord[], events: CmmsEvent[], defect: DefectType, opts: { upToDay?: number; dayToISO?: (d: number) => string; dayLabel?: (d: number) => string } = {}): Investigation {
  const batches = opts.upToDay == null ? all : all.filter((b) => b.day <= opts.upToDay!);
  const U = batches.reduce((s, b) => s + b.units, 0);
  const D = batches.reduce((s, b) => s + b.defects[defect], 0);
  const byKey = new Map(batches.map((b) => [b.key, b]));
  const date = opts.dayToISO ?? ((d: number) => `day ${d}`);
  const label = opts.dayLabel ?? date;
  let pool = batches;
  const initial = factorStats(pool, defect);
  const alpha = 0.01 / Math.max(1, initial.length);
  const isSig = (f: FactorStat) => f.p < alpha && f.lift > 1.5 && f.excess >= 5;
  const findings: Finding[] = [];
  let current = initial;

  for (let round = 0; round < 3; round++) {
    const sig = current.filter(isSig);
    if (!sig.length) break;
    // People and shifts are only named when no equipment or material factor explains the excess.
    let top = sig.find((f) => !f.people) ?? sig[0];
    // Drill down: if most of the excess sits inside a narrower group (one lot of a supplier,
    // one machine of a line), that narrower group is the better explanation.
    for (let guard = 0; guard < 4; guard++) {
      const inTop = new Set(top.keys);
      const sub = sig.find((f) => f !== top && f.batches < top.batches && !f.people && f.keys.filter((k) => inTop.has(k)).length / f.keys.length >= 0.9 && f.excess >= 0.7 * top.excess);
      if (!sub) break;
      top = sub;
    }
    const thread = sig.filter((f) => f !== top && jaccard(f.keys, top.keys) >= 0.45);
    // Representative: the most specific description of the same batches.
    const rep = [top, ...thread].sort((a, b) => META[b.candidate.attr as Attr].specificity - META[a.candidate.attr as Attr].specificity || a.p - b.p)[0];
    const others = [top, ...thread].filter((f) => f !== rep);
    const groupKeys = new Set(rep.keys);
    const nextPool = pool.filter((b) => !groupKeys.has(b.key));
    const next = factorStats(nextPool, defect);
    const nextSig = new Set(next.filter(isSig).map((f) => f.candidate.id));
    const explainedAway = sig
      .filter((f) => f !== rep && !others.includes(f) && !nextSig.has(f.candidate.id) && !f.keys.every((k) => groupKeys.has(k)))
      .sort((a, b) => Number(b.people) - Number(a.people) || (b.candidate.attr === "supplier" ? 1 : 0) - (a.candidate.attr === "supplier" ? 1 : 0) || b.excess - a.excess)
      .slice(0, 4);

    // Timing: change point on the widest equipment group in the thread, else the factor itself.
    const attr = rep.candidate.attr as Attr;
    const equip = [rep, ...others].find((f) => ["furnace", "machine", "torque_tool"].includes(f.candidate.attr));
    const timingGroup = (equip ?? rep).keys.map((k) => byKey.get(k)!).filter(Boolean);
    const onset = changePoint(timingGroup, defect);
    const firstDay = Math.min(...rep.keys.map((k) => byKey.get(k)!.day));
    const anchor = onset?.day ?? firstDay;
    const assets = new Set([rep, ...others].flatMap((f) => [f.candidate.value]).concat(rep.keys.flatMap((k) => [byKey.get(k)!.furnace ?? "", byKey.get(k)!.lot ?? "", byKey.get(k)!.supplier ?? ""]).filter(Boolean)));
    const dayOf = (iso: string) => Math.round((Date.parse(iso) - Date.parse(date(0))) / 86400000);
    const near = events.filter((e) => {
      const d = dayOf(e.date);
      const hit = assets.has(e.asset) || [...assets].some((a) => a.length > 3 && e.text.includes(a));
      return hit && d >= anchor - 4 && d <= anchor + 1;
    });

    // Dose-response on the process variable behind this thread.
    const dv = DOSE_VAR[attr] ?? (equip ? DOSE_VAR[equip.candidate.attr as Attr] : undefined);
    let dose: Finding["dose"] = null;
    if (dv) {
      const pts = batches.map((b) => [dv.get(b), b.defects[defect] / b.units] as const).filter((p): p is [number, number] => p[0] != null);
      const rho = spearman(pts.map((p) => p[0]), pts.map((p) => p[1]));
      if (Math.abs(rho) > 0.2) dose = { variable: dv.name, rho };
    }

    const prior = PRIOR[defect][attr] ?? 0.2;
    const parts = {
      significance: Math.min(1, -Math.log10(rep.p) / 12),
      coverage: Math.min(1, rep.defects / Math.max(1, D) / 0.5),
      mechanism: prior,
      timing: near.length ? 1 : onset ? 0.6 : 0.3,
      dose: dose ? Math.min(1, Math.abs(dose.rho) / 0.5) : 0,
    };
    const confidence = 0.3 * parts.significance + 0.2 * parts.coverage + 0.2 * parts.mechanism + 0.2 * parts.timing + 0.1 * parts.dose;
    let verdict: Finding["verdict"] = confidence >= 0.7 ? "Likely cause" : confidence >= 0.5 ? "Possible cause" : "Weak lead";
    if (rep.people && verdict === "Likely cause") verdict = "Possible cause";

    const sampleRefs = (f: FactorStat, n = 4): SourceRef[] => {
      const worst = f.keys.map((k) => byKey.get(k)!).sort((a, b) => b.defects[defect] / b.units - a.defects[defect] / a.units).slice(0, n);
      return worst.flatMap((b) => b.refs.filter((r) => r.system === rep.candidate.system || r.system === "LIMS").slice(0, 2));
    };
    const evidence: Evidence[] = [
      {
        kind: "rate",
        text: `${rep.candidate.label}: ${pct(rep.rate)} ${defect.replace("_", " ")} rate across ${rep.batches} batches vs ${pct(rep.restRate)} everywhere else (${rep.lift.toFixed(1)}×). ${Math.round(rep.excess)} extra defective gears.`,
        refs: sampleRefs(rep),
      },
    ];
    if (onset) evidence.push({ kind: "onset", text: `${equip ? equip.candidate.label : rep.candidate.label} ran at ${pct(onset.before)} until ${label(onset.day)}, then ${pct(onset.after)}.`, refs: [] });
    for (const e of near) evidence.push({ kind: "event", text: `${label(dayOf(e.date))}: ${e.text}`, refs: [{ system: "CMMS", id: e.id }] });
    if (dose) evidence.push({ kind: "dose", text: `More ${dose.variable}, more defects: rank correlation ${dose.rho.toFixed(2)} across ${batches.length} batches.`, refs: [] });
    for (const o of others) evidence.push({ kind: "corroborates", text: `Same batches seen from another system: ${o.candidate.label} (${o.lift.toFixed(1)}×).`, refs: [] });
    for (const x of explainedAway)
      evidence.push({
        kind: "explained",
        text: `${x.candidate.label} first looked guilty (${x.lift.toFixed(1)}×) only because it shares batches with this cause. Once those batches are set aside it is no longer significant.${x.people ? " No person or shift is blamed." : ""}`,
        refs: [],
      });

    findings.push({ rank: round + 1, factor: rep, thread: others, explainedAway, onset, events: near, dose, confidence, verdict, parts, evidence, mechanism: MECHANISM[attr] ?? null });
    pool = nextPool;
    current = next;
  }

  return {
    defect,
    batches: batches.length,
    units: U,
    defects: D,
    rate: U ? D / U : 0,
    findings,
    initial,
    undetermined: !findings.length || findings[0].confidence < 0.5,
    alpha,
  };
}

/** What if this cause had never happened: its batches run at the rest of the plant's rate. */
export function whatIf(f: Finding, costPerGear = 1850) {
  const avoided = Math.max(0, Math.round(f.factor.excess));
  return { avoided, rupees: avoided * costPerGear, ratePerBatch: f.factor.restRate };
}

/** Replay the period day by day: when would Kaaran have raised this cause? */
export function earlyWarning(all: BatchRecord[], events: CmmsEvent[], defect: DefectType, candidateIds: string[], maxDay: number) {
  for (let d = 3; d <= maxDay; d++) {
    const inv = investigate(all, events, defect, { upToDay: d });
    const hit = inv.findings.find((f) => [f.factor, ...f.thread].some((x) => candidateIds.includes(x.candidate.id)));
    if (hit) return { day: d, finding: hit };
  }
  return null;
}

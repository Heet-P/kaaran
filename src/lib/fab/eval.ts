// Planted-cause benchmark: simulate many fabs over real wafers with hidden faults, check what Kaaran finds.
import { CHAMBERS, POLISHERS, SCANNERS, dayToISO, generate, rng, type FabConfig, type PlantedCause } from "./generate";
import { joinSystems } from "./join";
import { earlyWarning, investigate } from "./engine";
import { PATTERNS, type Pattern, type PoolWafer } from "./types";

export interface EvalCase {
  seed: number;
  planted: string[];
  results: { pattern: Pattern; truth: string | null; found: string | null; verdict: string | null; correct: boolean; falseAlarm: boolean; delay: number | null }[];
}

export function randomConfig(seed: number): FabConfig {
  const r = rng(seed * 7919);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const pool: (() => PlantedCause)[] = [
    () => ({ kind: "etch_wear", chamber: pick(CHAMBERS), onset: 8 + Math.floor(r() * 24) }),
    () => ({ kind: "cmp_pad", tool: pick(POLISHERS), onset: 8 + Math.floor(r() * 24) }),
    () => ({ kind: "slurry_lot", day: 4 + Math.floor(r() * 32) }),
    () => ({ kind: "scanner_focus", scanner: pick(SCANNERS), onset: 8 + Math.floor(r() * 24) }),
  ];
  const n = r() < 0.15 ? 0 : r() < 0.55 ? 1 : 2;
  const causes: PlantedCause[] = [];
  const used = new Set<number>();
  while (causes.length < n) {
    const i = Math.floor(r() * pool.length);
    if (used.has(i)) continue;
    used.add(i);
    causes.push(pool[i]());
  }
  // Fault strength from a tenth of the demo's to the full demo strength.
  const severity = Math.round((0.1 + r() * 0.9) * 100) / 100;
  return { seed, days: 42, start: "2026-11-02", lotsPerDay: 6, causes, confoundShift: r() < 0.5, decoys: true, severity };
}

export interface CaseScore {
  case: EvalCase;
  causes: number;
  top1: number;
  recall: number;
  clean: number;
  falseAlarms: number;
  delays: number[];
  kinds: { kind: string; ok: boolean }[];
  severity: number;
}

/** Simulate one random fab with planted faults and score the engine on it. */
export function evalScenario(pool: PoolWafer[], seed: number, withDelay = true): CaseScore {
  const cfg = randomConfig(seed);
  const s = generate(pool, cfg);
  const j = joinSystems(s.exports, cfg.start);
  const date = (d: number) => dayToISO(cfg.start, d);
  const c: EvalCase = { seed, planted: s.truth.map((t) => t.candidate), results: [] };
  let causes = 0, top1 = 0, recall = 0, clean = 0, fa = 0;
  const delays: number[] = [];
  const kinds: CaseScore["kinds"] = [];
  for (const pattern of PATTERNS) {
    const inv = investigate(j.lots, s.exports.cmms, pattern, { dayToISO: date });
    const truths = s.truth.filter((t) => t.pattern === pattern);
    const top = inv.findings[0];
    if (!truths.length) {
      clean++;
      const falseAlarm = !!top && top.verdict === "Likely cause";
      if (falseAlarm) fa++;
      c.results.push({ pattern, truth: null, found: top?.factor.candidate.id ?? null, verdict: top?.verdict ?? null, correct: !falseAlarm, falseAlarm, delay: null });
      continue;
    }
    for (const t of truths) {
      causes++;
      const ids = [t.candidate, ...t.alt];
      const hit = (f?: (typeof inv.findings)[number]) => !!f && [f.factor, ...f.thread].some((x) => ids.includes(x.candidate.id));
      const firstOk = hit(top);
      const anyOk = inv.findings.some(hit);
      if (firstOk) top1++;
      if (anyOk) recall++;
      kinds.push({ kind: cfg.causes[s.truth.indexOf(t)].kind, ok: firstOk });
      let delay: number | null = null;
      if (withDelay && anyOk) {
        const ew = earlyWarning(j.lots, s.exports.cmms, pattern, ids, cfg.days - 1);
        if (ew) {
          delay = Math.max(0, ew.day - t.onset);
          delays.push(delay);
        }
      }
      c.results.push({ pattern, truth: t.candidate, found: top?.factor.candidate.id ?? null, verdict: top?.verdict ?? null, correct: firstOk, falseAlarm: false, delay });
    }
  }
  return { case: c, causes, top1, recall, clean, falseAlarms: fa, delays, kinds, severity: cfg.severity ?? 1 };
}

export function runEval(pool: PoolWafer[], n = 40, withDelay = true, offset = 1000) {
  const scores = Array.from({ length: n }, (_, i) => evalScenario(pool, offset + i + 1, withDelay));
  const sum = (k: "causes" | "top1" | "recall" | "clean" | "falseAlarms") => scores.reduce((a, s) => a + s[k], 0);
  const delays = scores.flatMap((s) => s.delays);
  const causes = sum("causes");
  const kinds = new Map<string, { n: number; ok: number }>();
  for (const s of scores) for (const k of s.kinds) {
    const e = kinds.get(k.kind) ?? { n: 0, ok: 0 };
    e.n++;
    e.ok += +k.ok;
    kinds.set(k.kind, e);
  }
  const bands = [0.25, 0.5, 0.75, 1.01].map((hi, i, a) => {
    const lo = i ? a[i - 1] : 0.1;
    const xs = scores.filter((s) => s.severity >= lo && s.severity < hi);
    const c = xs.reduce((t, s) => t + s.causes, 0);
    const d = xs.flatMap((s) => s.delays);
    return { band: `${Math.round(lo * 100)}-${Math.round(Math.min(hi, 1) * 100)}%`, causes: c, top1: xs.reduce((t, s) => t + s.top1, 0), delay: d.length ? d.reduce((p, q) => p + q, 0) / d.length : null };
  }).filter((b) => b.causes);
  return {
    bands,
    scenarios: n,
    causes,
    top1: causes ? sum("top1") / causes : 0,
    recall: causes ? sum("recall") / causes : 0,
    cleanChecks: sum("clean"),
    falseAlarms: sum("falseAlarms"),
    meanDelay: delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : null,
    kinds: Object.fromEntries(kinds),
    cases: scores.map((s) => s.case),
  };
}

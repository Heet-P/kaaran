// Planted-cause benchmark: generate many plants with known causes, check what the engine finds.
import { dayToISO, generate, rng, type PlantedCause, type ScenarioConfig } from "./generate";
import { joinSystems } from "./join";
import { earlyWarning, investigate } from "./engine";
import { DEFECT_TYPES, type DefectType } from "./types";

export interface EvalCase {
  seed: number;
  planted: string[];
  results: { defect: DefectType; truth: string | null; found: string | null; verdict: string | null; correct: boolean; falseAlarm: boolean; delay: number | null }[];
}
export interface EvalReport {
  scenarios: number;
  causes: number;
  top1: number; // share of planted causes ranked #1 for their defect
  recall: number; // share found anywhere in the findings
  cleanChecks: number; // defect types with nothing planted
  falseAlarms: number; // of those, how many got a "Likely cause"
  meanDelay: number | null; // days from onset to first flag
  cases: EvalCase[];
}

function randomConfig(seed: number): ScenarioConfig {
  const r = rng(seed * 7919);
  const pool: (() => PlantedCause)[] = [
    () => ({ kind: "furnace_drift", furnace: ["F1", "F2", "F3"][Math.floor(r() * 3)], onset: 8 + Math.floor(r() * 22), drop: 13 + Math.floor(r() * 5) }),
    () => ({ kind: "quench_hot", furnace: ["F1", "F2", "F3"][Math.floor(r() * 3)], onset: 8 + Math.floor(r() * 22) }),
    () => ({ kind: "sulfur_lot", supplier: ["Shakti Steel Works", "Narmada Special Steels", "Deccan Alloy Bars"][Math.floor(r() * 3)], day: 6 + Math.floor(r() * 26) }),
    () => ({ kind: "tool_drift", tool: ["T3", "T4", "T5", "T6", "T7", "T8"][Math.floor(r() * 6)], onset: 8 + Math.floor(r() * 22) }),
    () => ({ kind: "spindle_wear", machine: ["CNC-1", "CNC-2", "CNC-3", "CNC-4"][Math.floor(r() * 4)], onset: 8 + Math.floor(r() * 22) }),
  ];
  const n = r() < 0.15 ? 0 : r() < 0.6 ? 1 : 2;
  const causes: PlantedCause[] = [];
  const used = new Set<number>();
  while (causes.length < n) {
    const i = Math.floor(r() * pool.length);
    if (used.has(i)) continue;
    used.add(i);
    causes.push(pool[i]());
  }
  return { seed, days: 42, start: "2026-11-02", causes, confoundShiftWithF2: r() < 0.5, decoys: true };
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
}

/** Generate one random plant with planted causes and score the engine on it. */
export function evalScenario(seed: number, withDelay = true): CaseScore {
  const cfg = randomConfig(seed);
  const s = generate(cfg);
  const j = joinSystems(s.exports, cfg.start);
  const date = (d: number) => dayToISO(cfg.start, d);
  const c: EvalCase = { seed: cfg.seed, planted: s.truth.map((t) => t.candidate), results: [] };
  let causes = 0, top1 = 0, recall = 0, clean = 0, fa = 0;
  const delays: number[] = [];
  const kinds: CaseScore["kinds"] = [];
  for (const defect of DEFECT_TYPES) {
    const inv = investigate(j.batches, s.exports.cmms, defect, { dayToISO: date });
    const truths = s.truth.filter((t) => t.defect === defect);
    const top = inv.findings[0];
    if (!truths.length) {
      clean++;
      const falseAlarm = !!top && top.verdict === "Likely cause";
      if (falseAlarm) fa++;
      c.results.push({ defect, truth: null, found: top?.factor.candidate.id ?? null, verdict: top?.verdict ?? null, correct: !falseAlarm, falseAlarm, delay: null });
      continue;
    }
    for (const t of truths) {
      causes++;
      const ids = [t.candidate, ...t.alt];
      const hit = (f?: (typeof inv.findings)[number]) => !!f && [f.factor, ...f.thread].some((x) => ids.includes(x.candidate.id));
      // With two causes on one defect, either may legitimately rank first.
      const firstOk = hit(top) || (truths.length > 1 && hit(inv.findings[1]));
      const anyOk = inv.findings.some(hit);
      if (firstOk) top1++;
      if (anyOk) recall++;
      kinds.push({ kind: t.cause.kind, ok: firstOk });
      let delay: number | null = null;
      if (withDelay && anyOk) {
        const ew = earlyWarning(j.batches, s.exports.cmms, defect, ids, 41);
        if (ew) {
          delay = Math.max(0, ew.day - t.onsetDay);
          delays.push(delay);
        }
      }
      c.results.push({ defect, truth: t.candidate, found: top?.factor.candidate.id ?? null, verdict: top?.verdict ?? null, correct: firstOk, falseAlarm: false, delay });
    }
  }
  return { case: c, causes, top1, recall, clean, falseAlarms: fa, delays, kinds };
}

export function runEval(n = 40, withDelay = true, offset = 1000): EvalReport {
  const scores = Array.from({ length: n }, (_, i) => evalScenario(offset + i + 1, withDelay));
  const sum = (k: "causes" | "top1" | "recall" | "clean" | "falseAlarms") => scores.reduce((a, s) => a + s[k], 0);
  const delays = scores.flatMap((s) => s.delays);
  const causes = sum("causes");
  return {
    scenarios: n,
    causes,
    top1: causes ? sum("top1") / causes : 0,
    recall: causes ? sum("recall") / causes : 0,
    cleanChecks: sum("clean"),
    falseAlarms: sum("falseAlarms"),
    meanDelay: delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : null,
    cases: scores.map((s) => s.case),
  };
}

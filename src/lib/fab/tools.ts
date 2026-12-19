// Tools the investigator can call. Each returns plain data plus the records it relied on.
import { demo, lakh, lotByAnyId, pct, prettyDay } from "./demo";
import { candidateOf, COST_PER_WAFER, earlyWarning, investigate, RF_LIMIT, whatIf, type Investigation } from "./engine";
import { lotKey } from "./join";
import { PATTERNS, type Pattern, type SourceRef } from "./types";

const lots = demo.joined.lots;
const events = demo.scenario.exports.cmms;
const LAST = demo.days - 1;
const cache = new Map<Pattern, Investigation>();
export const inv = (p: Pattern) => cache.get(p) ?? cache.set(p, investigate(lots, events, p, { dayToISO: demo.date, dayLabel: prettyDay })).get(p)!;

export interface ToolResult {
  title: string; // one line shown in the trace
  data: unknown; // what the model sees
  focus: string[]; // candidate ids to highlight on the board
  refs: SourceRef[];
}

const asPattern = (x: unknown): Pattern => {
  const s = String(x ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return PATTERNS.find((p) => p.toLowerCase().replace(/[^a-z]/g, "") === s) ?? "Edge-Ring";
};

export const TOOL_SPECS = [
  { name: "overview", description: "How often each wafer-map defect pattern appears across the six weeks, and how many causes were found for each.", parameters: { type: "object", properties: {} } },
  {
    name: "rank_causes",
    description: "Ranked root causes for one wafer pattern, with verdict, confidence, lift, extra affected wafers, onset date, linked maintenance work orders, and factors that were explained away.",
    parameters: { type: "object", properties: { pattern: { type: "string", enum: PATTERNS } }, required: ["pattern"] },
  },
  {
    name: "trace_lot",
    description: "Trace one lot through every system: its route in MES (scanner, etch chamber, polisher, pad and slurry lots), the FDC equipment counters, and the wafer-sort result for each of its 25 wafers. Accepts any id format (LT-24417, lt24417, 24417.W07, 24417).",
    parameters: { type: "object", properties: { lot: { type: "string" } }, required: ["lot"] },
  },
  {
    name: "check_factor",
    description: "Statistics for one factor and whether it survives once the real causes are set aside. Factor ids look like etch=ETX-2/B, etch_tool=ETX-2, etch_worn=yes, cmp=CMP-2, pad=PAD-7682, slurry=SLR-3342, scanner=SCN-1, wet=WET-1, shift=C, operator=OP-12.",
    parameters: { type: "object", properties: { factor: { type: "string" }, pattern: { type: "string", enum: PATTERNS } }, required: ["factor", "pattern"] },
  },
  {
    name: "what_if",
    description: "Wafers and money saved if the top cause had never happened, and the day Kaaran would have raised it when watching live.",
    parameters: { type: "object", properties: { pattern: { type: "string", enum: PATTERNS } }, required: ["pattern"] },
  },
] as const;

export function runTool(name: string, args: Record<string, unknown>): ToolResult {
  switch (name) {
    case "overview": {
      const rows = PATTERNS.map((p) => ({ pattern: p, wafers: inv(p).defects, share: pct(inv(p).rate), causes: inv(p).findings.map((f) => `${f.factor.candidate.label} (${f.verdict})`) }));
      return { title: `Looked at all ${lots.length} lots (${lots.length * 25} wafers) across 8 wafer patterns`, data: { period: `${prettyDay(0)} to ${prettyDay(LAST)}`, lots: lots.length, rows }, focus: [], refs: [] };
    }
    case "rank_causes": {
      const p = asPattern(args.pattern);
      const i = inv(p);
      const findings = i.findings.map((f) => ({
        rank: f.rank,
        factor: f.factor.candidate.id,
        label: f.factor.candidate.label,
        verdict: f.verdict,
        confidence: Math.round(f.confidence * 100) + "%",
        rate: pct(f.factor.rate),
        rest_of_fab: pct(f.factor.restRate),
        lift: f.factor.lift.toFixed(1) + "x",
        extra_wafers: Math.round(f.factor.excess),
        same_thread: f.thread.map((t) => t.candidate.label),
        onset: f.onset ? { date: prettyDay(f.onset.day), before: pct(f.onset.before), after: pct(f.onset.after) } : null,
        events: f.events.map((e) => `${e.date}: ${e.text} [CMMS ${e.id}]`),
        dose_response: f.dose ? `${f.dose.variable}, rank correlation ${f.dose.rho.toFixed(2)}` : null,
        mechanism: f.mechanism,
        explained_away: f.explainedAway.map((x) => `${x.candidate.label} (looked ${x.lift.toFixed(1)}x)`),
        sample_lots: f.factor.keys.slice(0, 3).map((k) => lots.find((b) => b.key === k)!.lot),
      }));
      const refs = i.findings.flatMap((f) => f.evidence.flatMap((e) => e.refs)).slice(0, 8);
      return {
        title: i.findings.length ? `Ranked causes of ${p}: ${i.findings.map((f) => f.factor.candidate.label).join(", ")}` : `No cause stands out for ${p}`,
        data: { pattern: p, share_of_wafers: pct(i.rate), undetermined: i.undetermined, findings },
        focus: i.findings.flatMap((f) => [f.factor.candidate.id, ...f.thread.map((t) => t.candidate.id)]),
        refs,
      };
    }
    case "trace_lot": {
      const b = lotByAnyId(String(args.lot ?? ""));
      if (!b) return { title: `Lot ${args.lot} not found`, data: { error: `No such lot in MES. Lots run from ${lots[0].lot} to ${lots[lots.length - 1].lot}.` }, focus: [], refs: [] };
      const ex = demo.scenario.exports;
      const route = ex.mes.filter((m) => lotKey(m.lot) === b.key);
      const runs = ex.fdc.filter((r) => r.lots.some((l) => lotKey(l) === b.key));
      const wafers = ex.sort.filter((w) => lotKey(w.wafer_id) === b.key);
      const patterns = Object.entries(b.defects).filter(([, n]) => n > 0).map(([p, n]) => `${p} ×${n}`);
      const near = events.filter((e) => [b.etch, b.cmp, b.scanner, b.wet].includes(e.asset) || e.text.includes(b.pad) || e.text.includes(b.slurry)).filter((e) => Math.abs((Date.parse(e.date) - Date.parse(demo.start)) / 86400000 - b.day) <= 6);
      const focus = [`etch=${b.etch}`, `cmp=${b.cmp}`, `pad=${b.pad}`, `slurry=${b.slurry}`, `scanner=${b.scanner}`, `shift=${b.shift}`, ...(b.rf_hours != null && b.rf_hours > RF_LIMIT ? ["etch_worn=yes"] : [])];
      return {
        title: `Traced ${b.lot}: ${b.scanner} → ${b.etch} (${b.rf_hours} RF h) → ${b.cmp} with ${b.pad} → sort: ${patterns.join(", ") || "all clean"}`,
        data: { mes_route: route, fdc_runs: runs, sort_summary: { wafers: wafers.length, patterns, mean_yield: pct(b.yield) }, events_within_6_days: near, note: "Each system writes the lot id its own way; Kaaran normalised them to join." },
        focus,
        refs: b.refs.slice(0, 6),
      };
    }
    case "check_factor": {
      const p = asPattern(args.pattern);
      const id = String(args.factor ?? "");
      const i = inv(p);
      const s = i.initial.find((f) => f.candidate.id.toLowerCase() === id.toLowerCase());
      if (!s) return { title: `No data for ${id}`, data: { error: `Unknown factor. Try one of: ${i.initial.slice(0, 12).map((f) => f.candidate.id).join(", ")}` }, focus: [], refs: [] };
      const cause = i.findings.find((f) => f.factor.candidate.id === s.candidate.id || f.thread.some((t) => t.candidate.id === s.candidate.id));
      const by = i.findings.find((f) => f.explainedAway.some((x) => x.candidate.id === s.candidate.id));
      const status = cause ? `Part of cause #${cause.rank}: ${cause.factor.candidate.label}` : by ? `Explained away by ${by.factor.candidate.label}: once those lots are set aside it is no longer significant` : s.p < i.alpha && s.lift > 1.5 ? "Significant but not resolved" : "Within normal variation";
      return {
        title: `Checked ${s.candidate.label}: ${s.lift.toFixed(1)}× → ${cause ? "part of the cause" : by ? "explained away" : "not a cause"}`,
        data: { factor: s.candidate.label, rate: pct(s.rate), rest_of_fab: pct(s.restRate), lift: s.lift.toFixed(2) + "x", lots: s.batches, p_value: s.p.toExponential(1), threshold: i.alpha.toExponential(1), status, people: s.people ? "People and shifts are only named when no equipment or consumable explains the pattern." : undefined },
        focus: [s.candidate.id, ...(by ? [by.factor.candidate.id] : [])],
        refs: [],
      };
    }
    case "what_if": {
      const p = asPattern(args.pattern);
      const f = inv(p).findings[0];
      if (!f) return { title: "No cause to replay", data: { note: "Nothing significant was found for this pattern." }, focus: [], refs: [] };
      const w = whatIf(f);
      const ew = earlyWarning(lots, events, p, [f.factor.candidate.id, ...f.thread.map((t) => t.candidate.id)], LAST);
      const keys = new Set(f.factor.keys);
      let after = 0;
      if (ew) for (const b of lots) if (keys.has(b.key) && b.day > ew.day) after += b.defects[p] - b.units * f.factor.restRate;
      return {
        title: `What if: ${w.avoided} wafers saved; live monitoring would have flagged it on ${ew ? prettyDay(ew.day) : "never"}`,
        data: { cause: f.factor.candidate.label, wafers_saved: w.avoided, rupees_saved: lakh(w.rupees), cost_basis: `${lakh(COST_PER_WAFER)} per wafer lost (assumption)`, flagged_on: ew ? prettyDay(ew.day) : null, onset: f.onset ? prettyDay(f.onset.day) : null, saved_by_flagging_early: Math.max(0, Math.round(after)) },
        focus: [f.factor.candidate.id],
        refs: [],
      };
    }
  }
  return { title: `Unknown tool ${name}`, data: { error: "unknown tool" }, focus: [], refs: [] };
}

export { candidateOf };

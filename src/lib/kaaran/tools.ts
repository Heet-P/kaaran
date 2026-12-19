// Tools the investigator can call. Each returns plain data plus the records it relied on.
import { demo, pct, prettyDay } from "./demo";
import { candidateOf, earlyWarning, investigate, whatIf, type Investigation } from "./engine";
import { batchKey, lotKey, runKey } from "./join";
import { DEFECT_LABEL, DEFECT_TYPES, type DefectType, type SourceRef } from "./types";

const batches = demo.joined.batches;
const events = demo.scenario.exports.cmms;
const LAST = demo.days - 1;
const cache = new Map<DefectType, Investigation>();
const inv = (d: DefectType) => cache.get(d) ?? cache.set(d, investigate(batches, events, d, { dayToISO: demo.date, dayLabel: prettyDay })).get(d)!;

export interface ToolResult {
  title: string; // one line shown in the trace
  data: unknown; // what the model sees
  focus: string[]; // candidate ids to highlight on the board
  refs: SourceRef[];
}

const asDefect = (x: unknown): DefectType => (DEFECT_TYPES.includes(x as DefectType) ? (x as DefectType) : "low_hardness");

export const TOOL_SPECS = [
  { name: "overview", description: "Defect rates for every defect type over the six-week period, and how many causes were found for each.", parameters: { type: "object", properties: {} } },
  {
    name: "rank_causes",
    description: "Ranked root causes for one defect type, with verdict, confidence, lift, extra defects, onset date, linked maintenance events, and factors that were explained away.",
    parameters: { type: "object", properties: { defect: { type: "string", enum: DEFECT_TYPES } }, required: ["defect"] },
  },
  {
    name: "trace_batch",
    description: "Trace one batch through every system: its machining record, furnace run, steel lot and inspection result. Accepts any id format (B-0117, b117, 117).",
    parameters: { type: "object", properties: { batch: { type: "string" } }, required: ["batch"] },
  },
  {
    name: "check_factor",
    description: "Statistics for one factor and whether it survives once the real causes are set aside. Factor ids look like furnace=F2, shift=C, supplier=Deccan Alloy Bars, torque_tool=T7, machine=CNC-3, operator=OP-14.",
    parameters: { type: "object", properties: { factor: { type: "string" }, defect: { type: "string", enum: DEFECT_TYPES } }, required: ["factor", "defect"] },
  },
  {
    name: "what_if",
    description: "Defects and money avoided if the top cause had never happened, and the day Kaaran would have raised it when watching live.",
    parameters: { type: "object", properties: { defect: { type: "string", enum: DEFECT_TYPES } }, required: ["defect"] },
  },
] as const;

export function runTool(name: string, args: Record<string, unknown>): ToolResult {
  switch (name) {
    case "overview": {
      const rows = DEFECT_TYPES.map((d) => ({ defect: d, label: DEFECT_LABEL[d], rate: pct(inv(d).rate), defects: inv(d).defects, causes: inv(d).findings.map((f) => `${f.factor.candidate.label} (${f.verdict})`) }));
      return { title: `Looked at all ${batches.length} batches across 4 defect types`, data: { period: `${prettyDay(0)} to ${prettyDay(LAST)}`, batches: batches.length, rows }, focus: [], refs: [] };
    }
    case "rank_causes": {
      const d = asDefect(args.defect);
      const i = inv(d);
      const findings = i.findings.map((f) => ({
        rank: f.rank,
        factor: f.factor.candidate.id,
        label: f.factor.candidate.label,
        verdict: f.verdict,
        confidence: Math.round(f.confidence * 100) + "%",
        rate: pct(f.factor.rate),
        rest_of_plant: pct(f.factor.restRate),
        lift: f.factor.lift.toFixed(1) + "x",
        extra_defects: Math.round(f.factor.excess),
        same_thread: f.thread.map((t) => t.candidate.label),
        onset: f.onset ? { date: prettyDay(f.onset.day), before: pct(f.onset.before), after: pct(f.onset.after) } : null,
        events: f.events.map((e) => `${e.date}: ${e.text} [CMMS ${e.id}]`),
        dose_response: f.dose ? `${f.dose.variable}, rank correlation ${f.dose.rho.toFixed(2)}` : null,
        mechanism: f.mechanism,
        explained_away: f.explainedAway.map((x) => `${x.candidate.label} (looked ${x.lift.toFixed(1)}x)`),
        sample_batches: f.factor.keys.slice(0, 3).map((k) => batches.find((b) => b.key === k)!.batch),
      }));
      const refs = i.findings.flatMap((f) => f.evidence.flatMap((e) => e.refs)).slice(0, 8);
      return {
        title: i.findings.length ? `Ranked causes of ${DEFECT_LABEL[d].toLowerCase()}: ${i.findings.map((f) => f.factor.candidate.label).join(", ")}` : `No cause stands out for ${DEFECT_LABEL[d].toLowerCase()}`,
        data: { defect: d, rate: pct(i.rate), undetermined: i.undetermined, findings },
        focus: i.findings.flatMap((f) => [f.factor.candidate.id, ...f.thread.map((t) => t.candidate.id)]),
        refs,
      };
    }
    case "trace_batch": {
      const key = batchKey(String(args.batch ?? ""));
      const b = batches.find((x) => x.key === key);
      if (!b) return { title: `Batch ${args.batch} not found`, data: { error: "No such batch in MES. Ids run from B-0101 to B-0352." }, focus: [], refs: [] };
      const ex = demo.scenario.exports;
      const mes = ex.mes.find((m) => batchKey(m.batch) === key);
      const run = b.run ? ex.scada.find((r) => runKey(r.run) === runKey(b.run!)) : undefined;
      const lot = b.lot ? ex.erp.find((l) => lotKey(l.lot) === lotKey(b.lot!)) : undefined;
      const qc = ex.lims.find((q) => q.batch_no === key);
      const near = events.filter((e) => [b.furnace, b.machine, b.torque_tool, b.supplier].includes(e.asset) && Math.abs((Date.parse(e.date) - Date.parse(demo.start)) / 86400000 - b.day) <= 6);
      const focus = [b.furnace && `furnace=${b.furnace}`, b.carb_avg != null && b.carb_avg < 920 && "carb_low=yes", b.supplier && `supplier=${b.supplier}`, `shift=${b.shift}`].filter(Boolean) as string[];
      return {
        title: `Traced ${b.batch} → furnace run ${run?.run ?? "none (rework)"} → steel lot ${lot?.lot ?? "?"} → inspection ${qc?.sample_ref}`,
        data: { mes, furnace_run: run, steel_lot: lot, inspection: qc, events_within_6_days: near, note: "Each system uses its own id format; Kaaran normalised them to join." },
        focus,
        refs: b.refs,
      };
    }
    case "check_factor": {
      const d = asDefect(args.defect);
      const id = String(args.factor ?? "");
      const i = inv(d);
      const s = i.initial.find((f) => f.candidate.id.toLowerCase() === id.toLowerCase());
      if (!s) return { title: `No data for ${id}`, data: { error: `Unknown factor. Try one of: ${i.initial.slice(0, 12).map((f) => f.candidate.id).join(", ")}` }, focus: [], refs: [] };
      const cause = i.findings.find((f) => f.factor.candidate.id === s.candidate.id || f.thread.some((t) => t.candidate.id === s.candidate.id));
      const by = i.findings.find((f) => f.explainedAway.some((x) => x.candidate.id === s.candidate.id));
      const status = cause ? `Part of cause #${cause.rank}: ${cause.factor.candidate.label}` : by ? `Explained away by ${by.factor.candidate.label}: once those batches are set aside it is no longer significant` : s.p < i.alpha && s.lift > 1.5 ? "Significant but not resolved" : "Within normal variation";
      return {
        title: `Checked ${s.candidate.label}: ${s.lift.toFixed(1)}× → ${cause ? "part of the cause" : by ? "explained away" : "not a cause"}`,
        data: { factor: s.candidate.label, rate: pct(s.rate), rest_of_plant: pct(s.restRate), lift: s.lift.toFixed(2) + "x", batches: s.batches, p_value: s.p.toExponential(1), threshold: i.alpha.toExponential(1), status, people: s.people ? "People and shifts are only named when no equipment or material factor explains the pattern." : undefined },
        focus: [s.candidate.id, ...(by ? [by.factor.candidate.id] : [])],
        refs: [],
      };
    }
    case "what_if": {
      const d = asDefect(args.defect);
      const f = inv(d).findings[0];
      if (!f) return { title: "No cause to replay", data: { note: "Nothing significant was found for this defect." }, focus: [], refs: [] };
      const w = whatIf(f);
      const ew = earlyWarning(batches, events, d, [f.factor.candidate.id, ...f.thread.map((t) => t.candidate.id)], LAST);
      const keys = new Set(f.factor.keys);
      let after = 0;
      if (ew) for (const b of batches) if (keys.has(b.key) && b.day > ew.day) after += b.defects[d] - b.units * f.factor.restRate;
      return {
        title: `What if: ${w.avoided} gears avoided; live monitoring would have flagged it on ${ew ? prettyDay(ew.day) : "never"}`,
        data: { cause: f.factor.candidate.label, avoided_defects: w.avoided, avoided_rupees: w.rupees, cost_basis: "₹1,850 scrap and rework per gear (assumption)", flagged_on: ew ? prettyDay(ew.day) : null, onset: f.onset ? prettyDay(f.onset.day) : null, saved_by_flagging_early: Math.max(0, Math.round(after)) },
        focus: [f.factor.candidate.id],
        refs: [],
      };
    }
  }
  return { title: `Unknown tool ${name}`, data: { error: "unknown tool" }, focus: [], refs: [] };
}

export { candidateOf };

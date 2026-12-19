// The investigator: an LLM that can only learn about the fab by calling the engine's tools.
// Every step is streamed to the client as NDJSON so the investigation can be watched.
import { TOOL_SPECS, runTool, type ToolResult } from "@/lib/fab/tools";
import { PATTERNS, type Pattern, type SourceRef } from "@/lib/fab/types";
import { translate } from "@/lib/sarvam";

export const maxDuration = 60;

type Emit = (o: Record<string, unknown>) => void;
type DefectType = Pattern;

const SYSTEM = `You are Kaaran, a root-cause investigator for a wafer fab line (lithography scanners SCN-1..3, etch chambers ETX-1/A..ETX-2/C, CMP polishers CMP-1..3 with pad and slurry lots, wet benches, wafer sort).
Wafer-sort results are real WM-811K wafer maps classified by a neural network into patterns: Edge-Ring, Center, Scratch, Edge-Loc, Local, Donut, Random, Near-full.
You know nothing about the fab except what your tools return. Call tools before answering. Never state a number, date or id that a tool did not return.
Cite records in square brackets exactly as tools give them, for example [CMMS WO-4113] or [MES LT-24417].
A flag is a lead to verify on the fab floor, never proof. Never blame a person or shift unless a tool says no equipment or consumable explains the pattern.
Answer in at most 110 words of plain English for a yield engineer: the cause, the evidence, what looked guilty but is not, and the next check to do.`;

const pickDefect = (q: string, fallback: DefectType): DefectType => {
  const s = q.toLowerCase();
  if (/edge.?ring|ring|रिंग|કિનાર/.test(s)) return "Edge-Ring";
  if (/edge.?loc/.test(s)) return "Edge-Loc";
  if (/cent|middle|बीच|केंद्र|મધ્ય/.test(s)) return "Center";
  if (/scratch|खरोंच|ખંજવાળ|slurry/.test(s)) return "Scratch";
  if (/donut/.test(s)) return "Donut";
  if (/local|focus|scanner/.test(s)) return "Local";
  return fallback;
};

/** Deterministic planner: same tools, fixed plan, templated answer. Used when no model key is set or the model fails. */
async function plannerRun(q: string, defect: DefectType, emit: Emit) {
  const d = pickDefect(q, defect);
  const steps: [string, Record<string, unknown>][] = [];
  const lot = q.match(/\b(?:LT-?|lt)?(\d{5})(?:\.W\d+)?\b/)?.[1];
  if (lot) steps.push(["trace_lot", { lot }]);
  steps.push(["rank_causes", { pattern: d }]);
  if (/shift|night|operator|people|worker|रात|शिफ्ट/i.test(q)) steps.push(["check_factor", { factor: "shift=C", pattern: d }]);
  const tool = q.match(/\b(ETX-\d\/[ABC]|CMP-\d|SCN-\d|WET-\d)\b/i)?.[1];
  if (tool) steps.push(["check_factor", { factor: `${/^ETX/i.test(tool) ? "etch" : /^CMP/i.test(tool) ? "cmp" : /^SCN/i.test(tool) ? "scanner" : "wet"}=${tool.toUpperCase()}`, pattern: d }]);
  steps.push(["what_if", { pattern: d }]);
  const results: Record<string, ToolResult> = {};
  for (const [name, args] of steps) {
    emit({ type: "call", tool: name, args });
    await new Promise((r) => setTimeout(r, 450));
    const r = runTool(name, args);
    results[name + JSON.stringify(args)] = r;
    emit({ type: "step", tool: name, args, title: r.title, focus: r.focus, refs: r.refs });
  }
  const rank = runTool("rank_causes", { pattern: d }).data as { findings: { label: string; verdict: string; confidence: string; rate: string; rest_of_fab: string; lift: string; onset: { date: string; before: string; after: string } | null; events: string[]; explained_away: string[] }[] };
  const wi = runTool("what_if", { pattern: d }).data as { wafers_saved?: number; rupees_saved?: string; flagged_on?: string | null };
  const f = rank.findings[0];
  let text: string;
  if (!f) text = `Nothing stands out for ${d}. No tool or consumable beats normal variation after correcting for the number of comparisons, so Kaaran won't name a cause. Keep collecting sort data.`;
  else {
    text = `Most likely cause of ${d}: ${f.label} (${f.verdict.toLowerCase()}, ${f.confidence}). ${f.rate} of these wafers show it against ${f.rest_of_fab} elsewhere (${f.lift}).`;
    if (f.onset) text += ` The rate jumped from ${f.onset.before} to ${f.onset.after} on ${f.onset.date}.`;
    const ev = f.events.find((e) => !/^\d{4}-\d{2}-\d{2}: Preventive/.test(e)) ?? f.events[0];
    if (ev) text += ` It lines up with ${ev.replace(/^\d{4}-\d{2}-\d{2}: /, "")}.`;
    if (f.explained_away.length) text += ` ${f.explained_away.slice(0, 2).join(" and ")} looked suspicious but are explained away by this cause.`;
    if (wi.wafers_saved) text += ` Fixing it saves about ${wi.wafers_saved} wafers (${wi.rupees_saved}).`;
    if (rank.findings[1]) text += ` A second cause also shows: ${rank.findings[1].label}.`;
    text += " Next check: inspect it on the fab floor before acting.";
  }
  return text;
}

async function geminiRun(q: string, defect: DefectType, emit: Emit): Promise<string> {
  const key = process.env.GEMINI_API_KEY!;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const contents: { role: string; parts: unknown[] }[] = [{ role: "user", parts: [{ text: `The investigator currently has the "${defect}" case open. Question: ${q}` }] }];
  for (let turn = 0; turn < 7; turn++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents,
        tools: [{ functionDeclarations: TOOL_SPECS }],
        generationConfig: { temperature: 0.2 },
      }),
    });
    if (!res.ok) throw new Error(`model ${res.status}`);
    const json = await res.json();
    const content = json.candidates?.[0]?.content;
    if (!content?.parts) throw new Error("empty model reply");
    contents.push(content);
    const calls = content.parts.filter((p: { functionCall?: unknown }) => p.functionCall);
    if (!calls.length) {
      const text = content.parts.map((p: { text?: string }) => p.text ?? "").join("").trim();
      if (!text) throw new Error("no answer");
      return text;
    }
    const responses = [];
    for (const c of calls) {
      const { name, args } = c.functionCall as { name: string; args: Record<string, unknown> };
      emit({ type: "call", tool: name, args });
      const r = runTool(name, args ?? {});
      emit({ type: "step", tool: name, args, title: r.title, focus: r.focus, refs: r.refs });
      responses.push({ functionResponse: { name, response: { result: r.data } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  throw new Error("too many steps");
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { question?: string; defect?: string; lang?: string };
  const q = String(body.question ?? "").slice(0, 600).trim();
  const defect = PATTERNS.includes(body.defect as DefectType) ? (body.defect as DefectType) : "Edge-Ring";
  const lang = body.lang && body.lang !== "en-IN" ? body.lang : null;
  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const emit: Emit = (o) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        if (!q) throw new Error("empty question");
        let text: string;
        let engine = "model";
        if (process.env.GEMINI_API_KEY) {
          try {
            text = await geminiRun(q, defect, emit);
          } catch (e) {
            emit({ type: "note", text: `Model unavailable (${(e as Error).message}); the built-in planner took over.` });
            engine = "planner";
            text = await plannerRun(q, defect, emit);
          }
        } else {
          engine = "planner";
          text = await plannerRun(q, defect, emit);
        }
        const refs: SourceRef[] = [...text.matchAll(/\[(MES|FDC|SORT|CMMS) ([^\]]+)\]/g)].map((m) => ({ system: m[1] as SourceRef["system"], id: m[2] }));
        let translated: string | null = null;
        if (lang) translated = await translate(text.replace(/\s*\[[^\]]+\]/g, ""), lang).catch(() => null);
        emit({ type: "answer", text, translated, lang, engine, refs });
      } catch (e) {
        emit({ type: "error", text: (e as Error).message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}

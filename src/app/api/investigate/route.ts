// The investigator: an LLM that can only learn about the plant by calling the engine's tools.
// Every step is streamed to the client as NDJSON so the investigation can be watched.
import { TOOL_SPECS, runTool, type ToolResult } from "@/lib/kaaran/tools";
import { DEFECT_LABEL, DEFECT_TYPES, type DefectType, type SourceRef } from "@/lib/kaaran/types";
import { translate } from "@/lib/kaaran/sarvam";

export const maxDuration = 60;

type Emit = (o: Record<string, unknown>) => void;

const SYSTEM = `You are Kaaran, a root-cause investigator for a gear plant (forged 20MnCr5 steel, carburised and quenched in furnaces F1-F3, machined on lines L1/L2, inspected in a lab).
You know nothing about the plant except what your tools return. Call tools before answering. Never state a number, date or id that a tool did not return.
Cite records in square brackets exactly as tools give them, for example [CMMS EV-003] or [MES B-0117].
A flag is a lead to verify on the shop floor, never proof. Never blame a person or shift unless a tool says no equipment or material explains the pattern.
Answer in at most 110 words of plain English for a plant manager: the cause, the evidence, what looked guilty but is not, and the next check to do.`;

const pickDefect = (q: string, fallback: DefectType): DefectType => {
  const s = q.toLowerCase();
  if (/crack|दरार|તિરાડ/.test(s)) return "crack";
  if (/hard|कठोर|કઠ/.test(s)) return "low_hardness";
  if (/dimension|tolerance|size|माप/.test(s)) return "dimensional";
  if (/surface|scratch|mark|chatter/.test(s)) return "surface";
  return fallback;
};

/** Deterministic planner: same tools, fixed plan, templated answer. Used when no model key is set or the model fails. */
async function plannerRun(q: string, defect: DefectType, emit: Emit) {
  const d = pickDefect(q, defect);
  const steps: [string, Record<string, unknown>][] = [];
  const batch = q.match(/\b[Bb]-?0*(\d{3})\b/)?.[1];
  if (batch) steps.push(["trace_batch", { batch }]);
  steps.push(["rank_causes", { defect: d }]);
  if (/shift|night|operator|people|worker|रात|शिफ्ट/i.test(q)) steps.push(["check_factor", { factor: "shift=C", defect: d }]);
  if (/supplier|steel|material|deccan|lot/i.test(q)) steps.push(["check_factor", { factor: "supplier=Deccan Alloy Bars", defect: d }]);
  if (/t7|torque|calibrat/i.test(q)) steps.push(["check_factor", { factor: "torque_tool=T7", defect: d }]);
  steps.push(["what_if", { defect: d }]);
  const results: Record<string, ToolResult> = {};
  for (const [name, args] of steps) {
    emit({ type: "call", tool: name, args });
    await new Promise((r) => setTimeout(r, 450));
    const r = runTool(name, args);
    results[name + JSON.stringify(args)] = r;
    emit({ type: "step", tool: name, args, title: r.title, focus: r.focus, refs: r.refs });
  }
  const rank = runTool("rank_causes", { defect: d }).data as { findings: { label: string; verdict: string; confidence: string; rate: string; rest_of_plant: string; lift: string; onset: { date: string; before: string; after: string } | null; events: string[]; explained_away: string[] }[] };
  const wi = runTool("what_if", { defect: d }).data as { avoided_defects?: number; flagged_on?: string | null };
  const f = rank.findings[0];
  let text: string;
  if (!f) text = `Nothing stands out for ${DEFECT_LABEL[d].toLowerCase()}. No factor beats normal variation after correcting for the number of comparisons, so Kaaran won't name a cause. Keep collecting data.`;
  else {
    text = `Most likely cause: ${f.label} (${f.verdict.toLowerCase()}, ${f.confidence}). These batches fail at ${f.rate} against ${f.rest_of_plant} elsewhere (${f.lift}).`;
    if (f.onset) text += ` The rate jumped from ${f.onset.before} to ${f.onset.after} on ${f.onset.date}.`;
    if (f.events[0]) text += ` It lines up with ${f.events[0].replace(/^\d{4}-\d{2}-\d{2}: /, "")}.`;
    if (f.explained_away.length) text += ` ${f.explained_away.slice(0, 2).join(" and ")} looked suspicious but are explained away by this cause.`;
    if (wi.avoided_defects) text += ` Fixing it avoids about ${wi.avoided_defects} defective gears.`;
    if (rank.findings[1]) text += ` A second cause also shows: ${rank.findings[1].label}.`;
    text += " Next check: verify it on the shop floor before acting.";
  }
  return text;
}

async function geminiRun(q: string, defect: DefectType, emit: Emit): Promise<string> {
  const key = process.env.GEMINI_API_KEY!;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const contents: { role: string; parts: unknown[] }[] = [{ role: "user", parts: [{ text: `The investigator currently has the "${DEFECT_LABEL[defect]}" case open. Question: ${q}` }] }];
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
  const defect = DEFECT_TYPES.includes(body.defect as DefectType) ? (body.defect as DefectType) : "low_hardness";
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
        const refs: SourceRef[] = [...text.matchAll(/\[(ERP|SCADA|MES|LIMS|CMMS) ([^\]]+)\]/g)].map((m) => ({ system: m[1] as SourceRef["system"], id: m[2] }));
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

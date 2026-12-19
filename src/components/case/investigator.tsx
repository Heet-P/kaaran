"use client";

import { useRef, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUp, Loader2, Mic, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { RoughBox, Mark } from "@/components/sketch/rough";
import { SourceChip } from "./records";
import { demo } from "@/lib/fab/demo";
import { RF_LIMIT } from "@/lib/fab/engine";
import type { Pattern as DefectType, SourceRef } from "@/lib/fab/types";
import { cn } from "@/lib/utils";

const LANGS = [
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "हिन्दी" },
  { code: "gu-IN", label: "ગુજરાતી" },
  { code: "ta-IN", label: "தமிழ்" },
  { code: "mr-IN", label: "मराठी" },
];

const sampleLot = demo.joined.lots.filter((b) => (b.rf_hours ?? 0) > RF_LIMIT).sort((a, b) => b.defects["Edge-Ring"] - a.defects["Edge-Ring"])[0]?.lot ?? demo.joined.lots[0].lot;

type Step = { tool: string; args: Record<string, unknown>; title?: string; refs?: SourceRef[]; done: boolean };
type Answer = { text: string; translated: string | null; lang: string | null; engine: string; refs: SourceRef[] };

function withCitations(text: string): ReactNode[] {
  const parts = text.split(/(\[(?:ERP|SCADA|MES|LIMS|CMMS) [^\]]+\])/g);
  return parts.map((p, i) => {
    const m = p.match(/^\[(ERP|SCADA|MES|LIMS|CMMS) ([^\]]+)\]$/);
    return m ? <SourceChip key={i} refs={[{ system: m[1] as SourceRef["system"], id: m[2] }]} /> : <span key={i}>{p}</span>;
  });
}

export function Investigator({ defect, onFocus }: { defect: DefectType; onFocus: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  const [lang, setLang] = useState("en-IN");
  const [asked, setAsked] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const suggestions = [
    `Why are wafers coming out ${defect}?`,
    "Is the night shift to blame?",
    `Trace lot ${sampleLot} through every tool`,
    "What would catching it earlier have saved?",
  ];

  async function ask(question: string, language = lang) {
    if (!question.trim() || busy) return;
    setBusy(true);
    setAsked(question);
    setSteps([]);
    setNotes([]);
    setAnswer(null);
    try {
      const res = await fetch("/api/investigate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, defect, lang: language }) });
      if (!res.body) throw new Error("no stream");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "call") setSteps((s) => [...s, { tool: ev.tool, args: ev.args, done: false }]);
          if (ev.type === "step") {
            setSteps((s) => {
              const copy = [...s];
              const i = copy.findLastIndex((x) => x.tool === ev.tool && !x.done);
              const st = { tool: ev.tool, args: ev.args, title: ev.title, refs: ev.refs, done: true };
              if (i >= 0) copy[i] = st;
              else copy.push(st);
              return copy;
            });
            if (ev.focus?.length) onFocus(ev.focus);
          }
          if (ev.type === "note") setNotes((n) => [...n, ev.text]);
          if (ev.type === "answer") setAnswer(ev);
          if (ev.type === "error") toast.error("The investigator couldn't finish. Try rephrasing the question.");
        }
      }
    } catch {
      toast.error("Couldn't reach the investigator. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setHearing(true);
        try {
          const form = new FormData();
          form.append("file", new Blob(chunks, { type: r.mimeType || "audio/webm" }), "q.webm");
          const res = await fetch("/api/voice", { method: "POST", body: form });
          const data = await res.json();
          if (!res.ok || !data.text) throw new Error(data.error ?? "empty");
          const spoken = LANGS.find((l) => l.code === data.language)?.code ?? lang;
          setLang(spoken);
          setQ(data.text);
          ask(data.text, spoken);
        } catch {
          toast.error("Couldn't make out that question. Try again, a little closer to the mic, or type it.");
        } finally {
          setHearing(false);
        }
      };
      rec.current = r;
      r.start();
      setRecording(true);
      setTimeout(() => r.state === "recording" && r.stop(), 15000);
    } catch {
      toast.error("Microphone access was blocked. Allow it in the browser, or type the question.");
    }
  }

  async function listen() {
    if (!answer) return;
    if (speaking) {
      audio.current?.pause();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const text = (answer.translated ?? answer.text).replace(/\s*\[[^\]]+\]/g, "");
      const res = await fetch("/api/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang: answer.translated ? answer.lang : "en-IN" }) });
      const data = await res.json();
      if (!res.ok || !data.audio) throw new Error();
      const a = new Audio(`data:audio/wav;base64,${data.audio}`);
      audio.current = a;
      a.onended = () => setSpeaking(false);
      await a.play();
    } catch {
      setSpeaking(false);
      toast.error("Couldn't play the answer aloud right now.");
    }
  }

  return (
    <div className="grid gap-4">
      <RoughBox seed="ask-box" fill="sheet" className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Answer language">
          <span className="mr-1 font-note text-[15px] text-soft">answer in</span>
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={lang === l.code}
              onClick={() => setLang(l.code)}
              className={cn("min-h-9 rounded px-2.5 text-[14px]", lang === l.code ? "bg-ink text-paper" : "text-soft hover:text-ink")}
            >
              {l.label}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(q);
          }}
        >
          <label htmlFor="ask" className="sr-only">
            Ask Kaaran
          </label>
          <textarea
            id="ask"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(q);
              }
            }}
            rows={2}
            placeholder="Ask anything about the defects, or tap the mic and ask in Hindi, Gujarati, Tamil…"
            className="min-h-[52px] flex-1 resize-none rounded border border-dashed border-rule bg-paper px-3 py-2 text-[16px] outline-none placeholder:text-soft focus:border-mag"
          />
          <RoughBox
            as="button"
            type="button"
            shape="ellipse"
            seed="mic"
            fill={recording ? "mag" : "sheet"}
            stroke={recording ? "mag" : "ink"}
            className={cn("press grid size-12 shrink-0 place-items-center", recording && "text-paper")}
            aria-label={recording ? "Stop recording" : "Ask by voice"}
            onClick={() => (recording ? rec.current?.stop() : startRecording())}
            disabled={hearing || busy}
          >
            {hearing ? <Loader2 className="size-5 animate-spin" /> : recording ? <Square className="size-4" /> : <Mic className="size-5" />}
          </RoughBox>
          <RoughBox as="button" type="submit" seed="send" fill="ink" shadow="mag" className="press grid size-12 shrink-0 place-items-center text-paper" aria-label="Ask" disabled={busy || !q.trim()}>
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
          </RoughBox>
        </form>
        {recording && <p className="mt-2 font-note text-[15px] text-magt">listening… tap the square when you&apos;re done</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s} type="button" disabled={busy} onClick={() => { setQ(s); ask(s); }} className="rounded border border-dashed border-rule px-2.5 py-1.5 text-left text-[13.5px] text-soft hover:border-mag hover:text-ink disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
      </RoughBox>

      {asked && (
        <div className="grid gap-3">
          <p className="font-note text-[16px] text-magt">investigating: “{asked}”</p>
          <ol className="grid gap-2">
            <AnimatePresence initial={false}>
              {steps.map((s, i) => (
                <motion.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }} className="flex gap-3">
                  <RoughBox shape="ellipse" seed={`step-${i}`} stroke={s.done ? "ink" : "mag"} className="grid size-7 shrink-0 place-items-center font-hand text-[13px] font-bold">
                    {i + 1}
                  </RoughBox>
                  <div className="min-w-0 pt-0.5">
                    <div className="font-mono text-[12px] text-soft">
                      {s.tool}({Object.values(s.args ?? {}).map(String).join(", ")}){!s.done && <span className="text-magt"> · working…</span>}
                    </div>
                    {s.title && <div className="text-[14.5px]">{s.title} {s.refs?.length ? <SourceChip refs={s.refs} title="Records this step used" label={`${s.refs.length} records`} /> : null}</div>}
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
          {notes.map((n) => (
            <p key={n} className="text-[13px] text-soft">{n}</p>
          ))}
          <AnimatePresence>
            {answer && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}>
                <RoughBox seed="answer" fill="sheet" shadow="mag" className="p-4 sm:p-5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-[19px]">
                      <Mark type="underline" strokeWidth={2}>Kaaran&apos;s answer</Mark>
                    </h3>
                    <RoughBox as="button" type="button" seed="listen" className="press inline-flex min-h-10 items-center gap-1.5 px-3 font-hand text-[14px]" onClick={listen}>
                      {speaking ? <Square className="size-3.5" /> : <Volume2 className="size-4" />}
                      {speaking ? "Stop" : "Listen"}
                    </RoughBox>
                  </div>
                  {answer.translated && <p className="mb-3 text-[16px] leading-relaxed" lang={answer.lang ?? undefined}>{answer.translated}</p>}
                  <div className={cn("text-[15px] leading-relaxed", answer.translated && "border-t border-dashed border-rule pt-3 text-[14px] text-soft")}>{withCitations(answer.text)}</div>
                  <p className="mt-3 font-mono text-[11.5px] text-soft">
                    {answer.engine === "model" ? "Gemini, limited to Kaaran's tools" : "Kaaran's built-in planner (no language model)"} · every number comes from a tool call above
                  </p>
                </RoughBox>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

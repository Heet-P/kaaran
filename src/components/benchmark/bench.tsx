"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, FlaskConical, X } from "lucide-react";
import { motion } from "motion/react";
import { RoughBox, RoughBar, Mark } from "@/components/sketch/rough";
import { evalScenario, type CaseScore } from "@/lib/fab/eval";
import { pool } from "@/lib/fab/demo";
import { ModelReport } from "./models";
import { cn } from "@/lib/utils";

const N = 40;
const KIND: Record<string, string> = {
  etch_wear: "Etch kit past its PM → Edge-Ring",
  cmp_pad: "Bad CMP pad lot → Center",
  slurry_lot: "Slurry lot with particles → Scratch",
  scanner_focus: "Scanner focus drift → Local",
};

export function Bench() {
  const [scores, setScores] = useState<CaseScore[]>([]);
  const [running, setRunning] = useState(false);
  const [offset, setOffset] = useState(1000);
  const stop = useRef(false);

  const run = useCallback((start: number) => {
    stop.current = false;
    setScores([]);
    setOffset(start);
    setRunning(true);
    let i = 0;
    const tick = () => {
      if (stop.current) return;
      const s = evalScenario(pool, start + i + 1);
      setScores((xs) => [...xs, s]);
      i++;
      if (i < N) setTimeout(tick, 16);
      else setRunning(false);
    };
    setTimeout(tick, 60);
  }, []);

  useEffect(() => {
    run(1000);
    return () => {
      stop.current = true;
    };
  }, [run]);

  const causes = scores.reduce((a, s) => a + s.causes, 0);
  const top1 = scores.reduce((a, s) => a + s.top1, 0);
  const clean = scores.reduce((a, s) => a + s.clean, 0);
  const fa = scores.reduce((a, s) => a + s.falseAlarms, 0);
  const delays = scores.flatMap((s) => s.delays);
  const delay = delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : null;
  const bands = [
    [0.1, 0.25],
    [0.25, 0.5],
    [0.5, 0.75],
    [0.75, 1.01],
  ].map(([lo, hi]) => {
    const xs = scores.filter((s) => s.severity >= lo && s.severity < hi);
    const n = xs.reduce((a, s) => a + s.causes, 0);
    const d = xs.flatMap((s) => s.delays);
    return { label: `${Math.round(lo * 100)}–${Math.round(Math.min(hi, 1) * 100)}% strength`, n, ok: xs.reduce((a, s) => a + s.top1, 0), delay: d.length ? d.reduce((a, b) => a + b, 0) / d.length : null };
  });
  const kinds = Object.keys(KIND).map((k) => {
    const xs = scores.flatMap((s) => s.kinds).filter((x) => x.kind === k);
    return { k, n: xs.length, ok: xs.filter((x) => x.ok).length };
  });

  return (
    <div className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] pb-20">
      <section className="grid gap-6 pt-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-end">
        <div>
          <p className="font-note text-[16px] text-magt">benchmark · runs in your browser, right now</p>
          <h1 className="mt-1 text-[clamp(30px,4vw,48px)]">
            We hid the causes. <Mark type="highlight" color="wash" strokeWidth={1} delay={300}>Can Kaaran find them?</Mark>
          </h1>
          <p className="mt-3 max-w-[62ch] text-[16.5px] text-soft">
            <span className="font-semibold text-ink">In short:</span> we build test factories, secretly break a machine in each, and check whether Kaaran names it. Press the test button and score it yourself.{" "}
            Each test fab is six weeks of production: 252 lots, 6,300 real WM-811K wafer maps, joined across MES, FDC, wafer sort and the maintenance log. We plant zero, one or two tool faults on random days, sometimes put the night shift on the faulty tool to make people look guilty, and scatter harmless work orders as decoys. Kaaran only sees the classifier&apos;s calls on the wafers, never the answer key.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <RoughBox
            as="button"
            type="button"
            seed="run-bench"
            fill="ink"
            shadow="mag"
            disabled={running}
            className="press inline-flex min-h-12 items-center gap-2 px-5 font-hand text-[16px] text-paper disabled:opacity-60"
            onClick={() => run(Math.floor(Math.random() * 90000) + 2000)}
          >
            <FlaskConical className="size-4" /> {running ? `Testing fab ${scores.length + 1} of ${N}…` : `Test ${N} brand-new fabs`}
          </RoughBox>
          <span className="font-mono text-xs text-soft">seeds {offset + 1}–{offset + N}</span>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { k: "Right cause ranked first", v: causes ? `${Math.round((top1 / causes) * 100)}%` : "–", s: `${top1} of ${causes} planted faults`, hl: true },
          { k: "False alarms", v: `${fa}`, s: `"Likely cause" called in ${clean} checks with nothing planted` },
          { k: "Days from onset to flag", v: delay != null ? delay.toFixed(1) : "–", s: "average, replaying each day live" },
          { k: "Fabs tested", v: `${scores.length}`, s: `of ${N} in this run` },
        ].map((x) => (
          <RoughBox key={x.k} seed={`b-${x.k}`} fill="sheet" className="px-4 py-3">
            <div className="text-[13px] text-soft">{x.k}</div>
            <div className={cn("font-hand text-[34px] font-bold leading-tight tabular-nums", x.hl && "text-magt")}>{x.v}</div>
            <div className="text-[12.5px] text-soft">{x.s}</div>
          </RoughBox>
        ))}
      </section>

      <section className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <RoughBox seed="plants" fill="sheet" className="p-5">
          <h2 className="text-[22px]">Every fab in this run</h2>
          <p className="text-[14px] text-soft">One square per fab. A tick means every planted fault was ranked first with no false alarm; misses are marked in magenta.</p>
          <div className="mt-4 grid grid-cols-8 gap-2 sm:grid-cols-10">
            {Array.from({ length: N }, (_, i) => {
              const s = scores[i];
              const ok = s && s.top1 === s.causes && s.falseAlarms === 0;
              return (
                <motion.div key={`${offset}-${i}`} initial={false} animate={{ scale: s ? 1 : 0.92, opacity: s ? 1 : 0.4 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}>
                  <RoughBox seed={`p${i}`} fill={s ? (ok ? "sheet" : "wash") : "paper"} stroke={s ? (ok ? "ink" : "mag") : "rule"} className="grid aspect-square place-items-center" title={s ? `Seed ${s.case.seed}: planted ${s.case.planted.join(", ") || "nothing"}` : "waiting"}>
                    {s ? ok ? <Check className="size-4" /> : <X className="size-4 text-magt" /> : null}
                  </RoughBox>
                </motion.div>
              );
            })}
          </div>
        </RoughBox>
        <RoughBox seed="kinds" fill="sheet" className="p-5">
          <h2 className="text-[22px]">By how strong the fault is</h2>
          <p className="mb-3 text-[14px] text-soft">Each fab&apos;s faults are planted at 10% to 100% of the demo fab&apos;s strength. Share ranked first, and days from onset to the flag.</p>
          {bands.map((x) => (
            <RoughBar key={x.label} seed={`band-${x.label}`} value={x.n ? x.ok / x.n : 0} max={1} highlight={false} label={x.label} detail={x.n ? `${x.ok}/${x.n}${x.delay != null ? ` · ${x.delay.toFixed(1)} d` : ""}` : "–"} />
          ))}
          <p className="mt-3 text-[13px] text-soft">Below a quarter strength the extra defects are hard to tell from background, and most misses there are Kaaran saying &ldquo;undetermined&rdquo; rather than naming the wrong tool. Stronger faults are found, and found sooner.</p>
          <h3 className="mt-5 text-[18px]">By kind of fault</h3>
          {kinds.map((x) => (
            <RoughBar key={x.k} seed={`k-${x.k}`} value={x.n ? x.ok / x.n : 0} max={1} highlight={false} label={KIND[x.k]} detail={x.n ? `${x.ok}/${x.n}` : "–"} />
          ))}
          <p className="mt-4 text-[13px] text-soft">
            Honest limits: the wafer maps are real, but the tool routing and faults come from our own simulator. Real fabs are messier; the next step is a pilot on one line&apos;s historical MES and sort records.
          </p>
        </RoughBox>
      </section>

      <ModelReport />
    </div>
  );
}

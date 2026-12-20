"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { EvidenceBoard } from "./board";
import { Findings } from "./findings";
import { RecordsProvider } from "./records";
import { LotStrip } from "./lots";
import { Investigator } from "./investigator";
import { RoughBox, Mark } from "@/components/sketch/rough";
import { TrendChart } from "@/components/sketch/trend";
import { Slider } from "@/components/ui/slider";
import { WaferMap } from "@/components/wafer/wafer-map";
import { investigate, earlyWarning, whatIf, COST_PER_WAFER } from "@/lib/fab/engine";
import { PATTERNS, type Pattern } from "@/lib/fab/types";
import { dailyRate, demo, lakh, pct, pool, prettyDay } from "@/lib/fab/demo";
import { cn } from "@/lib/utils";

const batches = demo.joined.lots;
type DefectType = Pattern;
const DEFECT_TYPES = PATTERNS;
/** A clear example wafer of each pattern, for the tabs. */
const EXAMPLE = Object.fromEntries(PATTERNS.map((p) => [p, pool.filter((w) => w.cls === p).sort((a, b) => b.conf - a.conf)[0]?.index])) as Record<Pattern, number | undefined>;
const events = demo.scenario.exports.cmms;
const LAST = demo.days - 1;

export function Workspace() {
  const [defect, setDefect] = useState<DefectType>("Edge-Ring");
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<string[]>([]);
  const [day, setDay] = useState<number>(LAST);
  const [playing, setPlaying] = useState(false);
  const [tab, setTab] = useState<"findings" | "ask">("findings");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const full = useMemo(() => investigate(batches, events, defect, { dayToISO: demo.date, dayLabel: prettyDay }), [defect]);
  const inv = useMemo(() => (day >= LAST ? full : investigate(batches, events, defect, { upToDay: day, dayToISO: demo.date, dayLabel: prettyDay })), [defect, day, full]);
  const counts = useMemo(() => Object.fromEntries(DEFECT_TYPES.map((d) => [d, investigate(batches, events, d, { dayToISO: demo.date, dayLabel: prettyDay })])) as Record<DefectType, ReturnType<typeof investigate>>, []);

  const top = full.findings[0];
  const ew = useMemo(() => (top ? earlyWarning(batches, events, defect, [top.factor.candidate.id, ...top.thread.map((t) => t.candidate.id)], LAST) : null), [top, defect]);
  const saved = useMemo(() => {
    if (!top || !ew) return null;
    const keys = new Set(top.factor.keys);
    let excess = 0;
    for (const b of batches) if (keys.has(b.key) && b.day > ew.day) excess += b.defects[defect] - b.units * top.factor.restRate;
    return Math.max(0, Math.round(excess));
  }, [top, ew, defect]);

  const plant = useMemo(() => dailyRate(batches, defect, demo.days), [defect]);
  const group = useMemo(() => {
    if (!top) return undefined;
    const keys = new Set(top.factor.keys);
    const equip = top.thread.find((t) => ["etch", "cmp", "scanner", "etch_tool"].includes(t.candidate.attr));
    const k2 = new Set(equip?.keys ?? []);
    return dailyRate(batches.filter((b) => keys.has(b.key) || k2.has(b.key)), defect, demo.days);
  }, [top, defect]);

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => {
      setDay((d) => {
        if (d >= LAST) {
          setPlaying(false);
          return LAST;
        }
        return d + 1;
      });
    }, 380);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing]);

  const extra = inv.findings.reduce((s, f) => s + whatIf(f).avoided, 0);
  const replaying = day < LAST;

  return (
    <RecordsProvider>
      <div className="mx-auto w-full max-w-[1480px] px-[max(3vw,16px)] pb-16">
        {/* case header */}
        <section className="flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="min-w-0">
            <p className="font-note text-[16px] text-magt">case file · fab line 2 · {batches.length} lots, {(batches.length * 25).toLocaleString("en-IN")} real wafer maps · {prettyDay(0)} to {prettyDay(LAST)} · 4 systems joined</p>
            <h1 className="mt-1 text-[clamp(28px,3.6vw,44px)]">
              Why are wafers coming out{" "}
              <Mark key={defect} type="underline" strokeWidth={3} delay={200}>
                {defect}
              </Mark>
              ?
            </h1>
            <p className="mt-2 max-w-[70ch] text-[15.5px] text-soft">
              <span className="font-semibold text-ink">What you&apos;re looking at:</span> six weeks of a chip factory, with real wafer test images. Pick a defect pattern on the right. Kaaran follows the magenta threads to the machine that caused it and crosses out the suspects that only looked guilty. Click a lot or any cited record to see the raw rows behind it.
            </p>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Wafer pattern">
            {DEFECT_TYPES.map((d) => {
              const on = d === defect;
              const c = counts[d];
              return (
                <RoughBox
                  key={d}
                  as="button"
                  type="button"
                  role="tab"
                  aria-selected={on}
                  seed={`tab-${d}`}
                  fill={on ? "ink" : "sheet"}
                  stroke="ink"
                  className={cn("press flex min-h-11 items-center gap-2.5 py-1.5 pl-2 pr-3.5 text-left", on && "text-paper", !c.findings.length && !on && "opacity-75")}
                  onClick={() => {
                    setDefect(d);
                    setSelected(null);
                    setFocus([]);
                  }}
                >
                  {EXAMPLE[d] != null && <WaferMap index={EXAMPLE[d]} className="w-8 shrink-0" label={`example ${d} wafer`} />}
                  <span>
                    <span className="block font-hand text-[15px] font-semibold leading-tight">{d}</span>
                    <span className={cn("block font-mono text-[11.5px] tabular-nums", on ? "text-paper/75" : "text-soft")}>
                      {pct(c.rate)} · {(() => {
                        const n = c.findings.filter((f) => f.verdict !== "Weak lead").length;
                        return n ? `${n} cause${n > 1 ? "s" : ""}` : c.findings.length ? "weak lead only" : "no clear cause";
                      })()}
                    </span>
                  </span>
                </RoughBox>
              );
            })}
          </div>
        </section>

        {/* key figures */}
        <section className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { k: `Wafers showing ${defect}`, v: pct(inv.rate), s: `${inv.defects.toLocaleString("en-IN")} of ${inv.units.toLocaleString("en-IN")} wafers` },
            { k: "Explained by causes found", v: extra.toLocaleString("en-IN"), s: "extra patterned wafers" },
            { k: "Cost of those wafers", v: lakh(extra * COST_PER_WAFER), s: `at ${lakh(COST_PER_WAFER)} per wafer lost (assumption)` },
            { k: "Verdict", v: inv.findings[0]?.verdict ?? "Undetermined", s: inv.findings[0] ? `${Math.round(inv.findings[0].confidence * 100)}% confidence` : "no factor stands out", hl: true },
          ].map((x) => (
            <RoughBox key={x.k} seed={`kpi-${x.k}`} fill="sheet" className="px-4 py-3">
              <div className="text-[13px] text-soft">{x.k}</div>
              <div className={cn("font-hand text-[26px] font-bold leading-tight tabular-nums", x.hl && inv.findings[0]?.verdict === "Likely cause" && "text-magt")}>{x.v}</div>
              <div className="text-[12.5px] text-soft">{x.s}</div>
            </RoughBox>
          ))}
        </section>

        <section className="mt-6">
          <RoughBox seed="board-frame" fill="sheet" className="h-[min(620px,72vh)] min-h-[460px] overflow-hidden">
            <div className="pointer-events-none absolute left-4 top-3 z-10 font-note text-[16px] text-soft">evidence board · magenta threads lead to the cause · click a note to inspect it</div>
            <EvidenceBoard inv={inv} focus={focus} selected={selected} onSelect={(id) => setSelected(id)} />
          </RoughBox>
        </section>

        {top && <LotStrip finding={top} pattern={defect} />}

        <section className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* left: replay */}
          <div className="grid min-w-0 content-start gap-6">
            <RoughBox seed="replay" fill="sheet" className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[22px]">Replay: when would Kaaran have caught it?</h2>
                  <p className="text-[14px] text-soft">Kaaran re-runs the investigation using only the data available on each day.</p>
                </div>
                <div className="flex items-center gap-2">
                  <RoughBox
                    as="button"
                    type="button"
                    seed="play"
                    fill="ink"
                    shadow="mag"
                    className="press inline-flex min-h-11 items-center gap-2 px-4 font-hand text-[15px] text-paper"
                    onClick={() => {
                      if (day >= LAST) setDay(3);
                      setPlaying((p) => !p);
                    }}
                  >
                    {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                    {playing ? "Pause" : day >= LAST ? "Replay the six weeks" : "Continue"}
                  </RoughBox>
                  {replaying && (
                    <RoughBox as="button" type="button" seed="reset" className="press grid size-11 place-items-center" aria-label="Back to today" onClick={() => { setPlaying(false); setDay(LAST); }}>
                      <RotateCcw className="size-4" />
                    </RoughBox>
                  )}
                </div>
              </div>
              <div className="mt-3">
                <TrendChart plant={plant} group={group} onsetDay={top?.onset?.day ?? null} alertDay={ew?.day ?? null} cursorDay={replaying ? day : null} label={prettyDay} />
              </div>
              <div className="mt-2 px-1">
                <Slider min={3} max={LAST} value={[day]} onValueChange={(v) => { setPlaying(false); setDay(Array.isArray(v) ? v[0] : (v as number)); }} aria-label="Replay day" />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <div className="font-hand text-[18px] font-bold">{replaying ? `As of ${prettyDay(day)}` : `Today, ${prettyDay(LAST)}`}</div>
                <p className="text-[14.5px]">
                  {replaying
                    ? inv.findings[0]
                      ? <>Kaaran already points at <b>{inv.findings[0].factor.candidate.label}</b> ({inv.findings[0].verdict.toLowerCase()}, {Math.round(inv.findings[0].confidence * 100)}%).</>
                      : <>Nothing stands out yet. Kaaran stays quiet rather than guess.</>
                    : ew && top && saved != null
                      ? <>Watching live, Kaaran would have flagged <b>{top.factor.candidate.label.toLowerCase()}</b> on <b className="text-magt">{prettyDay(ew.day)}</b>{top.onset ? `, ${ew.day - top.onset.day} day${ew.day - top.onset.day === 1 ? "" : "s"} after it began` : ""}. That would have saved about <b>{saved.toLocaleString("en-IN")}</b> wafers ({lakh(saved * COST_PER_WAFER)}).</>
                      : <>No cause to replay for this pattern.</>}
                </p>
              </div>
            </RoughBox>
          </div>

          {/* right: findings / investigator */}
          <div className="min-w-0">
            <div className="mb-4 flex gap-2" role="tablist">
              {([
                ["findings", "Findings"],
                ["ask", "Ask Kaaran"],
              ] as const).map(([k, label]) => (
                <RoughBox key={k} as="button" type="button" role="tab" aria-selected={tab === k} seed={`rtab-${k}`} fill={tab === k ? "ink" : "sheet"} className={cn("press min-h-11 px-4 font-hand text-[16px] font-semibold", tab === k && "text-paper")} onClick={() => setTab(k)}>
                  {label}
                </RoughBox>
              ))}
            </div>
            <div className={cn(tab !== "findings" && "hidden")}>
              <Findings inv={inv} onFocus={(ids) => { setFocus(ids); setSelected(ids[0] ?? null); }} focus={focus} />
            </div>
            <div className={cn(tab !== "ask" && "hidden")}>
              <Investigator defect={defect} onFocus={setFocus} />
            </div>
          </div>
        </section>
      </div>
    </RecordsProvider>
  );
}

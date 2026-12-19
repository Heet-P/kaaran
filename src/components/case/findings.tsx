"use client";

import { Activity, CalendarClock, FlaskConical, Link2, Lightbulb, SearchX, TrendingUp, Wrench } from "lucide-react";
import { RoughBox, Mark } from "@/components/sketch/rough";
import { SourceChip } from "./records";
import { whatIf, type Evidence, type Finding, type Investigation } from "@/lib/kaaran/engine";
import { DEFECT_LABEL } from "@/lib/kaaran/types";
import { inr, pct } from "@/lib/kaaran/demo";
import { cn } from "@/lib/utils";

const ICON: Record<Evidence["kind"], typeof Activity> = {
  rate: TrendingUp,
  onset: CalendarClock,
  event: Wrench,
  dose: Activity,
  mechanism: FlaskConical,
  explained: SearchX,
  corroborates: Link2,
};

export const lakh = (r: number) => (r >= 100000 ? `₹${(r / 100000).toFixed(1)} lakh` : inr(r));

function Confidence({ f }: { f: Finding }) {
  const rows: [string, number][] = [
    ["Statistical signal", f.parts.significance],
    ["Share of defects explained", f.parts.coverage],
    ["Fits the metallurgy", f.parts.mechanism],
    ["Timing lines up", f.parts.timing],
    ["More of it, more defects", f.parts.dose],
  ];
  return (
    <details className="group mt-3">
      <summary className="cursor-pointer list-none font-note text-[15px] text-magt">
        why {Math.round(f.confidence * 100)}% confident? <span className="inline-block transition-transform group-open:rotate-90">→</span>
      </summary>
      <div className="mt-2 grid gap-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_2.5rem] items-center gap-2 text-[13px]">
            <span className="text-soft">{k}</span>
            <span className="h-2 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.round(v * 100)}%` }} />
            </span>
            <span className="text-right font-mono text-[11.5px] tabular-nums">{Math.round(v * 100)}</span>
          </div>
        ))}
        <p className="mt-1 text-[12.5px] text-soft">Weights 30 / 20 / 20 / 20 / 10. A flag is a lead to verify on the shop floor, not a verdict.</p>
      </div>
    </details>
  );
}

export function FindingCard({ f, onFocus, active }: { f: Finding; onFocus: (ids: string[]) => void; active: boolean }) {
  const w = whatIf(f);
  const likely = f.verdict === "Likely cause";
  return (
    <RoughBox seed={`finding-${f.factor.candidate.id}`} fill={likely ? "sheet" : "paper"} stroke={active ? "mag" : "ink"} shadow={likely && f.rank === 1 ? "mag" : undefined} className="p-4 sm:p-5">
      <button type="button" className="block w-full text-left" onClick={() => onFocus([f.factor.candidate.id, ...f.thread.map((t) => t.candidate.id)])}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded px-2 py-0.5 font-hand text-[13px] font-semibold", likely ? "bg-ink text-paper" : "bg-muted text-ink")}>
            #{f.rank} {f.verdict}
          </span>
          <span className="font-mono text-xs text-soft">{f.factor.candidate.stage}</span>
        </div>
        <h3 className="mt-2 text-[21px] leading-snug">
          {f.rank === 1 && likely ? <Mark type="highlight" color="wash" strokeWidth={1}>{f.factor.candidate.label}</Mark> : f.factor.candidate.label}
        </h3>
      </button>
      {f.mechanism && (
        <p className="mt-2 flex gap-2 text-[14.5px] text-soft">
          <Lightbulb className="mt-0.5 size-4 shrink-0" />
          {f.mechanism}
        </p>
      )}
      <ul className="mt-3 grid gap-2">
        {f.evidence.filter((e) => e.kind !== "explained").map((e, i) => {
          const I = ICON[e.kind];
          return (
            <li key={i} className={cn("flex gap-2.5 text-[14.5px]", e.kind === "explained" && "text-soft")}>
              <I className={cn("mt-0.5 size-4 shrink-0", e.kind === "event" ? "text-magt" : "text-soft")} />
              <span>
                {e.text} <SourceChip refs={e.refs} title={e.kind === "event" ? "Maintenance log" : f.factor.candidate.label} />
              </span>
            </li>
          );
        })}
      </ul>
      {f.explainedAway.length > 0 && (
        <div className="mt-3 flex gap-2.5 text-[14.5px]">
          <SearchX className="mt-0.5 size-4 shrink-0 text-soft" />
          <p>
            <span className="text-soft">Looked guilty, explained away: </span>
            {f.explainedAway.map((x, i) => (
              <span key={x.candidate.id}>
                {i > 0 && ", "}
                <Mark type="strike-through" color="soft" strokeWidth={1.5}>{x.candidate.label}</Mark> <span className="font-mono text-[12px] text-soft">{x.lift.toFixed(1)}×</span>
              </span>
            ))}
            <span className="text-soft">. They only share batches with this cause; set those aside and they are normal.{f.explainedAway.some((x) => x.people) ? " No person or shift is blamed." : ""}</span>
          </p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-dashed border-rule pt-3">
        <span className="font-note text-[15px] text-magt">if this had never happened →</span>
        <span className="text-[14.5px]">
          <b className="font-hand text-[18px]">{w.avoided.toLocaleString("en-IN")}</b> fewer defective gears, about <b className="font-hand text-[18px]">{lakh(w.rupees)}</b>
        </span>
      </div>
      <Confidence f={f} />
    </RoughBox>
  );
}

export function Findings({ inv, onFocus, focus }: { inv: Investigation; onFocus: (ids: string[]) => void; focus: string[] }) {
  if (inv.undetermined && !inv.findings.length)
    return (
      <RoughBox seed="undetermined" fill="sheet" className="p-5">
        <h3 className="text-[21px]">Undetermined</h3>
        <p className="mt-2 text-[15px] text-soft">
          {DEFECT_LABEL[inv.defect]} run at {pct(inv.rate)} with no factor standing out after correcting for {inv.initial.length} comparisons. Kaaran won&apos;t name a cause it can&apos;t support. The strongest weak signal was{" "}
          <b className="text-ink">{inv.initial[0]?.candidate.label}</b> at {inv.initial[0]?.lift.toFixed(1)}×, which is within normal variation.
        </p>
      </RoughBox>
    );
  return (
    <div className="grid gap-5">
      {inv.findings.map((f) => (
        <FindingCard key={f.factor.candidate.id} f={f} onFocus={onFocus} active={focus.includes(f.factor.candidate.id)} />
      ))}
    </div>
  );
}

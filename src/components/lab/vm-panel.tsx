"use client";

import { useEffect, useMemo, useState } from "react";
import { RoughBox } from "@/components/sketch/rough";
import { vm, type CmpModel } from "@/lib/fab/vm";
import { cn } from "@/lib/utils";

const N = 60;

export function VmPanel() {
  const [m, setM] = useState<CmpModel | null>(null);
  const [sel, setSel] = useState(0);
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    fetch("/models/cmp.json").then((r) => r.json()).then(setM, () => {});
  }, []);

  const rows = useMemo(() => (m ? m.samples.slice(0, N).map((s) => ({ ...s, p: vm(m, s.x) })) : []), [m]);
  if (!m) return <RoughBox seed="vm-loading" fill="sheet" className="p-5 text-soft">Loading the polisher model…</RoughBox>;

  const lo = Math.min(...rows.map((r) => Math.min(r.p.lo, r.y))) - 4;
  const hi = Math.max(...rows.map((r) => Math.max(r.p.hi, r.y))) + 4;
  const W = 720, H = 240, pad = 34;
  const x = (i: number) => pad + (i + 0.5) * ((W - pad - 8) / rows.length);
  const y = (v: number) => H - 22 - ((v - lo) / (hi - lo)) * (H - 36);
  const held = rows.filter((r) => r.y >= r.p.lo && r.y <= r.p.hi).length;
  const measure = rows.filter((r) => r.p.call === "measure").length;
  const s = rows[sel];
  const ticks = [Math.ceil(lo / 20) * 20, Math.round((lo + hi) / 2 / 20) * 20, Math.floor(hi / 20) * 20];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <RoughBox seed="vm-strip" fill="sheet" className="min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[20px]">{N} polished wafers the model never saw</h3>
          <span className="font-mono text-[12px] text-soft">
            interval holds the truth {held}/{rows.length} · asks for metrology on {measure}
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Predicted removal-rate intervals against measured values">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad} x2={W - 8} y1={y(t)} y2={y(t)} style={{ stroke: "var(--rule)" }} strokeDasharray="3 5" />
              <text x={pad - 6} y={y(t) + 4} textAnchor="end" className="fill-[var(--soft)] font-mono text-[10px]">{t}</text>
            </g>
          ))}
          {rows.map((r, i) => {
            const miss = r.y < r.p.lo || r.y > r.p.hi;
            const on = i === sel;
            return (
              <g key={r.id + i} className="cursor-pointer" onClick={() => { setSel(i); setReveal(false); }}>
                <rect x={x(i) - 5} y={14} width={10} height={H - 36} fill="transparent" />
                {on && <rect x={x(i) - 5} y={14} width={10} height={H - 36} style={{ fill: "var(--wash)" }} rx={3} />}
                <line x1={x(i)} x2={x(i)} y1={y(r.p.lo)} y2={y(r.p.hi)} style={{ stroke: r.p.call === "measure" ? "var(--soft)" : "var(--ink)" }} strokeWidth={r.p.call === "measure" ? 1.4 : 2.4} strokeDasharray={r.p.call === "measure" ? "3 3" : undefined} strokeLinecap="round" />
                <circle cx={x(i)} cy={y(r.y)} r={miss ? 3.6 : 2.6} style={{ fill: miss ? "var(--mag)" : "var(--paper)", stroke: miss ? "var(--mag)" : "var(--ink)" }} strokeWidth={1.3} />
              </g>
            );
          })}
          <text x={pad} y={H - 4} className="fill-[var(--soft)] font-mono text-[10px]">removal rate · bar = 90% interval · dot = measured later · magenta = outside the interval · dashed = &quot;measure this one&quot;</text>
        </svg>
      </RoughBox>

      <RoughBox seed="vm-detail" fill="sheet" shadow="mag" className="p-5">
        <div className="font-note text-[16px] text-soft">wafer {s.id} · stage {s.stage}</div>
        <div className="mt-1 font-hand text-[34px] font-bold leading-none tabular-nums">
          {s.p.mu.toFixed(1)} <span className="text-[18px] font-normal text-soft">± {(s.p.width / 2).toFixed(1)}</span>
        </div>
        <div className="font-mono text-[12.5px] text-soft">predicted removal rate, 90% interval {s.p.lo.toFixed(1)} to {s.p.hi.toFixed(1)}</div>
        <div className={cn("mt-4 inline-block rounded px-2.5 py-1 font-hand text-[16px] font-semibold", s.p.call === "trust" ? "bg-ink text-paper" : "bg-wash text-magt")}>
          {s.p.call === "trust" ? "Trust it: skip metrology" : "Not sure: measure this wafer"}
        </div>
        <p className="mt-2 text-[14px] text-soft">
          {s.p.call === "trust"
            ? "The interval is narrow enough to act on, so this wafer can skip the metrology queue."
            : "The interval is wider than Kaaran will act on. Rather than guess, it sends the wafer to be measured."}
        </p>
        <div className="mt-4 border-t border-dashed border-rule pt-3">
          {reveal ? (
            <p className="text-[15px]">
              Metrology measured <b className="font-hand text-[20px]">{s.y.toFixed(1)}</b>:{" "}
              {s.y >= s.p.lo && s.y <= s.p.hi ? <span>inside the interval, off by {Math.abs(s.y - s.p.mu).toFixed(1)}.</span> : <span className="text-magt">outside the interval. About 1 in 10 should be.</span>}
            </p>
          ) : (
            <button type="button" className="press font-note text-[16px] text-magt" onClick={() => setReveal(true)}>
              reveal what metrology measured →
            </button>
          )}
        </div>
        <div className="mt-4 text-[13px] text-soft">
          Strongest signals: {m.importance.slice(0, 3).map(([f]) => f.replace(/_/g, " ").toLowerCase()).join(", ")}.
        </div>
      </RoughBox>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { RoughBox } from "@/components/sketch/rough";

type Doc = {
  threshold: number;
  test: Record<string, { test_auc: number; recall_at_10pct_false_alarms: number }>;
  chosen: string;
  wafers: { id: string; time: string; fail: number; score: number; top: [string, number][] }[];
};

export function SensorPanel() {
  const [d, setD] = useState<Doc | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    fetch("/models/sensors.json").then((r) => r.json()).then(setD, () => {});
  }, []);
  const defaultSel = useMemo(() => {
    if (!d) return 0;
    let best = 0;
    d.wafers.forEach((w, i) => {
      if (w.fail && w.score > d.wafers[best].score) best = i;
    });
    return best;
  }, [d]);
  if (!d) return <RoughBox seed="s-loading" fill="sheet" className="p-5 text-soft">Loading sensor data…</RoughBox>;

  const i = sel ?? defaultSel;
  const w = d.wafers[i];
  const W = 720, H = 200, pad = 30;
  const max = Math.min(30, Math.max(...d.wafers.map((x) => x.score)));
  const x = (k: number) => pad + (k / (d.wafers.length - 1)) * (W - pad - 8);
  const y = (v: number) => H - 20 - (Math.min(v, max) / max) * (H - 34);
  const flagged = d.wafers.filter((x) => x.score > d.threshold);
  const caught = flagged.filter((x) => x.fail).length;
  const fails = d.wafers.filter((x) => x.fail).length;
  const auc = d.test[d.chosen].test_auc;
  const zmax = Math.max(...w.top.map(([, z]) => Math.abs(z)), 4);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <RoughBox seed="s-strip" fill="sheet" className="min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[20px]">{d.wafers.length} later wafers, scored by sensor drift</h3>
          <span className="font-mono text-[12px] text-soft">
            above the line: {flagged.length} wafers, {caught} of {fails} failures · AUC {auc.toFixed(2)}
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Sensor drift score for each wafer over time, failures in magenta">
          <line x1={pad} x2={W - 8} y1={y(d.threshold)} y2={y(d.threshold)} style={{ stroke: "var(--mag)" }} strokeDasharray="6 5" />
          <text x={W - 10} y={y(d.threshold) - 5} textAnchor="end" className="fill-[var(--magt)] font-note text-[13px]">flag line (10% false alarms)</text>
          {d.wafers.map((v, k) => (
            <circle
              key={v.id}
              cx={x(k)}
              cy={y(v.score)}
              r={v.fail ? 3.6 : 2}
              className="cursor-pointer"
              style={{ fill: v.fail ? "var(--mag)" : "var(--soft)", opacity: v.fail ? 1 : 0.55, stroke: k === i ? "var(--ink)" : undefined, strokeWidth: k === i ? 2 : 0 }}
              onClick={() => setSel(k)}
            />
          ))}
          <text x={pad} y={H - 4} className="fill-[var(--soft)] font-mono text-[10px]">time → · magenta = failed final test · grey = passed</text>
        </svg>
        <p className="mt-2 text-[13.5px] text-soft">
          Honest result: on wafers after the training window, sensor drift separates failures only weakly. Kaaran uses it as one more piece of evidence, never on its own.
        </p>
      </RoughBox>

      <RoughBox seed="s-detail" fill="sheet" className="p-5">
        <div className="font-note text-[16px] text-soft">{w.id} · {w.time.slice(0, 16).replace("T", " ")}</div>
        <div className="mt-1 font-hand text-[26px] font-bold">{w.fail ? "Failed final test" : "Passed final test"}</div>
        <div className="font-mono text-[12.5px] text-soft">drift score {w.score.toFixed(1)} {w.score > d.threshold ? "· flagged" : "· under the line"}</div>
        <div className="mt-4 text-[13px] text-soft">sensors furthest from their normal range (robust z-score)</div>
        <div className="mt-2 grid gap-1.5">
          {w.top.map(([name, z]) => (
            <div key={name} className="grid grid-cols-[3.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-[13px]">
              <span className="font-mono">{name}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full" style={{ width: `${(Math.abs(z) / zmax) * 100}%`, background: Math.abs(z) > 6 ? "var(--mag)" : "var(--ink)" }} />
              </span>
              <span className="text-right font-mono tabular-nums text-soft">{z > 0 ? "+" : ""}{z.toFixed(1)}</span>
            </div>
          ))}
        </div>
      </RoughBox>
    </div>
  );
}

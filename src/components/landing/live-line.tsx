"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { RoughBox } from "@/components/sketch/rough";
import { vm, type CmpModel } from "@/lib/fab/vm";
import { cn } from "@/lib/utils";

const WINDOW = 28;
const TICK = 1100;

type Row = { id: string; stage: string; y: number; p: ReturnType<typeof vm>; measured: boolean };

/** Real PHM 2016 CMP wafers replayed one a second: predict first, then the measurement lands. */
export function LiveLine() {
  const [m, setM] = useState<CmpModel | null>(null);
  const [k, setK] = useState(12);
  const [measuredK, setMeasuredK] = useState(12);
  const [running, setRunning] = useState(true);
  const [onScreen, setOnScreen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/models/cmp.json").then((r) => r.json()).then(setM, () => {});
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setRunning(false);
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const all = useMemo(() => (m ? m.samples.map((s) => ({ id: s.id, stage: s.stage, y: s.y, p: vm(m, s.x) })) : []), [m]);

  // each tick a new wafer arrives with its prediction; its measurement lands half a tick later
  useEffect(() => {
    if (!all.length || !running || !onScreen) return;
    const a = setInterval(() => setK((v) => v + 1), TICK);
    return () => clearInterval(a);
  }, [all.length, running, onScreen]);
  useEffect(() => {
    if (k <= 12) return;
    const t = setTimeout(() => setMeasuredK(k), TICK / 2);
    return () => clearTimeout(t);
  }, [k]);

  const rows: Row[] = useMemo(() => {
    if (!all.length) return [];
    const out: Row[] = [];
    for (let i = Math.max(0, k - WINDOW); i < k; i++) out.push({ ...all[i % all.length], measured: i < measuredK });
    return out;
  }, [all, k, measuredK]);

  const done = rows.filter((r) => r.measured);
  const seen = all.length ? Math.min(k, measuredK) : 0;
  const stats = useMemo(() => {
    let inside = 0, trusted = 0, err = 0;
    for (let i = 0; i < (all.length ? seen : 0); i++) {
      const r = all[i % all.length];
      if (r.y >= r.p.lo && r.y <= r.p.hi) inside++;
      if (r.p.call === "trust") { trusted++; err += Math.abs(r.y - r.p.mu); }
    }
    return { inside, trusted, mae: trusted ? err / trusted : 0 };
  }, [all, seen]);

  const W = 760, H = 230, pad = 36;
  const vals = rows.flatMap((r) => [r.p.lo, r.p.hi, r.y]);
  const lo = vals.length ? Math.min(...vals) - 4 : 60, hi = vals.length ? Math.max(...vals) + 4 : 160;
  const x = (i: number) => pad + (i + 0.5) * ((W - pad - 8) / WINDOW);
  const y = (v: number) => H - 24 - ((v - lo) / (hi - lo || 1)) * (H - 40);
  const ticks = [Math.ceil(lo / 20) * 20, Math.floor(hi / 20) * 20].filter((t, i, a) => a.indexOf(t) === i);
  const last = rows[rows.length - 1];
  const feed = [...done].slice(-4).reverse();

  return (
    <div ref={box} className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <RoughBox seed="live-strip" fill="sheet" className="min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={cn("size-2.5 rounded-full", running && onScreen ? "animate-pulse bg-mag" : "bg-soft")} aria-hidden />
            <span className="font-mono text-[12px] uppercase tracking-wide text-soft">{running ? "replaying live" : "paused"} · CMP polisher · 1 wafer / s</span>
          </div>
          <button type="button" onClick={() => setRunning((r) => !r)} className="press inline-flex items-center gap-1.5 rounded border border-ink px-2.5 py-1 font-hand text-[14px]" aria-label={running ? "Pause the stream" : "Play the stream"}>
            {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />} {running ? "Pause" : "Play"}
          </button>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Rolling chart of predicted removal-rate ranges and the measurements that follow">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad} x2={W - 8} y1={y(t)} y2={y(t)} style={{ stroke: "var(--rule)" }} strokeDasharray="3 5" />
              <text x={pad - 6} y={y(t) + 4} textAnchor="end" className="fill-[var(--soft)] font-mono text-[10px]">{t}</text>
            </g>
          ))}
          {rows.map((r, i) => {
            const miss = r.measured && (r.y < r.p.lo || r.y > r.p.hi);
            const newest = i === rows.length - 1;
            return (
              <g key={r.id + "-" + (k - rows.length + i)}>
                {newest && <rect x={x(i) - 7} y={12} width={14} height={H - 36} rx={3} style={{ fill: "var(--wash)" }} />}
                <line x1={x(i)} x2={x(i)} y1={y(r.p.lo)} y2={y(r.p.hi)} style={{ stroke: r.p.call === "measure" ? "var(--soft)" : "var(--ink)" }} strokeWidth={r.p.call === "measure" ? 1.4 : 2.6} strokeDasharray={r.p.call === "measure" ? "3 3" : undefined} strokeLinecap="round" />
                {r.measured && <circle cx={x(i)} cy={y(r.y)} r={miss ? 3.8 : 2.8} style={{ fill: miss ? "var(--mag)" : "var(--paper)", stroke: miss ? "var(--mag)" : "var(--ink)" }} strokeWidth={1.3} />}
              </g>
            );
          })}
          <text x={pad} y={H - 5} className="fill-[var(--soft)] font-mono text-[10px]">bar = predicted range before measuring · dot = what metrology measured · dashed = Kaaran asked for a measurement</text>
        </svg>
        <ul className="mt-2 grid gap-1 font-mono text-[12px] text-soft max-sm:[&>li:nth-child(n+3)]:hidden" aria-live="off">
          {feed.map((r, i) => {
            const ok = r.y >= r.p.lo && r.y <= r.p.hi;
            return (
              <li key={r.id + i} className={cn("flex flex-wrap gap-x-2", i === 0 && "text-ink")}>
                <span>{r.id}</span>
                <span>predicted {r.p.mu.toFixed(1)} ± {(r.p.width / 2).toFixed(1)}</span>
                <span>→ measured {r.y.toFixed(1)}</span>
                <span className={ok ? "" : "text-magt"}>{ok ? "inside the range" : "outside the range"}</span>
                <span>{r.p.call === "trust" ? "· measurement could be skipped" : "· sent to metrology"}</span>
              </li>
            );
          })}
        </ul>
      </RoughBox>

      <RoughBox seed="live-side" fill="sheet" shadow="mag" className="grid content-start gap-4 p-5">
        <div>
          <div className="font-note text-[16px] text-soft">now on the polisher</div>
          {last ? (
            <>
              <div className="font-hand text-[30px] font-bold leading-none tabular-nums">{last.p.mu.toFixed(1)} <span className="text-[17px] font-normal text-soft">± {(last.p.width / 2).toFixed(1)}</span></div>
              <div className="font-mono text-[12px] text-soft">{last.id} · predicted removal rate</div>
              <div className={cn("mt-2 inline-block rounded px-2.5 py-1 font-hand text-[15px] font-semibold", last.p.call === "trust" ? "bg-ink text-paper" : "bg-wash text-magt")}>
                {last.p.call === "trust" ? "Sure enough: skip the measurement" : "Not sure: measure this wafer"}
              </div>
            </>
          ) : (
            <div className="font-hand text-[20px] text-soft">{m ? "starting…" : "loading the polisher model…"}</div>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-3 border-t border-dashed border-rule pt-3">
          {[
            ["wafers", `${seen}`],
            ["inside range", seen ? `${Math.round((stats.inside / seen) * 100)}%` : "–"],
            ["measurements saved", seen ? `${Math.round((stats.trusted / seen) * 100)}%` : "–"],
          ].map(([k2, v]) => (
            <div key={k2}>
              <dt className="text-[12px] text-soft">{k2}</dt>
              <dd className="font-hand text-[22px] font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[13.5px] text-soft">
          Real data: 2,002 wafers polished on an industrial CMP tool (PHM Society 2016 challenge), wafers the model never trained on. Measuring every wafer is slow; Kaaran predicts the result from the tool&apos;s own sensors, off by {stats.mae ? stats.mae.toFixed(1) : "about 3.6"} on average, and only asks for a measurement when it isn&apos;t sure.
        </p>
      </RoughBox>
    </div>
  );
}

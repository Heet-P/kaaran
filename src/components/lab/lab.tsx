"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Brush, Eraser, Eye, Shuffle, Trash2 } from "lucide-react";
import { RoughBox, Mark } from "@/components/sketch/rough";
import { loadWaferBin, paintMap } from "@/components/wafer/wafer-map";
import { classify } from "@/lib/fab/classify";
import { pool } from "@/lib/fab/demo";
import { unpackMap } from "@/lib/fab/pool";
import { CLASSES, type WaferClass } from "@/lib/fab/types";
import { cn } from "@/lib/utils";
import { VmPanel } from "./vm-panel";
import { SensorPanel } from "./sensor-panel";

const R = 30.5;
const inWafer = (x: number, y: number) => (x - 31.5) ** 2 + (y - 31.5) ** 2 <= R * R;

function blank() {
  const px = new Uint8Array(4096);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (inWafer(x, y)) px[y * 64 + x] = 1;
  return px;
}

function preset(kind: string, seed = Math.random()) {
  const px = blank();
  let s = Math.floor(seed * 1e9) || 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ang = rnd() * Math.PI * 2;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      if (!px[y * 64 + x]) continue;
      const dx = x - 31.5, dy = y - 31.5;
      const r = Math.hypot(dx, dy) / R;
      let p = 0.02;
      if (kind === "Edge-Ring") p = r > 0.9 ? 0.9 : 0.02;
      if (kind === "Center") p = r < 0.32 ? 0.85 : 0.02;
      if (kind === "Donut") p = r > 0.36 && r < 0.62 ? 0.8 : 0.02;
      if (kind === "Random") p = 0.45;
      if (kind === "Edge-Loc") {
        const a = Math.atan2(dy, dx);
        const d = Math.abs(((a - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        p = r > 0.7 && d < 0.5 ? 0.85 : 0.02;
      }
      if (kind === "Local") {
        const cx = 31.5 + Math.cos(ang) * 14, cy = 31.5 + Math.sin(ang) * 14;
        p = Math.hypot(x - cx, y - cy) < 7 ? 0.85 : 0.02;
      }
      if (kind === "Scratch") {
        const nx = Math.cos(ang), ny = Math.sin(ang);
        const t = dx * nx + dy * ny;
        const off = -dx * ny + dy * nx - 6 * Math.sin(t / 18);
        p = Math.abs(off) < 1.1 && Math.abs(t) < 24 ? 0.9 : 0.02;
      }
      if (rnd() < p) px[y * 64 + x] = 2;
    }
  return px;
}

const PRESETS: WaferClass[] = ["Edge-Ring", "Center", "Scratch", "Edge-Loc", "Local", "Donut", "Random"];

export function Lab() {
  const [px, setPx] = useState<Uint8Array>(() => preset("Edge-Ring", 0.42));
  const [probs, setProbs] = useState<number[] | null>(null);
  const [heat, setHeat] = useState<number[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [mode, setMode] = useState<"paint" | "erase">("paint");
  const [brush, setBrush] = useState(2);
  const [source, setSource] = useState<string>("a drawn Edge-Ring");
  const [fetching, setFetching] = useState<WaferClass | null>(null);
  useEffect(() => {
    loadWaferBin().catch(() => {});
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const job = useRef(0);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (cv.current) paintMap(cv.current, px);
  }, [px, resolvedTheme]);

  // Classify whenever the wafer changes (latest call wins).
  useEffect(() => {
    const id = ++job.current;
    setHeat(null);
    const t = setTimeout(async () => {
      try {
        const t0 = performance.now();
        const [p] = await classify([px], true);
        if (id !== job.current) return;
        setMs(Math.round(performance.now() - t0));
        setProbs(p);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    }, 70);
    return () => clearTimeout(t);
  }, [px]);

  const top = probs ? probs.indexOf(Math.max(...probs)) : -1;

  const paintAt = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.floor(((e.clientX - rect.left) / rect.width) * 64);
      const y = Math.floor(((e.clientY - rect.top) / rect.height) * 64);
      setPx((old) => {
        const next = old.slice();
        let changed = false;
        for (let dy = -brush; dy <= brush; dy++)
          for (let dx = -brush; dx <= brush; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx > 63 || yy > 63 || dx * dx + dy * dy > brush * brush + 0.5) continue;
            const i = yy * 64 + xx;
            if (!next[i]) continue;
            const v = mode === "paint" ? 2 : 1;
            if (next[i] !== v) {
              next[i] = v;
              changed = true;
            }
          }
        return changed ? next : old;
      });
      setSource("your drawing");
    },
    [brush, mode],
  );

  async function realWafer(cls: WaferClass) {
    setFetching(cls);
    const bin = await loadWaferBin().finally(() => setFetching(null));
    const options = pool.filter((w) => w.label === cls || (w.label == null && w.cls === cls));
    const w = options[Math.floor(Math.random() * options.length)];
    if (!w) return;
    setPx(unpackMap(bin, w.index, new Uint8Array(4096)));
    setSource(`real WM-811K wafer from ${w.source}${w.label ? `, labelled ${w.label} by the dataset` : ""}`);
  }

  async function lookWhere() {
    if (top < 0) return;
    setLooking(true);
    // Occlusion: blank out each 8x8 patch (failing dies become passing) and see how much the call drops.
    const maps: Uint8Array[] = [];
    for (let by = 0; by < 8; by++)
      for (let bx = 0; bx < 8; bx++) {
        const m = px.slice();
        for (let y = by * 8; y < by * 8 + 8; y++) for (let x = bx * 8; x < bx * 8 + 8; x++) if (m[y * 64 + x] === 2) m[y * 64 + x] = 1;
        maps.push(m);
      }
    const out = await classify(maps, false);
    const [base] = await classify([px], false);
    const drop = out.map((p) => Math.max(0, base[top] - p[top]));
    const mx = Math.max(...drop, 1e-6);
    setHeat(drop.map((d) => d / mx));
    setLooking(false);
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] pb-20">
      <section className="pt-4">
        <p className="font-note text-[16px] text-magt">wafer lab · the classifier runs in your browser</p>
        <h1 className="mt-1 max-w-[24ch] text-[clamp(30px,4vw,48px)]">
          Draw a defect. <Mark type="highlight" color="wash" strokeWidth={1} delay={300}>Watch it get named.</Mark>
        </h1>
        <p className="mt-3 max-w-[64ch] text-[16.5px] text-soft">
          This is the same network Kaaran uses on every wafer in the fab, trained on WM-811K and running here with WebAssembly. Paint failing dies, load a real wafer, and see what it calls the pattern, and which part of the wafer it is looking at.
        </p>
      </section>

      <section className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <RoughBox seed="lab-wafer" fill="sheet" className="mx-auto w-full max-w-[480px] p-4">
            <div className="relative">
              <canvas
                ref={cv}
                width={64}
                height={64}
                aria-label="Wafer you can paint on. Each pixel is one die."
                className="aspect-square w-full touch-none cursor-crosshair [image-rendering:pixelated]"
                onPointerDown={(e) => {
                  drawing.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  paintAt(e);
                }}
                onPointerMove={(e) => drawing.current && paintAt(e)}
                onPointerUp={() => (drawing.current = false)}
                onPointerCancel={() => (drawing.current = false)}
              />
              {heat && (
                <div className="pointer-events-none absolute inset-0 grid grid-cols-8 grid-rows-8">
                  {heat.map((h, i) => (
                    <div key={i} style={{ background: `color-mix(in oklab, var(--mag) ${Math.round(h * 55)}%, transparent)` }} />
                  ))}
                </div>
              )}
            </div>
            <p className="mt-2 text-center font-note text-[14px] text-soft">{source}</p>
          </RoughBox>

          <div className="mx-auto mt-4 grid max-w-[480px] gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {([
                ["paint", Brush, "Paint fails"],
                ["erase", Eraser, "Erase"],
              ] as const).map(([k, I, label]) => (
                <RoughBox key={k} as="button" type="button" seed={`mode-${k}`} fill={mode === k ? "ink" : "sheet"} aria-pressed={mode === k} className={cn("press inline-flex min-h-11 items-center gap-2 px-3.5 font-hand text-[15px]", mode === k && "text-paper")} onClick={() => setMode(k)}>
                  <I className="size-4" /> {label}
                </RoughBox>
              ))}
              <label className="ml-auto flex items-center gap-2 text-[14px] text-soft">
                brush
                <input type="range" min={0} max={4} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="accent-[var(--mag)]" aria-label="Brush size" />
              </label>
              <RoughBox as="button" type="button" seed="clear" className="press grid size-11 place-items-center" aria-label="Clear the wafer" onClick={() => { setPx(blank()); setSource("a clean wafer"); }}>
                <Trash2 className="size-4" />
              </RoughBox>
            </div>
            <div>
              <div className="mb-1.5 font-note text-[15px] text-soft">start from a sketch</div>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button key={p} type="button" className="press rounded border border-dashed border-soft/60 px-2.5 py-1.5 font-mono text-[12.5px] hover:border-mag hover:text-magt" onClick={() => { setPx(preset(p)); setSource(`a drawn ${p}`); }}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 font-note text-[15px] text-soft">or load a real wafer the model never trained on</div>
              <div className="flex flex-wrap gap-2">
                {CLASSES.map((c) => (
                  <button key={c} type="button" className="press inline-flex items-center gap-1.5 rounded border border-dashed border-soft/60 px-2.5 py-1.5 font-mono text-[12.5px] hover:border-mag hover:text-magt" onClick={() => realWafer(c)} aria-busy={fetching === c}>
                    <Shuffle className="size-3" /> {fetching === c ? "loading…" : c}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <RoughBox seed="lab-call" fill="sheet" shadow="mag" className="p-5 sm:p-6" aria-live="polite">
            <div className="font-note text-[16px] text-soft">the classifier calls it</div>
            <div className="mt-1 font-hand text-[clamp(36px,5vw,56px)] font-bold leading-none">{top >= 0 ? CLASSES[top] : "…"}</div>
            <div className="mt-1 font-mono text-[13px] text-soft tabular-nums">
              {probs ? `${Math.round(probs[top] * 100)}% sure · averaged over 8 rotations and flips${ms != null ? ` · ${ms} ms` : ""}` : error ? `model not loaded: ${error}` : "loading the model…"}
            </div>
            <div className="mt-5 grid gap-1.5">
              {CLASSES.map((c, i) => {
                const v = probs?.[i] ?? 0;
                return (
                  <div key={c} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-[14px]">
                    <span className={cn(i === top ? "font-semibold" : "text-soft")}>{c}</span>
                    <span className="h-3 overflow-hidden rounded-full bg-muted">
                      <span className={cn("block h-full origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]", i === top ? "bg-mag" : "bg-ink/70")} style={{ transform: `scaleX(${v})` }} />
                    </span>
                    <span className="text-right font-mono text-[12px] tabular-nums text-soft">{Math.round(v * 100)}%</span>
                  </div>
                );
              })}
            </div>
            <RoughBox as="button" type="button" seed="look" fill="ink" disabled={!probs || looking} className="press mt-6 inline-flex min-h-11 items-center gap-2 px-4 font-hand text-[15px] text-paper disabled:opacity-60" onClick={() => (heat ? setHeat(null) : lookWhere())}>
              <Eye className="size-4" /> {heat ? "Hide where it looked" : looking ? "Checking 64 patches…" : "Where is it looking?"}
            </RoughBox>
            {heat && <p className="mt-2 text-[13.5px] text-soft">Each square was hidden in turn. The more magenta, the more the call dropped without it.</p>}
          </RoughBox>
          <p className="mt-4 text-[13.5px] text-soft">
            In the fab, this call is made on all 25 wafers of every lot. Kaaran then asks which tool those wafers have in common.
          </p>
        </div>
      </section>

      <section className="mt-16">
        <p className="font-note text-[16px] text-magt">before metrology · CMP polisher data, PHM 2016</p>
        <h2 className="mt-1 text-[clamp(26px,3vw,36px)]">Know the removal rate before it is measured, and know when not to trust it.</h2>
        <p className="mt-2 max-w-[66ch] text-[15.5px] text-soft">
          Each polished wafer waits in a queue for metrology. Kaaran predicts the result from the polisher&apos;s own signals with a calibrated 90% interval. Narrow interval: skip the queue. Wide interval: measure it.
        </p>
        <div className="mt-6">
          <VmPanel />
        </div>
      </section>

      <section className="mt-16">
        <p className="font-note text-[16px] text-magt">process sensors · UCI SECOM, 590 sensors per wafer</p>
        <h2 className="mt-1 text-[clamp(26px,3vw,36px)]">Which sensors drifted on a wafer that failed?</h2>
        <div className="mt-6">
          <SensorPanel />
        </div>
      </section>
    </div>
  );
}

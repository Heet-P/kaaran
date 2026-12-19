"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { RoughBox, Mark, SketchLink } from "@/components/sketch/rough";
import { paintMap } from "@/components/wafer/wafer-map";
import { LineArt } from "@/components/landing/line-art";
import { CLASSES } from "@/lib/fab/types";
import meta from "@/data/landing-wafers.json";
import type { BeltWafer, FabScene, Palette } from "./fab-scene";

const TOKENS: (keyof Palette)[] = ["paper", "sheet", "ink", "soft", "rule", "mag", "wash"];
const readPalette = () => {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(TOKENS.map((k) => [k, cs.getPropertyValue(`--${k}`).trim()])) as Palette;
};

function unpack(bin: Uint8Array, i: number) {
  const out = new Uint8Array(4096);
  for (let j = 0; j < 1024; j++) {
    const b = bin[i * 1024 + j];
    out[j * 4] = b & 3; out[j * 4 + 1] = (b >> 2) & 3; out[j * 4 + 2] = (b >> 4) & 3; out[j * 4 + 3] = (b >> 6) & 3;
  }
  return out;
}

type Call = { state: "loading" } | { state: "done"; top: [string, number][]; ms: number } | { state: "error" };

const LABELS: { key: "litho" | "etch" | "cmp" | "probe"; tool: string; record: string; fault?: boolean }[] = [
  { key: "litho", tool: "scanner", record: "MES  LT-25450" },
  { key: "etch", tool: "etch chamber ETX-2/B", record: "FDC  ETX2B_20261211_0408 · 623 RF h", fault: true },
  { key: "cmp", tool: "CMP polisher", record: "MES  CMP-3 · PAD-7378" },
  { key: "probe", tool: "wafer sort", record: "SORT  25450.W02" },
];

export function FabStory() {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<FabScene | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const mapRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState(false);
  const [stop, setStop] = useState(0);
  const [picked, setPicked] = useState<BeltWafer | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const { resolvedTheme } = useTheme();

  const classifyWafer = useCallback(async (w: BeltWafer) => {
    setCall({ state: "loading" });
    try {
      const { classify } = await import("@/lib/fab/classify");
      const t0 = performance.now();
      const [p] = await classify([w.map]);
      const top = p.map((x, i) => [CLASSES[i], x] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 3);
      setCall({ state: "done", top, ms: Math.round(performance.now() - t0) });
    } catch {
      setCall({ state: "error" });
    }
  }, []);

  // build the scene once the wafer maps are in
  useEffect(() => {
    let disposed = false;
    let scene: FabScene | null = null;
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => scene?.setReduced(motion.matches);
    (async () => {
      try {
        const [{ FabScene }, bin] = await Promise.all([
          import("./fab-scene"),
          fetch("/data/landing-wafers.bin").then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
        ]);
        if (disposed || !canvas.current || !stage.current) return;
        const belt: BeltWafer[] = meta.map((m, i) => ({ ...m, map: unpack(bin, i) }));
        scene = new FabScene(canvas.current, belt, readPalette());
        sceneRef.current = scene;
        scene.setReduced(motion.matches);
        motion.addEventListener("change", onMotion);
        scene.onHover = setHover;
        scene.onPick = (w) => { setPicked(w); if (w) classifyWafer(w); else setCall(null); };
        scene.setLabels(
          LABELS.map((l) => ({ el: labelRefs.current[l.key]!, at: [...(({ litho: [-8.6, 3.55, -2.3], etch: [-1.6, 3.4, -2.4], cmp: [3, 3.1, -2.5], probe: [8.5, 3.6, 0] } as const)[l.key])] as [number, number, number] }))
            .concat([{ el: labelRefs.current.hint!, at: [10.4, 1.0, 1.7] }]),
        );
        const fit = () => { const r = stage.current!.getBoundingClientRect(); scene!.resize(r.width, r.height); };
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(stage.current);
        // only draw while the story is on screen
        io = new IntersectionObserver(([e]) => (e.isIntersecting ? scene!.start() : scene!.stop()));
        io.observe(wrap.current!);
        setReady(true);
      } catch {
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
      motion.removeEventListener("change", onMotion);
      ro?.disconnect();
      io?.disconnect();
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [classifyWafer]);

  // free scroll: the story position follows the page, the camera follows the story
  useEffect(() => {
    const onScroll = () => {
      const el = wrap.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const t = Math.max(0, Math.min(3, -r.top / vh));
      sceneRef.current?.setStory(t);
      setStop(Math.round(t));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, []);

  // theme changes repaint the scene
  useEffect(() => {
    if (!sceneRef.current) return;
    const id = requestAnimationFrame(() => sceneRef.current?.setPalette(readPalette()));
    return () => cancelAnimationFrame(id);
  }, [resolvedTheme, ready]);

  useEffect(() => {
    if (picked && mapRef.current) paintMap(mapRef.current, picked.map);
  }, [picked, resolvedTheme]);

  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") sceneRef.current?.release(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked]);

  if (failed)
    return (
      <section className="mx-auto grid w-full max-w-[1240px] items-center gap-8 px-[max(3vw,16px)] pb-10 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <Hero />
        <div className="min-w-0"><LineArt /></div>
      </section>
    );

  // on phones the picked-wafer card and the story cards share the same space: the story steps aside
  const card = `pointer-events-auto grid max-w-[440px] gap-3 p-6 transition-opacity duration-300 ${picked ? "max-md:pointer-events-none max-md:opacity-0" : ""}`;
  return (
    <div ref={wrap} className="relative">
      <div className="pointer-events-none absolute inset-0">
        <div ref={stage} className="pointer-events-auto sticky top-0 h-svh w-full overflow-hidden">
          <canvas
            ref={canvas}
            className={`block size-full transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"} ${hover ? "cursor-pointer" : ""}`}
            aria-label="A hand-drawn production line: real wafers ride a belt through a scanner, an etch chamber, a CMP polisher and a probe tester. Click a tested wafer to classify it."
            role="img"
          />
          {LABELS.map((l) => (
            <div
              key={l.key}
              ref={(el) => { labelRefs.current[l.key] = el; }}
              className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-sm bg-paper/85 px-1.5 text-center transition-opacity duration-300"
              style={{ opacity: ready ? undefined : 0 }}
            >
              <div className={`font-note text-[15px] leading-tight ${l.fault ? "text-magt" : "text-ink"}`}>{l.tool}</div>
              <div className={`font-mono text-[11px] text-soft transition-opacity duration-500 max-sm:hidden ${stop === 1 ? "opacity-100" : "opacity-0"}`}>{l.record}</div>
            </div>
          ))}
          <div
            ref={(el) => { labelRefs.current.hint = el; }}
            className={`pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-sm bg-paper/85 px-1.5 font-note text-[15px] text-ink transition-opacity duration-500 ${ready && !picked && (stop === 0 || stop === 2) ? "" : "!opacity-0"}`}
          >
            click a tested wafer
          </div>

          {picked && (
            <div className="absolute bottom-6 right-[max(3vw,16px)] w-[min(360px,calc(100vw-32px))]">
            <RoughBox seed="picked" fill="sheet" shadow="mag" className="grid gap-3 p-5" aria-live="polite">
              <div className="flex items-start gap-4">
                <canvas ref={mapRef} width={64} height={64} className="size-24 shrink-0 [image-rendering:pixelated]" aria-label={`wafer map from ${picked.source}`} />
                <div className="min-w-0">
                  <div className="font-note text-[15px] text-soft">the classifier calls it</div>
                  {call?.state === "done" ? (
                    <>
                      <div className="font-hand text-[30px] font-bold leading-none">{call.top[0][0]}</div>
                      <div className="mt-1 font-mono text-[12px] text-soft tabular-nums">{Math.round(call.top[0][1] * 100)}% sure · {call.ms} ms in your browser</div>
                    </>
                  ) : call?.state === "error" ? (
                    <div className="text-[14px] text-soft">The model could not load here. Try the Wafer lab.</div>
                  ) : (
                    <div className="font-hand text-[20px] text-soft">loading the model…</div>
                  )}
                </div>
              </div>
              {call?.state === "done" && (
                <div className="grid gap-1.5">
                  {call.top.map(([c, p], i) => (
                    <div key={c} className="grid grid-cols-[88px_1fr_40px] items-center gap-2 text-[13px]">
                      <span className={i === 0 ? "font-semibold" : "text-soft"}>{c}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-rule/60">
                        <span className={`block h-full origin-left rounded-full ${i === 0 ? "bg-mag" : "bg-soft"}`} style={{ transform: `scaleX(${p})`, transition: "transform 500ms cubic-bezier(0.16,1,0.3,1)" }} />
                      </span>
                      <span className="text-right font-mono tabular-nums text-soft">{Math.round(p * 100)}%</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[13px] text-soft">
                Real WM-811K wafer from {picked.source}, labelled {picked.cls} in the dataset. The model never saw it in training.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => sceneRef.current?.release()} className="press rounded border border-ink px-3 py-1.5 font-hand text-[14px]">Put it back</button>
                <Link href="/lab" className="press rounded px-3 py-1.5 font-hand text-[14px] text-magt underline underline-offset-4">Draw your own →</Link>
              </div>
            </RoughBox>
            </div>
          )}
        </div>
      </div>

      <section className="relative grid min-h-svh items-end px-[max(3vw,16px)] pb-8 pointer-events-none md:items-center md:pb-0">
        <div className="mx-auto w-full max-w-[1240px]">
          <div className={`pointer-events-auto max-w-[520px] transition-opacity duration-300 ${picked ? "max-md:pointer-events-none max-md:opacity-0" : ""}`}><Hero /></div>
        </div>
      </section>

      <section className="relative grid min-h-svh items-end px-[max(3vw,16px)] pb-[8vh] pointer-events-none">
        <div className="mx-auto w-full max-w-[1240px]">
          <RoughBox seed="story-1" fill="sheet" className={`${card} md:max-w-[560px]`}>
            <h2 className="text-[clamp(26px,2.6vw,32px)] leading-tight">One lot, four tools, four names</h2>
            <p className="text-[16px] text-soft">
              Lot 25450 is exposed, etched in chamber ETX-2/B, polished on CMP-3 and probed. The routing system, the tool logs, wafer sort and the maintenance log each record it under a different ID and clock. That is why a yield excursion takes days to trace.
            </p>
            <ul className="grid gap-1 border-t border-dashed border-rule pt-3 font-mono text-[11px] text-soft sm:hidden">
              {LABELS.map((l) => (
                <li key={l.key} className="flex flex-wrap justify-between gap-x-3"><span className={l.fault ? "text-magt" : ""}>{l.tool}</span><span>{l.record}</span></li>
              ))}
            </ul>
          </RoughBox>
        </div>
      </section>

      <section className="relative grid min-h-svh items-end px-[max(3vw,16px)] pb-[12vh] pointer-events-none md:items-center md:pb-0">
        <div className="mx-auto w-full max-w-[1240px]">
          <RoughBox seed="story-2" fill="sheet" className={card}>
            <h2 className="text-[clamp(26px,2.6vw,32px)] leading-tight">Every die is tested. The map is the evidence.</h2>
            <p className="text-[16px] text-soft">
              The probe card touches every die; failing dies come out magenta. These are real wafers from WM-811K that the classifier never trained on. Click one on the belt and it names the pattern, right here in your browser.
            </p>
            <button type="button" onClick={() => sceneRef.current?.pickNext()} disabled={!ready} className="press justify-self-start rounded border border-ink px-4 py-2 font-hand text-[15px] disabled:opacity-50">
              Test the next wafer
            </button>
          </RoughBox>
        </div>
      </section>

      <section className="relative grid min-h-svh items-end px-[max(3vw,16px)] pb-[8vh] pointer-events-none">
        <div className="mx-auto w-full max-w-[1240px]">
          <RoughBox seed="story-3" fill="sheet" shadow="mag" className={`${card} md:max-w-[520px]`}>
            <h2 className="text-[clamp(26px,2.6vw,32px)] leading-tight">
              The ring points back to <Mark type="underline" show={stop === 3}>one chamber</Mark>
            </h2>
            <p className="text-[16px] text-soft">
              Kaaran joins the four systems and finds what the Edge-Ring wafers share: etch chamber ETX-2/B, its kit past 400 RF hours after a deferred maintenance. The night shift looked guilty, and is crossed out with the reason.
            </p>
            <dl className="grid grid-cols-3 gap-3 border-t border-dashed border-rule pt-3">
              {[["confidence", "96%"], ["extra bad wafers", "320"], ["at ₹1.5 lakh each", "₹4.80 cr"]].map(([k, val]) => (
                <div key={k}>
                  <dt className="text-[12px] text-soft">{k}</dt>
                  <dd className="whitespace-nowrap font-hand text-[19px] font-bold tabular-nums sm:text-[22px]">{val}</dd>
                </div>
              ))}
            </dl>
            <SketchLink href="/case" seed="story-cta" fill="ink" className="press inline-flex min-h-12 items-center justify-self-start px-6 font-hand text-[17px] font-semibold text-paper">
              Open the investigation →
            </SketchLink>
          </RoughBox>
        </div>
      </section>
    </div>
  );
}

function Hero() {
  return (
    <div className="grid gap-5">
      <h1 className="text-[clamp(38px,4.6vw,58px)] leading-[1.04]">
        Every bad wafer has a <Mark type="highlight" color="wash" strokeWidth={1} delay={250}>kaaran</Mark>. Find it in minutes, not weeks.
      </h1>
      <p className="max-w-[46ch] text-[17px] text-soft">
        When a ring of dead dies shows up at wafer sort, the cause is hiding in a different system: a chamber log, a pad lot, a work order. Kaaran reads the wafer maps, joins the systems, and names the cause with the evidence attached.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <SketchLink href="/case" seed="cta" fill="ink" shadow="mag" className="press inline-flex min-h-12 items-center px-6 font-hand text-[17px] font-semibold text-paper">
          Open the investigation →
        </SketchLink>
        <SketchLink href="/lab" seed="cta2" className="press inline-flex min-h-12 items-center px-5 font-hand text-[16px]">
          Draw a defect
        </SketchLink>
      </div>
      <p className="font-note text-[15px] text-soft">scroll to follow one lot through the fab ↓</p>
    </div>
  );
}

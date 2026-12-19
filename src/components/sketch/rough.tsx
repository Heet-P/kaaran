"use client";

import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";
import rough from "roughjs";
import { annotate } from "rough-notation";
import { useTheme } from "next-themes";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Token names drawn by rough.js. Drawn with sentinel colours, then mapped to CSS vars so both themes work. */
export type Tone = "ink" | "mag" | "sheet" | "wash" | "paper" | "rule" | "soft" | "ok" | "warn" | "none";
const SENTINEL: Record<Exclude<Tone, "none">, string> = {
  ink: "#000001",
  mag: "#000002",
  sheet: "#000003",
  wash: "#000004",
  paper: "#000005",
  rule: "#000006",
  soft: "#000007",
  ok: "#000008",
  warn: "#000009",
};
const BACK = Object.fromEntries(Object.entries(SENTINEL).map(([k, v]) => [v, k]));
export const tone = (t?: Tone) => (!t || t === "none" ? undefined : SENTINEL[t]);

export function themeSvg(root: Element) {
  for (const n of root.querySelectorAll("[stroke],[fill]")) {
    for (const a of ["stroke", "fill"] as const) {
      const v = n.getAttribute(a);
      if (v && BACK[v]) {
        n.removeAttribute(a);
        (n as SVGElement).style[a] = `var(--${BACK[v]})`;
      }
    }
  }
}

export const hashSeed = (s: string) => ([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 9999) + 1;

export type FillStyle = "solid" | "hachure" | "cross-hatch" | "zigzag" | "dots" | "dashed" | "zigzag-line";

export interface RoughBoxProps {
  as?: ElementType;
  shape?: "rect" | "ellipse" | "underline";
  fill?: Tone;
  fillStyle?: FillStyle;
  stroke?: Tone;
  strokeWidth?: number;
  roughness?: number;
  shadow?: Tone;
  seed?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  [key: string]: unknown;
}

/** Any element with a hand-drawn outline behind it. */
export function RoughBox({ as: Tag = "div", shape = "rect", fill, fillStyle = "solid", stroke = "ink", strokeWidth = 1.6, roughness = 1.3, shadow, seed, className, style, children, ...rest }: RoughBoxProps) {
  const host = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const id = useId();
  const s = hashSeed(seed ?? id);

  useLayoutEffect(() => {
    const el = host.current;
    const sv = svg.current;
    if (!el || !sv) return;
    const draw = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      sv.replaceChildren();
      if (!w || !h) return;
      const rc = rough.svg(sv);
      const o = { seed: s, roughness, bowing: 1, stroke: tone(stroke) ?? "none", strokeWidth, fill: tone(fill), fillStyle, hachureGap: 6, fillWeight: 1.3 };
      if (shadow) sv.appendChild(rc.rectangle(6, 6, w - 5, h - 5, { ...o, stroke: tone(shadow), fill: tone(shadow), fillStyle: "hachure", hachureGap: 4, strokeWidth: 1.2 }));
      if (shape === "rect") sv.appendChild(rc.rectangle(1.5, 1.5, w - 4, h - 4, o));
      if (shape === "ellipse") sv.appendChild(rc.ellipse(w / 2, h / 2, w + 4, h + 2, o));
      if (shape === "underline") sv.appendChild(rc.line(0, h - 2, w, h - 3, { ...o, strokeWidth: strokeWidth + 0.6 }));
      themeSvg(sv);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [s, shape, fill, fillStyle, stroke, strokeWidth, roughness, shadow]);

  return (
    <Tag ref={host} className={cn("rough-host", className)} style={style} {...rest}>
      <svg ref={svg} className="rough-bg" aria-hidden />
      {children}
    </Tag>
  );
}

/** Marker annotation (underline, circle, highlight, box) drawn in once. */
export function Mark({ type = "underline", color = "mag", show = true, delay = 0, padding, strokeWidth = 2.5, multiline = true, className, children }: { type?: "underline" | "circle" | "highlight" | "box" | "strike-through" | "crossed-off" | "bracket"; color?: Tone; show?: boolean; delay?: number; padding?: number; strokeWidth?: number; multiline?: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const el = ref.current;
    if (!el || !show) return;
    const probe = document.createElement("span");
    probe.style.color = `var(--${color})`;
    el.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const a = annotate(el, { type, color: c, strokeWidth, padding, multiline, iterations: type === "highlight" ? 1 : 2, animate: !reduce, animationDuration: type === "highlight" ? 700 : 550 });
    const t = setTimeout(() => a.show(), delay);
    return () => {
      clearTimeout(t);
      a.remove();
    };
  }, [type, color, show, delay, padding, strokeWidth, multiline, resolvedTheme]);
  return (
    <span ref={ref} className={className}>
      {children}
    </span>
  );
}

/** Hand-drawn horizontal bar (HTML row with a rough-filled bar). */
export function RoughBar({ value, max, highlight, label, detail, seed }: { value: number; max: number; highlight?: boolean; label: ReactNode; detail?: ReactNode; seed?: string }) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 py-1.5">
      <div className="truncate text-sm">{label}</div>
      <div className="h-5">
        <RoughBox seed={seed} className="h-full" style={{ width: `${w}%` }} fill={highlight ? "mag" : "ink"} stroke={highlight ? "mag" : "ink"} fillStyle={highlight ? "cross-hatch" : "hachure"} strokeWidth={1.3} />
      </div>
      <div className="font-mono text-xs tabular-nums text-soft">{detail}</div>
    </div>
  );
}

/** A link drawn as a hand-made button. */
export function SketchLink({ href, children, ...rest }: Omit<RoughBoxProps, "as"> & { href: string; children?: ReactNode }) {
  return (
    <RoughBox as={Link} href={href} {...rest}>
      {children}
    </RoughBox>
  );
}

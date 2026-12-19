"use client";

import { useLayoutEffect, useRef } from "react";
import rough from "roughjs";
import { themeSvg, tone } from "./rough";

const NS = "http://www.w3.org/2000/svg";

/** Hand-drawn daily trend: plant line in ink, the suspect group in magenta, onset and alarm marked. */
export function TrendChart({
  plant,
  group,
  onsetDay,
  alertDay,
  cursorDay,
  label,
  height = 190,
}: {
  plant: { day: number; rate: number }[];
  group?: { day: number; rate: number }[];
  onsetDay?: number | null;
  alertDay?: number | null;
  cursorDay?: number | null;
  label: (d: number) => string;
  height?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const draw = () => {
      const W = svg.clientWidth;
      const H = height;
      svg.replaceChildren();
      if (!W) return;
      const padL = 44, padR = 12, padT = 14, padB = 30;
      const days = plant.length;
      const max = Math.max(0.005, ...plant.map((p) => p.rate), ...(group ?? []).map((p) => p.rate)) * 1.1;
      const x = (d: number) => padL + (d / Math.max(1, days - 1)) * (W - padL - padR);
      const y = (r: number) => padT + (1 - r / max) * (H - padT - padB);
      const rc = rough.svg(svg);
      const add = (n: SVGElement) => svg.appendChild(n);
      const text = (tx: number, ty: number, s: string, cls: string, anchor = "start") => {
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", String(tx));
        t.setAttribute("y", String(ty));
        t.setAttribute("text-anchor", anchor);
        t.setAttribute("class", cls);
        t.textContent = s;
        svg.appendChild(t);
      };
      add(rc.line(padL, H - padB, W - padR, H - padB, { seed: 3, stroke: tone("ink"), strokeWidth: 1.4, roughness: 0.8 }));
      add(rc.line(padL, padT, padL, H - padB, { seed: 4, stroke: tone("ink"), strokeWidth: 1.4, roughness: 0.8 }));
      for (const f of [0.5, 1]) {
        const v = max * f / 1.1;
        text(padL - 6, y(v) + 4, `${(v * 100).toFixed(1)}%`, "fill-[var(--soft)] font-mono text-[11px]", "end");
      }
      for (let d = 0; d < days; d += 7) text(x(d), H - 10, label(d), "fill-[var(--soft)] font-mono text-[11px]", "middle");
      if (onsetDay != null) {
        add(rc.line(x(onsetDay), padT, x(onsetDay), H - padB, { seed: 9, stroke: tone("ink"), strokeWidth: 1.2, strokeLineDash: [5, 5], roughness: 0.6 }));
        text(x(onsetDay) + 6, padT + 12, "rate changes here", "fill-[var(--ink)] font-[family-name:var(--font-note)] text-[15px]");
      }
      if (alertDay != null) {
        add(rc.circle(x(alertDay), y(group?.[alertDay]?.rate ?? plant[alertDay]?.rate ?? 0), 18, { seed: 11, stroke: tone("mag"), strokeWidth: 2 }));
        text(x(alertDay) + 12, Math.min(H - padB - 8, y(group?.[alertDay]?.rate ?? 0) + 26), "Kaaran flags it", "fill-[var(--magt)] font-[family-name:var(--font-note)] text-[15px]");
      }
      add(rc.linearPath(plant.map((p) => [x(p.day), y(p.rate)]), { seed: 5, stroke: tone("ink"), strokeWidth: 1.6, roughness: 0.9 }));
      if (group) add(rc.linearPath(group.map((p) => [x(p.day), y(p.rate)]), { seed: 6, stroke: tone("mag"), strokeWidth: 2.4, roughness: 0.9 }));
      if (cursorDay != null) add(rc.line(x(cursorDay), padT - 6, x(cursorDay), H - padB, { seed: 12, stroke: tone("mag"), strokeWidth: 2, roughness: 0.4 }));
      themeSvg(svg);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(svg);
    return () => ro.disconnect();
  }, [plant, group, onsetDay, alertDay, cursorDay, label, height]);
  return <svg ref={ref} className="block w-full" style={{ height }} role="img" aria-label="Daily defect rate" />;
}

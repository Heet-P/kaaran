"use client";

import { useLayoutEffect, useRef } from "react";
import rough from "roughjs";
import { useTheme } from "next-themes";
import { themeSvg, tone } from "@/components/sketch/rough";

const NS = "http://www.w3.org/2000/svg";

/** The production line as a doodle: steel → furnace → machining → inspection → a cracked gear, with the thread back to the cause. */
export function LineArt() {
  const ref = useRef<SVGSVGElement>(null);
  const { resolvedTheme } = useTheme();
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    svg.replaceChildren();
    const rc = rough.svg(svg);
    const add = (n: SVGElement) => svg.appendChild(n);
    const o = (x: Record<string, unknown> = {}) => ({ seed: 21, roughness: 1.3, stroke: tone("ink"), strokeWidth: 2, ...x });
    const text = (x: number, y: number, s: string, color: string, size = 20, rot = 0, anchor = "middle") => {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", String(x));
      t.setAttribute("y", String(y));
      t.setAttribute("text-anchor", anchor);
      t.setAttribute("transform", `rotate(${rot} ${x} ${y})`);
      t.style.font = `${size}px var(--font-note), cursive`;
      t.style.fill = `var(--${color})`;
      t.textContent = s;
      svg.appendChild(t);
    };

    // floor
    add(rc.line(10, 380, 890, 382, o({ strokeWidth: 1.6 })));

    // 1. steel bars
    [0, 1, 2].forEach((i) => add(rc.rectangle(40 + i * 6, 300 - i * 26, 130, 22, o({ seed: 30 + i, fill: tone("sheet"), fillStyle: "solid" }))));
    [0, 1, 2].forEach((i) => add(rc.circle(46 + i * 6, 311 - i * 26, 14, o({ seed: 40 + i, strokeWidth: 1.4 }))));
    text(105, 410, "steel lot", "soft", 19);
    text(105, 432, "ERP", "soft", 15);

    // 2. furnace
    add(rc.rectangle(230, 200, 150, 180, o({ seed: 50, fill: tone("sheet"), fillStyle: "solid" })));
    add(rc.path("M262 380 L262 300 A43 43 0 0 1 348 300 L348 380", o({ seed: 51, fill: tone("ink"), fillStyle: "hachure", hachureGap: 7, fillWeight: 1.2 })));
    add(rc.rectangle(276, 165, 26, 36, o({ seed: 52 })));
    add(rc.curve([[289, 160], [280, 140], [296, 125], [286, 105]], o({ seed: 53, strokeWidth: 1.5, stroke: tone("soft") })));
    [[285, 372], [305, 372], [325, 372]].forEach(([x, y], i) => add(rc.curve([[x - 8, y], [x - 4, y - 26], [x + 2, y - 12], [x + 6, y - 34], [x + 10, y]], o({ seed: 60 + i, stroke: tone("mag"), strokeWidth: 2 }))));
    add(rc.circle(355, 230, 26, o({ seed: 55 })));
    add(rc.line(355, 230, 364, 222, o({ seed: 56, strokeWidth: 1.6 })));
    text(305, 410, "furnace F2", "soft", 19);
    text(305, 432, "SCADA", "soft", 15);

    // 3. machine
    add(rc.rectangle(440, 250, 140, 130, o({ seed: 70, fill: tone("sheet"), fillStyle: "solid" })));
    add(rc.rectangle(462, 272, 96, 54, o({ seed: 71, fill: tone("wash"), fillStyle: "solid" })));
    add(rc.line(510, 250, 510, 222, o({ seed: 72, strokeWidth: 3 })));
    add(rc.polygon([[498, 222], [522, 222], [510, 206]], o({ seed: 73 })));
    [470, 490, 510].forEach((x, i) => add(rc.circle(x, 352, 12, o({ seed: 74 + i, strokeWidth: 1.4 }))));
    text(510, 410, "CNC + torque tool", "soft", 19);
    text(510, 432, "MES", "soft", 15);

    // 4. inspection: magnifier over a gear
    const cx = 760, cy = 300, R = 58, r2 = 44, teeth = 14;
    const pts: [number, number][] = [];
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 ? r2 : R;
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      pts.push([cx + Math.cos(a + Math.PI / (teeth * 2)) * rr, cy + Math.sin(a + Math.PI / (teeth * 2)) * rr]);
    }
    add(rc.polygon(pts, o({ seed: 80, fill: tone("sheet"), fillStyle: "solid", strokeWidth: 1.8 })));
    add(rc.circle(cx, cy, 30, o({ seed: 81 })));
    add(rc.linearPath([[cx + 14, cy - 40], [cx + 4, cy - 24], [cx + 12, cy - 12], [cx + 2, cy + 2]], o({ seed: 82, stroke: tone("mag"), strokeWidth: 2.6 })));
    add(rc.circle(cx + 40, cy - 70, 70, o({ seed: 83, strokeWidth: 2.2 })));
    add(rc.line(cx + 64, cy - 46, cx + 100, cy - 10, o({ seed: 84, strokeWidth: 5 })));
    text(760, 410, "cracked gear", "soft", 19);
    text(760, 432, "LIMS", "soft", 15);

    // conveyor arrows
    [[185, 330, 222], [392, 330, 432], [592, 330, 690]].forEach(([x1, y, x2], i) => {
      add(rc.line(x1, y, x2, y, o({ seed: 90 + i, strokeWidth: 1.6, stroke: tone("soft") })));
      add(rc.linearPath([[x2 - 10, y - 7], [x2, y], [x2 - 10, y + 7]], o({ seed: 95 + i, strokeWidth: 1.6, stroke: tone("soft") })));
    });

    // the thread: from the crack back to the furnace thermometer
    const thread = rc.curve([[cx + 2, cy - 44], [690, 120], [520, 80], [400, 140], [362, 214]], o({ seed: 99, stroke: tone("mag"), strokeWidth: 2.8, roughness: 1 }));
    thread.classList.add("thread-draw");
    thread.style.setProperty("--len", "900");
    add(thread);
    add(rc.circle(355, 230, 40, o({ seed: 100, stroke: tone("mag"), strokeWidth: 2.4 })));
    text(560, 70, "कारण: the thermocouple swap on 20 Nov", "magt", 21, -3);
    themeSvg(svg);
  }, [resolvedTheme]);
  return <svg ref={ref} viewBox="0 0 900 450" className="h-auto w-full" role="img" aria-label="A production line drawn by hand: steel lot, furnace, machine, inspection, and a cracked gear, with a magenta thread tracing the crack back to the furnace." />;
}

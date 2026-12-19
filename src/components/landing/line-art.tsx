"use client";

import { useLayoutEffect, useRef } from "react";
import rough from "roughjs";
import { useTheme } from "next-themes";
import { themeSvg, tone } from "@/components/sketch/rough";

const NS = "http://www.w3.org/2000/svg";

/** The wafer line as a doodle: scanner → etch → CMP → wafer sort, with the thread from an edge ring back to the etch focus ring. */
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

    // 1. litho scanner: a tall box with a light beam through a lens onto the wafer
    add(rc.rectangle(40, 190, 130, 190, o({ seed: 30, fill: tone("sheet"), fillStyle: "solid" })));
    add(rc.ellipse(105, 250, 70, 18, o({ seed: 31, strokeWidth: 1.6 })));
    add(rc.polygon([[85, 258], [125, 258], [112, 330], [98, 330]], o({ seed: 32, fill: tone("wash"), fillStyle: "solid", strokeWidth: 1.4 })));
    add(rc.ellipse(105, 338, 64, 12, o({ seed: 33, strokeWidth: 1.6 })));
    text(105, 410, "scanner", "soft", 19);
    text(105, 432, "MES", "soft", 15);

    // 2. etch chamber: rounded chamber, plasma glow, focus ring round the wafer
    add(rc.path("M220 380 L220 250 Q220 200 270 200 L340 200 Q390 200 390 250 L390 380", o({ seed: 50, fill: tone("sheet"), fillStyle: "solid" })));
    [[262, 300], [305, 292], [348, 300]].forEach(([x, y], i) => add(rc.curve([[x - 16, y], [x - 8, y - 22], [x, y - 6], [x + 8, y - 28], [x + 16, y]], o({ seed: 60 + i, stroke: tone("mag"), strokeWidth: 2 }))));
    add(rc.ellipse(305, 330, 120, 26, o({ seed: 52, strokeWidth: 2.2 })));
    add(rc.ellipse(305, 330, 84, 16, o({ seed: 53, fill: tone("paper"), fillStyle: "solid", strokeWidth: 1.4 })));
    add(rc.rectangle(292, 176, 26, 26, o({ seed: 54 })));
    text(305, 410, "etch chamber", "soft", 19);
    text(305, 432, "FDC", "soft", 15);

    // 3. CMP polisher: platen with a carrier head
    add(rc.rectangle(440, 300, 150, 80, o({ seed: 70, fill: tone("sheet"), fillStyle: "solid" })));
    add(rc.ellipse(515, 300, 140, 34, o({ seed: 71, fill: tone("wash"), fillStyle: "solid", strokeWidth: 1.8 })));
    add(rc.ellipse(545, 294, 40, 12, o({ seed: 72, fill: tone("sheet"), fillStyle: "solid" })));
    add(rc.line(545, 294, 545, 236, o({ seed: 73, strokeWidth: 3 })));
    add(rc.line(545, 236, 480, 236, o({ seed: 74, strokeWidth: 3 })));
    add(rc.curve([[492, 304], [505, 296], [520, 306]], o({ seed: 75, stroke: tone("soft"), strokeWidth: 1.2 })));
    text(515, 410, "CMP polisher", "soft", 19);
    text(515, 432, "MES", "soft", 15);

    // 4. wafer sort: a wafer of dies, failing ones in a ring near the edge, under a magnifier
    const cx = 760, cy = 300, R = 64, d = 11;
    add(rc.circle(cx, cy, R * 2, o({ seed: 80, fill: tone("sheet"), fillStyle: "solid", strokeWidth: 1.8 })));
    for (let gy = -R; gy <= R; gy += d)
      for (let gx = -R; gx <= R; gx += d) {
        const rr = Math.hypot(gx + d / 2, gy + d / 2);
        if (rr > R - 7) continue;
        const fail = rr > R - 22 && Math.abs(gx * 7 + gy * 3) % 5 !== 0;
        add(rc.rectangle(cx + gx + 1, cy + gy + 1, d - 2, d - 2, o({ seed: 200 + gx * 3 + gy, roughness: 0.6, strokeWidth: fail ? 1.4 : 0.8, stroke: tone(fail ? "mag" : "rule"), fill: fail ? tone("mag") : undefined, fillStyle: "solid" })));
      }
    add(rc.circle(cx + 46, cy - 62, 66, o({ seed: 83, strokeWidth: 2.2 })));
    add(rc.line(cx + 68, cy - 40, cx + 102, cy - 6, o({ seed: 84, strokeWidth: 5 })));
    text(760, 410, "wafer sort: Edge-Ring", "soft", 19);
    text(760, 432, "SORT", "soft", 15);

    // conveyor arrows
    [[180, 345, 212], [398, 345, 432], [600, 345, 682]].forEach(([x1, y, x2], i) => {
      add(rc.line(x1, y, x2, y, o({ seed: 90 + i, strokeWidth: 1.6, stroke: tone("soft") })));
      add(rc.linearPath([[x2 - 10, y - 7], [x2, y], [x2 - 10, y + 7]], o({ seed: 95 + i, strokeWidth: 1.6, stroke: tone("soft") })));
    });

    // the thread: from the ring of failing dies back to the etch chamber's focus ring
    const thread = rc.curve([[cx - 40, cy - 46], [660, 140], [520, 110], [410, 170], [366, 322]], o({ seed: 99, stroke: tone("mag"), strokeWidth: 2.8, roughness: 1 }));
    thread.classList.add("thread-draw");
    thread.style.setProperty("--len", "900");
    add(thread);
    add(rc.ellipse(305, 330, 150, 46, o({ seed: 100, stroke: tone("mag"), strokeWidth: 2.4 })));
    text(560, 92, "कारण: focus ring past its maintenance", "magt", 21, -3);
    themeSvg(svg);
  }, [resolvedTheme]);
  return <svg ref={ref} viewBox="0 0 900 450" className="h-auto w-full" role="img" aria-label="A wafer line drawn by hand: litho scanner, etch chamber, CMP polisher and wafer sort. A magenta thread traces a ring of failing dies back to the focus ring in the etch chamber." />;
}

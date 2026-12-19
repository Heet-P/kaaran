"use client";

import { RoughBox } from "@/components/sketch/rough";
import { WaferMap } from "@/components/wafer/wafer-map";
import { useOpenRecords } from "./records";
import { demo, pct, pool, prettyDay } from "@/lib/fab/demo";
import type { Finding } from "@/lib/fab/engine";
import type { Pattern } from "@/lib/fab/types";
import { cn } from "@/lib/utils";

const byKey = new Map(demo.joined.lots.map((l) => [l.key, l]));

/** The real wafers behind a finding: its worst lots, every wafer drawn. */
export function LotStrip({ finding, pattern }: { finding: Finding; pattern: Pattern }) {
  const open = useOpenRecords();
  const lots = finding.factor.keys
    .map((k) => byKey.get(k)!)
    .sort((a, b) => b.defects[pattern] - a.defects[pattern])
    .slice(0, 4);
  return (
    <section className="mt-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[22px]">The wafers behind it</h2>
        <p className="font-note text-[15px] text-soft">
          real WM-811K maps · ringed = the classifier called it {pattern} · click a lot for its records
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {lots.map((l) => (
          <RoughBox
            key={l.key}
            as="button"
            type="button"
            seed={`lot-${l.key}`}
            fill="sheet"
            className="press p-3 text-left"
            onClick={() => open([...l.refs.filter((r) => r.system !== "SORT"), ...l.refs.filter((r) => r.system === "SORT")], `Lot ${l.lot}`)}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-hand text-[16px] font-semibold">{l.lot}</span>
              <span className="font-mono text-[11.5px] text-soft">{prettyDay(l.day)}</span>
            </div>
            <div className="mb-2 font-mono text-[11.5px] text-soft">
              {l.etch} · {l.rf_hours} RF h · {l.cmp} · {l.pad}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {l.wafers.map((w, i) => {
                const hit = pool[w]?.cls === pattern;
                return (
                  <div key={i} className={cn("rounded-full p-[2px]", hit && "ring-2 ring-mag")}>
                    <WaferMap index={w} label={`${l.lot} wafer ${i + 1}: ${pool[w]?.cls}`} />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 text-[13px]">
              <b className="font-hand text-[16px]">{l.defects[pattern]}</b> of 25 wafers {pattern} · lot yield {pct(l.yield, 0)}
            </div>
          </RoughBox>
        ))}
      </div>
    </section>
  );
}

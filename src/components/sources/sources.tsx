"use client";

import { RoughBox, Mark } from "@/components/sketch/rough";
import { WaferMap } from "@/components/wafer/wafer-map";
import { demo } from "@/lib/fab/demo";
import { RF_LIMIT } from "@/lib/fab/engine";
import { lotKey } from "@/lib/fab/join";
import type { SystemName } from "@/lib/fab/types";

const ex = demo.scenario.exports;
const stats = demo.joined.stats;
const b = demo.joined.lots.filter((x) => (x.rf_hours ?? 0) > RF_LIMIT).sort((p, q) => q.defects["Edge-Ring"] - p.defects["Edge-Ring"])[0] ?? demo.joined.lots[60];
const steps = ex.mes.filter((m) => lotKey(m.lot) === b.key);
const etchRun = ex.fdc.find((r) => r.rf_hours != null && r.lots.some((l) => lotKey(l) === b.key))!;
const wafer = ex.sort.find((w) => lotKey(w.wafer_id) === b.key && w.pattern === "Edge-Ring") ?? ex.sort.find((w) => lotKey(w.wafer_id) === b.key)!;
const etchStep = steps.find((s) => s.step === "ETCH")!;

const ROSETTA: { thing: string; forms: { system: SystemName; value: string }[]; key: string }[] = [
  {
    thing: "The lot",
    forms: [
      { system: "MES", value: b.lot },
      { system: "FDC", value: etchRun.lots[0] },
      { system: "SORT", value: wafer.wafer_id },
    ],
    key: String(b.key),
  },
  { thing: "The etch run", forms: [{ system: "FDC", value: etchRun.run }, { system: "MES", value: `${etchStep.tool} · ${etchStep.chamber}` }], key: b.etch },
  { thing: "The time", forms: [{ system: "MES", value: `${etchStep.track_in} (IST, dd-mm-yyyy)` }, { system: "FDC", value: `${etchRun.run.split("_").slice(1).join(" ")} (yyyymmdd hhmm)` }], key: "one IST timeline" },
];

const SYSTEMS: { name: SystemName; owner: string; what: string; rows: Record<string, unknown>[] }[] = [
  { name: "MES", owner: "Manufacturing", what: "Lot routing: which scanner, etch chamber, polisher, pad and slurry lot each lot used, by shift", rows: ex.mes.slice(0, 4) as unknown as Record<string, unknown>[] },
  { name: "FDC", owner: "Equipment engineering", what: "Tool counters per run: RF hours on the etch kit, hours on the CMP pad", rows: ex.fdc.slice(0, 4).map(({ lots, ...r }) => ({ ...r, lots: lots.join(" ") })) },
  { name: "SORT", owner: "Test", what: "One row per wafer: the classifier's pattern call on the real wafer map, its confidence, die yield", rows: ex.sort.slice(0, 4).map(({ map, ...r }) => ({ ...r, map })) as unknown as Record<string, unknown>[] },
  { name: "CMMS", owner: "Maintenance", what: "Free-text work orders, tagged by asset", rows: ex.cmms.slice(0, 4) as unknown as Record<string, unknown>[] },
];

const PROVENANCE: { what: string; status: "real" | "ours" | "simulated"; note: string }[] = [
  { what: "Wafer maps", status: "real", note: "WM-811K, 811,457 maps from a production fab (Wu et al., 2015). Only test-split and unlabeled wafers appear here." },
  { what: "Pattern on each wafer", status: "ours", note: "Our CNN, trained on the WM-811K training split and scored on the held-out test split. See Benchmark." },
  { what: "Process sensors", status: "real", note: "UCI SECOM, 1,567 wafers × 590 sensors with pass/fail. Used for sensor drift on the before-metrology page." },
  { what: "CMP removal rate", status: "real", note: "PHM 2016 Data Challenge polisher data, 2,002 wafers. Used for the virtual-metrology model." },
  { what: "Lot routing, tool counters, work orders", status: "simulated", note: "WM-811K does not publish which tools a lot ran through. The routing and maintenance log are simulated, faults are planted in them, and Kaaran is scored on finding them." },
];

export function Sources() {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] pb-20">
      <section className="pt-4">
        <p className="font-note text-[16px] text-magt">data sources · real wafer maps, simulated fab routing</p>
        <h1 className="mt-1 max-w-[22ch] text-[clamp(30px,4vw,48px)]">
          Four systems, and <Mark type="underline" strokeWidth={3} delay={300}>none of them agree</Mark> on what to call a lot.
        </h1>
        <p className="mt-3 max-w-[64ch] text-[16.5px] text-soft">
          This is why yield excursions take days to trace. Kaaran reads each system as it is, normalises the IDs and clocks, and joins them into one genealogy per lot. Here is one lot, <b className="text-ink">{b.lot}</b>, in every system that knows about it.
        </p>
      </section>

      <RoughBox seed="rosetta" fill="sheet" className="mt-8 p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_200px]">
          <div className="grid gap-5">
            {ROSETTA.map((r) => (
              <div key={r.thing} className="grid gap-3 md:grid-cols-[8rem_minmax(0,1fr)_auto_minmax(0,10rem)] md:items-center">
                <div className="font-hand text-[18px] font-bold">{r.thing}</div>
                <div className="flex flex-wrap gap-2">
                  {r.forms.map((f) => (
                    <RoughBox key={f.system + f.value} seed={f.system + f.value} className="px-3 py-1.5">
                      <span className="mr-2 font-note text-[14px] text-soft">{f.system}</span>
                      <span className="font-mono text-[13px]">{f.value}</span>
                    </RoughBox>
                  ))}
                </div>
                <div className="hidden font-note text-[22px] text-magt md:block">→</div>
                <RoughBox seed={`key-${r.thing}`} fill="wash" stroke="mag" className="px-3 py-1.5">
                  <span className="mr-2 font-note text-[14px] text-magt">Kaaran</span>
                  <span className="font-mono text-[13px]">{r.key}</span>
                </RoughBox>
              </div>
            ))}
          </div>
          <figure className="mx-auto grid w-[180px] gap-1.5">
            <WaferMap index={wafer.map} label={`wafer ${wafer.wafer_id}`} />
            <figcaption className="text-center font-mono text-[11.5px] text-soft">
              {wafer.wafer_id} · {wafer.pattern} {Math.round(wafer.confidence * 100)}%
              <br />real map from WM-811K {wafer.source}
            </figcaption>
          </figure>
        </div>
      </RoughBox>

      <section className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          { k: "Lots linked end to end", v: stats.linked.toLocaleString("en-IN") },
          { k: "Rows read across systems", v: stats.systems.reduce((a, s) => a + s.rows, 0).toLocaleString("en-IN") },
          { k: "Records that didn't fit", v: String(stats.orphans.length) },
        ].map((x) => (
          <RoughBox key={x.k} seed={`s-${x.k}`} fill="sheet" className="px-4 py-3">
            <div className="text-[13px] text-soft">{x.k}</div>
            <div className="font-hand text-[32px] font-bold leading-tight tabular-nums">{x.v}</div>
          </RoughBox>
        ))}
      </section>

      <RoughBox seed="orphans" className="mt-5 p-5">
        <h2 className="text-[20px]">Records that didn&apos;t fit, and what Kaaran did</h2>
        <ul className="mt-2 grid gap-1.5 text-[14.5px]">
          {stats.orphans.map((o) => (
            <li key={o.system + o.id} className="flex flex-wrap gap-x-2">
              <span className="font-mono text-[13px] text-magt">{o.system} {o.id}</span>
              <span className="text-soft">{o.reason}: kept out of the statistics and listed here, not guessed.</span>
            </li>
          ))}
        </ul>
      </RoughBox>

      <RoughBox seed="provenance" fill="sheet" className="mt-8 p-5 sm:p-6">
        <h2 className="text-[22px]">What is real, and what is simulated</h2>
        <ul className="mt-3 grid gap-3">
          {PROVENANCE.map((p) => (
            <li key={p.what} className="grid gap-1 sm:grid-cols-[12rem_6rem_minmax(0,1fr)] sm:gap-4">
              <span className="font-hand text-[16px] font-semibold">{p.what}</span>
              <span className={p.status === "simulated" ? "font-mono text-[12.5px] text-soft" : "font-mono text-[12.5px] font-semibold text-magt"}>{p.status === "ours" ? "our model" : p.status}</span>
              <span className="text-[14.5px] text-soft">{p.note}</span>
            </li>
          ))}
        </ul>
      </RoughBox>

      <section className="mt-10 grid gap-6 md:grid-cols-2">
        {SYSTEMS.map((s) => (
          <RoughBox key={s.name} seed={`sys-${s.name}`} fill="sheet" className="min-w-0 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[22px]">{s.name}</h2>
              <span className="font-note text-[15px] text-soft">owned by {s.owner} · {stats.systems.find((x) => x.name === s.name)?.rows.toLocaleString("en-IN")} rows</span>
            </div>
            <p className="text-[14.5px] text-soft">{s.what}</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse font-mono text-[12px]">
                <thead>
                  <tr>
                    {Object.keys(s.rows[0] ?? {}).map((k) => (
                      <th key={k} className="whitespace-nowrap border-b border-dashed border-rule px-2 py-1.5 text-left font-medium text-soft">{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r, i) => (
                    <tr key={i}>
                      {Object.values(r).map((v, j) => (
                        <td key={j} className="whitespace-nowrap border-b border-dashed border-rule/60 px-2 py-1.5">{v == null ? "—" : typeof v === "number" && !Number.isInteger(v) ? v.toFixed(2) : String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </RoughBox>
        ))}
      </section>
    </div>
  );
}

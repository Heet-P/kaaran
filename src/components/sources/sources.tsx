"use client";

import { RoughBox, Mark } from "@/components/sketch/rough";
import { demo } from "@/lib/kaaran/demo";
import { batchKey, lotKey, runKey } from "@/lib/kaaran/join";
import type { SystemName } from "@/lib/kaaran/types";

const ex = demo.scenario.exports;
const stats = demo.joined.stats;
const b = demo.joined.batches.find((x) => x.carb_avg != null && x.carb_avg < 920) ?? demo.joined.batches[60];
const mes = ex.mes.find((m) => batchKey(m.batch) === b.key)!;
const run = ex.scada.find((r) => runKey(r.run) === runKey(b.run ?? ""))!;
const lot = ex.erp.find((l) => lotKey(l.lot) === lotKey(b.lot ?? ""))!;
const qc = ex.lims.find((q) => q.batch_no === b.key)!;

const ROSETTA: { thing: string; forms: { system: SystemName; value: string }[]; key: string }[] = [
  {
    thing: "The batch",
    forms: [
      { system: "MES", value: mes.batch },
      { system: "SCADA", value: run.loads.find((l) => batchKey(l) === b.key) ?? "" },
      { system: "LIMS", value: `${qc.sample_ref} · batch_no ${qc.batch_no}` },
    ],
    key: String(b.key),
  },
  { thing: "The steel lot", forms: [{ system: "ERP", value: lot.lot }, { system: "MES", value: mes.material }], key: lotKey(lot.lot) },
  { thing: "The furnace run", forms: [{ system: "SCADA", value: run.run }, { system: "MES", value: mes.furnace_run }], key: runKey(run.run) },
  { thing: "The time", forms: [{ system: "SCADA", value: `${run.start} (epoch seconds, UTC)` }, { system: "MES", value: `${mes.start} (IST, dd-mm-yyyy)` }], key: "one IST timeline" },
];

const SYSTEMS: { name: SystemName; owner: string; what: string; rows: Record<string, unknown>[] }[] = [
  { name: "ERP", owner: "Stores", what: "Steel bar lots from three suppliers, with mill chemistry", rows: ex.erp.slice(0, 3) as unknown as Record<string, unknown>[] },
  { name: "SCADA", owner: "Heat-treatment shop", what: "Every carburise–quench–temper run, logged by the furnace PLC", rows: ex.scada.slice(0, 3).map(({ loads, ...r }) => ({ ...r, loads: loads.join(" ") })) },
  { name: "MES", owner: "Machine shop", what: "Machining batches: line, machine, torque tool, shift", rows: ex.mes.slice(0, 3) as unknown as Record<string, unknown>[] },
  { name: "LIMS", owner: "Quality lab", what: "Final inspection counts per defect type and hardness", rows: ex.lims.slice(0, 3) as unknown as Record<string, unknown>[] },
  { name: "CMMS", owner: "Maintenance", what: "Free-text maintenance log, tagged by asset", rows: ex.cmms.slice(0, 3) as unknown as Record<string, unknown>[] },
];

export function Sources() {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] pb-20">
      <section className="pt-4">
        <p className="font-note text-[16px] text-magt">data sources · synthetic plant, generated from a fixed seed</p>
        <h1 className="mt-1 max-w-[22ch] text-[clamp(30px,4vw,48px)]">
          Five systems, and <Mark type="underline" strokeWidth={3} delay={300}>none of them agree</Mark> on what to call a gear.
        </h1>
        <p className="mt-3 max-w-[64ch] text-[16.5px] text-soft">
          This is why defects are hard to trace. Kaaran reads each system as it is, normalises the IDs and clocks, and joins them into one genealogy per batch. Here is one batch, <b className="text-ink">{mes.batch}</b>, in every system that knows about it.
        </p>
      </section>

      <RoughBox seed="rosetta" fill="sheet" className="mt-8 p-5 sm:p-6">
        <div className="grid gap-5">
          {ROSETTA.map((r) => (
            <div key={r.thing} className="grid gap-3 md:grid-cols-[9rem_minmax(0,1fr)_auto_minmax(0,12rem)] md:items-center">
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
      </RoughBox>

      <section className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          { k: "Batches linked end to end", v: stats.linked.toLocaleString("en-IN") },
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
              <span className="text-soft">{o.reason}</span>
            </li>
          ))}
        </ul>
      </RoughBox>

      <section className="mt-10 grid gap-6 md:grid-cols-2">
        {SYSTEMS.map((s) => (
          <RoughBox key={s.name} seed={`sys-${s.name}`} fill="sheet" className="min-w-0 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[22px]">{s.name}</h2>
              <span className="font-note text-[15px] text-soft">owned by {s.owner} · {stats.systems.find((x) => x.name === s.name)?.rows} rows</span>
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
                        <td key={j} className="whitespace-nowrap border-b border-dashed border-rule/60 px-2 py-1.5">{String(v)}</td>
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

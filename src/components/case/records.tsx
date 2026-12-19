"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { recordFor } from "@/lib/fab/demo";
import type { SourceRef, SystemName } from "@/lib/fab/types";
import { RoughBox } from "@/components/sketch/rough";
import { WaferMap } from "@/components/wafer/wafer-map";

const SYSTEM_NAME: Record<SystemName, string> = {
  MES: "MES · lot routing",
  FDC: "FDC · equipment counters",
  SORT: "Wafer sort · per-wafer result",
  CMMS: "CMMS · maintenance work orders",
};

const Ctx = createContext<(refs: SourceRef[], title?: string) => void>(() => {});
export const useOpenRecords = () => useContext(Ctx);

const show = (v: unknown) => (v == null ? "—" : typeof v === "number" && !Number.isInteger(v) ? v.toFixed(2) : String(v));

function Row({ row }: { row: Record<string, unknown> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono text-[12.5px]">
      {Object.entries(row).map(([k, v]) =>
        Array.isArray(v) && typeof v[0] === "object" ? null : (
          <div key={k} className="contents">
            <dt className="text-soft">{k}</dt>
            <dd className="break-words">{Array.isArray(v) ? v.join(", ") : show(v)}</dd>
          </div>
        ),
      )}
    </dl>
  );
}

function Route({ steps }: { steps: Record<string, unknown>[] }) {
  const cols = ["step", "tool", "chamber", "consumable", "shift", "operator", "track_in"];
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full font-mono text-[11.5px]">
        <thead>
          <tr className="text-left text-soft">
            {cols.map((c) => (
              <th key={c} className="pr-3 font-normal">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) => (
            <tr key={i} className="align-top">
              {cols.map((c) => (
                <td key={c} className="whitespace-nowrap pr-3">{show(s[c])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every citation opens the raw rows, exactly as each system stores them. */
export function RecordsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ refs: SourceRef[]; title: string } | null>(null);
  const sort = state?.refs.filter((r) => r.system === "SORT") ?? [];
  const rest = state?.refs.filter((r) => r.system !== "SORT") ?? [];
  return (
    <Ctx.Provider value={(refs, title) => setState({ refs, title: title ?? "Source records" })}>
      {children}
      <Sheet open={!!state} onOpenChange={(o) => !o && setState(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-paper sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="font-hand text-xl">{state?.title}</SheetTitle>
            <SheetDescription>The rows behind this claim, unedited, from the system that owns them.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-5 px-4 pb-8">
            {sort.length > 0 && (
              <RoughBox seed="sort-maps" fill="sheet" className="p-4">
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <span className="font-hand text-[15px] font-semibold">{SYSTEM_NAME.SORT}</span>
                  <span className="font-mono text-xs text-soft">{sort.length} wafer{sort.length > 1 ? "s" : ""} · real WM-811K maps</span>
                </div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {sort.map((r) => {
                    const w = recordFor(r) as { map: number; pattern: string; confidence: number; label: string | null } | null;
                    if (!w) return null;
                    return (
                      <figure key={r.id} className="grid gap-1">
                        <WaferMap index={w.map} label={`${r.id}: ${w.pattern}`} />
                        <figcaption className="font-mono text-[10.5px] leading-tight">
                          <span className="text-magt">{r.id}</span>
                          <br />
                          {w.pattern} {Math.round(w.confidence * 100)}%
                          {w.label && w.label !== w.pattern && <span className="text-soft"> · dataset says {w.label}</span>}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              </RoughBox>
            )}
            {rest.map((r, i) => {
              const row = recordFor(r);
              return (
                <RoughBox key={`${r.system}-${r.id}-${i}`} seed={`${r.system}${r.id}`} fill="sheet" className="p-4">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="font-hand text-[15px] font-semibold">{SYSTEM_NAME[r.system]}</span>
                    <span className="font-mono text-xs text-magt">{r.id}</span>
                  </div>
                  {row ? (
                    <>
                      <Row row={row} />
                      {Array.isArray(row.route) && <Route steps={row.route as Record<string, unknown>[]} />}
                    </>
                  ) : (
                    <p className="text-sm text-soft">Record not found.</p>
                  )}
                </RoughBox>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </Ctx.Provider>
  );
}

export function SourceChip({ refs, label, title }: { refs: SourceRef[]; label?: string; title?: string }) {
  const open = useOpenRecords();
  if (!refs.length) return null;
  return (
    <button type="button" onClick={() => open(refs, title)} className="inline-flex items-center gap-1 rounded border border-dashed border-soft/60 px-1.5 py-0.5 font-mono text-[11.5px] text-soft hover:border-mag hover:text-magt">
      {label ?? `${refs[0].system} ${refs[0].id}${refs.length > 1 ? ` +${refs.length - 1}` : ""}`}
    </button>
  );
}

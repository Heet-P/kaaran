"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { recordFor } from "@/lib/kaaran/demo";
import type { SourceRef, SystemName } from "@/lib/kaaran/types";
import { RoughBox } from "@/components/sketch/rough";

const SYSTEM_NAME: Record<SystemName, string> = {
  ERP: "ERP · raw-material lots",
  SCADA: "Furnace SCADA · heat-treatment runs",
  MES: "MES · machining batches",
  LIMS: "LIMS · final inspection",
  CMMS: "CMMS · maintenance log",
};

const Ctx = createContext<(refs: SourceRef[], title?: string) => void>(() => {});
export const useOpenRecords = () => useContext(Ctx);

/** Every citation opens the raw rows, exactly as each system stores them. */
export function RecordsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ refs: SourceRef[]; title: string } | null>(null);
  return (
    <Ctx.Provider value={(refs, title) => setState({ refs, title: title ?? "Source records" })}>
      {children}
      <Sheet open={!!state} onOpenChange={(o) => !o && setState(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-paper sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="font-hand text-xl">{state?.title}</SheetTitle>
            <SheetDescription>The rows behind this claim, unedited, from the system that owns them.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-5 px-4 pb-8">
            {state?.refs.map((r, i) => {
              const row = recordFor(r);
              return (
                <RoughBox key={`${r.system}-${r.id}-${i}`} seed={`${r.system}${r.id}`} fill="sheet" className="p-4">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="font-hand text-[15px] font-semibold">{SYSTEM_NAME[r.system]}</span>
                    <span className="font-mono text-xs text-magt">{r.id}</span>
                  </div>
                  {row ? (
                    <dl className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono text-[12.5px]">
                      {Object.entries(row).map(([k, v]) => (
                        <div key={k} className="contents">
                          <dt className="text-soft">{k}</dt>
                          <dd className="break-words">{Array.isArray(v) ? v.join(", ") : String(v)}</dd>
                        </div>
                      ))}
                    </dl>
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

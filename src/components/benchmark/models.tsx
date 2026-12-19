"use client";

import { RoughBox, RoughBar } from "@/components/sketch/rough";
import metrics from "@/data/metrics.json";

type WaferReport = { n: number; macro_f1: number; accuracy: number; per_class_f1: Record<string, number>; confusion: number[][]; classes: string[]; params: number; tta: string };
type SensorReport = { test: Record<string, { test_auc: number; recall_at_10pct_false_alarms: number }>; chosen: string; split: { train: number; test: number } };
type CmpReport = { wafers: number; test_mae: number; baseline_mae_median: number; coverage_90: number; coverage_range: number[]; median_width: number; abstain_rate: number; mae_when_answering: number };

const m = metrics as unknown as { wafer: WaferReport | null; sensors: SensorReport | null; cmp: CmpReport | null };
const NAME: Record<string, string> = { robust_drift: "Robust drift score", isolation_forest: "Isolation forest", logistic_l1: "Sparse logistic regression" };

function Confusion({ r }: { r: WaferReport }) {
  const max = Math.max(...r.confusion.flat());
  const short = (c: string) => (c === "Near-full" ? "N-full" : c === "Edge-Ring" ? "E-Ring" : c === "Edge-Loc" ? "E-Loc" : c);
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-[3px] font-mono text-[10.5px]">
        <thead>
          <tr>
            <th className="pr-1 text-right font-normal text-soft">true ↓ / called →</th>
            {r.classes.map((c) => (
              <th key={c} className="w-11 font-normal text-soft">{short(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.confusion.map((row, i) => {
            const total = row.reduce((a, b) => a + b, 0) || 1;
            return (
              <tr key={i}>
                <th className="pr-1 text-right font-normal text-soft">{short(r.classes[i])}</th>
                {row.map((v, j) => {
                  const share = v / total;
                  return (
                    <td
                      key={j}
                      title={`${r.classes[i]} called ${r.classes[j]}: ${v}`}
                      className="h-8 w-11 rounded text-center tabular-nums"
                      style={{ background: i === j ? `color-mix(in oklab, var(--mag) ${Math.round(15 + share * 70)}%, transparent)` : v ? `color-mix(in oklab, var(--ink) ${Math.round(Math.min(40, 6 + (v / max) * 400))}%, transparent)` : undefined, color: i === j && share > 0.5 ? "var(--paper)" : undefined }}
                    >
                      {v || ""}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ModelReport() {
  const w = m.wafer;
  const s = m.sensors;
  const c = m.cmp;
  return (
    <section className="mt-14">
      <p className="font-note text-[16px] text-magt">the models underneath · scored on data they never saw</p>
      <h2 className="mt-1 text-[clamp(26px,3vw,36px)]">How good are the parts?</h2>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <RoughBox seed="m-wafer" fill="sheet" className="min-w-0 p-5">
          <h3 className="text-[20px]">Wafer-map classifier</h3>
          {w ? (
            <>
              <p className="text-[14px] text-soft">
                A {Math.round(w.params / 1000)}k-parameter residual CNN trained on the WM-811K training split, scored on the {w.n.toLocaleString("en-IN")}-wafer held-out test split, averaging {w.tta}.
              </p>
              <div className="mt-3 flex flex-wrap gap-6">
                <div>
                  <div className="text-[13px] text-soft">Macro F1 (all 9 classes weigh the same)</div>
                  <div className="font-hand text-[34px] font-bold text-magt tabular-nums">{w.macro_f1.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[13px] text-soft">Accuracy</div>
                  <div className="font-hand text-[34px] font-bold tabular-nums">{(w.accuracy * 100).toFixed(1)}%</div>
                </div>
              </div>
              <div className="mt-3">
                <Confusion r={w} />
              </div>
            </>
          ) : (
            <p className="mt-2 text-[14px] text-soft">Training report not generated yet.</p>
          )}
        </RoughBox>
        <div className="grid min-w-0 content-start gap-6">
          {s && (
            <RoughBox seed="m-sensors" fill="sheet" className="p-5">
              <h3 className="text-[20px]">Process sensors (SECOM)</h3>
              <p className="text-[14px] text-soft">Trained on the first {s.split.train} wafers, tested on the next {s.split.test}, in time order. Area under the ROC curve on those later wafers:</p>
              <div className="mt-2">
                {Object.entries(s.test).map(([k, v]) => (
                  <RoughBar key={k} seed={`s-${k}`} value={v.test_auc} max={1} highlight={k === s.chosen} label={NAME[k] ?? k} detail={v.test_auc.toFixed(2)} />
                ))}
              </div>
              <p className="mt-2 text-[13px] text-soft">
                0.5 is a coin toss. SECOM sensors alone barely predict failure on future wafers, so Kaaran treats sensor drift as supporting evidence, never as the verdict.
              </p>
            </RoughBox>
          )}
          {c && (
            <RoughBox seed="m-cmp" fill="sheet" className="p-5">
              <h3 className="text-[20px]">CMP virtual metrology</h3>
              <p className="text-[14px] text-soft">Removal rate predicted from polisher signals before metrology, with a 90% interval. Averaged over 10 splits by wafer.</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
                <dt className="text-soft">Mean error</dt>
                <dd className="font-mono tabular-nums">{c.test_mae} <span className="text-soft">(guessing the median: {c.baseline_mae_median})</span></dd>
                <dt className="text-soft">Interval holds the truth</dt>
                <dd className="font-mono tabular-nums">{(c.coverage_90 * 100).toFixed(1)}% <span className="text-soft">(target 90)</span></dd>
                <dt className="text-soft">Says &ldquo;not sure&rdquo;</dt>
                <dd className="font-mono tabular-nums">{(c.abstain_rate * 100).toFixed(0)}% of wafers</dd>
                <dt className="text-soft">Error when it answers</dt>
                <dd className="font-mono tabular-nums">{c.mae_when_answering}</dd>
              </dl>
            </RoughBox>
          )}
        </div>
      </div>
    </section>
  );
}

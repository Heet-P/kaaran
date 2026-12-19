// Virtual metrology in the browser: walk the exported gradient-boosted trees.
export interface Trees {
  init: number;
  lr: number;
  trees: { f: number[]; t: number[]; l: number[]; r: number[]; v: number[] }[];
}
export interface CmpModel {
  features: string[];
  mu: Trees;
  sigma: Trees;
  q: number;
  max_width: number;
  importance: [string, number][];
  samples: { id: string; stage: string; x: number[]; y: number }[];
}

export function predictTrees(m: Trees, x: number[]) {
  let s = m.init;
  for (const t of m.trees) {
    let n = 0;
    while (t.l[n] !== -1) n = x[t.f[n]] <= t.t[n] ? t.l[n] : t.r[n];
    s += m.lr * t.v[n];
  }
  return s;
}

export type VmCall = "trust" | "measure";

/** Removal-rate prediction with a split-conformal 90% interval. Too wide an interval: send the wafer to metrology. */
export function vm(m: CmpModel, x: number[]) {
  const mu = predictTrees(m.mu, x);
  const sigma = Math.exp(predictTrees(m.sigma, x));
  const half = m.q * sigma;
  const call: VmCall = 2 * half > m.max_width ? "measure" : "trust";
  return { mu, lo: mu - half, hi: mu + half, width: 2 * half, call };
}

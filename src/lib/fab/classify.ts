// In-browser wafer classification with the trained CNN (ONNX, WebAssembly).
import type { InferenceSession, Tensor } from "onnxruntime-web";
import { CLASSES } from "./types";

type Ort = typeof import("onnxruntime-web");
let ortP: Promise<Ort> | null = null;
let sessP: Promise<InferenceSession> | null = null;
const ORT_VERSION = "1.31.1";

async function ort(): Promise<Ort> {
  ortP ??= import("onnxruntime-web/wasm").then((m) => {
    const o = m as unknown as Ort;
    o.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
    o.env.wasm.numThreads = 1;
    return o;
  });
  return ortP;
}

export async function session() {
  sessP ??= ort().then((o) => o.InferenceSession.create("/models/wafer.onnx", { executionProviders: ["wasm"] }));
  return sessP;
}

/** The 8 rotations and flips of a 64x64 map, as the model was scored with. */
function view(px: Uint8Array, k: number, out: Uint8Array) {
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      let sx = x, sy = y;
      if (k >= 4) sx = 63 - sx;
      for (let r = 0; r < k % 4; r++) [sx, sy] = [sy, 63 - sx];
      out[y * 64 + x] = px[sy * 64 + sx];
    }
  return out;
}

const softmax = (v: Float32Array | number[]) => {
  const m = Math.max(...v);
  const e = Array.from(v, (x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
};

/** Classify maps (values 0 off, 1 pass, 2 fail). Returns per-map class probabilities. */
export async function classify(maps: Uint8Array[], tta = true): Promise<number[][]> {
  const o = await ort();
  const s = await session();
  const views = tta ? 8 : 1;
  const n = maps.length * views;
  const data = new Float32Array(n * 2 * 4096);
  const tmp = new Uint8Array(4096);
  maps.forEach((px, i) => {
    for (let k = 0; k < views; k++) {
      const v = k === 0 ? px : view(px, k, tmp);
      const base = (i * views + k) * 2 * 4096;
      for (let j = 0; j < 4096; j++) {
        data[base + j] = v[j] > 0 ? 1 : 0;
        data[base + 4096 + j] = v[j] === 2 ? 1 : 0;
      }
    }
  });
  const out = await s.run({ wafer: new o.Tensor("float32", data, [n, 2, 64, 64]) as Tensor });
  const logits = out.logits.data as Float32Array;
  const C = CLASSES.length;
  return maps.map((_, i) => {
    const acc = new Array(C).fill(0);
    for (let k = 0; k < views; k++) {
      const p = softmax(logits.subarray((i * views + k) * C, (i * views + k + 1) * C));
      for (let c = 0; c < C; c++) acc[c] += p[c] / views;
    }
    return acc;
  });
}

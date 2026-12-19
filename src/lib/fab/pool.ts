import { CLASSES, type PoolWafer, type WaferClass } from "./types";

export interface WafersDoc {
  classes: string[];
  w: string; // base64 of n x [class, conf %, yield %, label + 1]
  lot: string[];
  die: number[];
}

const b64 = (s: string) => (typeof atob === "function" ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(s, "base64")));

export function decodePool(doc: WafersDoc): PoolWafer[] {
  const raw = b64(doc.w);
  const n = raw.length / 4;
  const out: PoolWafer[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const [c, conf, y, lab] = raw.subarray(i * 4, i * 4 + 4);
    out[i] = {
      index: i,
      cls: CLASSES[c] as WaferClass,
      conf: conf / 100,
      yield: y / 100,
      label: lab ? (CLASSES[lab - 1] as WaferClass) : null,
      source: doc.lot[i],
      die: doc.die[i],
    };
  }
  return out;
}

/** Unpack one 64x64 map (values 0 off-wafer, 1 pass, 2 fail) from wafers.bin. */
export function unpackMap(bin: Uint8Array, index: number, out = new Uint8Array(4096)) {
  const b = bin.subarray(index * 1024, index * 1024 + 1024);
  for (let i = 0; i < 1024; i++) {
    const v = b[i];
    out[i * 4] = v & 3;
    out[i * 4 + 1] = (v >> 2) & 3;
    out[i * 4 + 2] = (v >> 4) & 3;
    out[i * 4 + 3] = (v >> 6) & 3;
  }
  return out;
}

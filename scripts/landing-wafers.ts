// npx -y tsx scripts/landing-wafers.ts
// Picks a small set of real held-out wafers for the landing page's belt, so the
// landing loads ~24 KB of maps instead of the 6 MB set. Only wafers whose
// classifier call agrees with the dataset's label, at 90%+ confidence.
import { readFileSync, writeFileSync } from "node:fs";
import { decodePool } from "../src/lib/fab/pool";
import { rng } from "../src/lib/fab/generate";
import type { WaferClass } from "../src/lib/fab/types";

const pool = decodePool(JSON.parse(readFileSync("src/data/wafers.json", "utf8")));
const bin = readFileSync("public/data/wafers.bin");
const WANT: [WaferClass, number][] = [
  ["Edge-Ring", 7], ["Center", 2], ["Scratch", 2], ["None", 3], ["Donut", 2],
  ["Local", 2], ["Edge-Loc", 2], ["Random", 2], ["Near-full", 2],
];
const r = rng(25450);
const picks = new Map<WaferClass, typeof pool>();
for (const [cls, n] of WANT) {
  const ok = pool.filter((w) => w.label === cls && w.cls === cls && w.conf >= 0.9);
  const chosen: typeof pool = [];
  while (chosen.length < n && ok.length) chosen.push(ok.splice(Math.floor(r() * ok.length), 1)[0]);
  picks.set(cls, chosen);
}
// Interleave so the belt shows variety, with Edge-Ring (the story's pattern) every third wafer.
const ring = [...picks.get("Edge-Ring")!];
const rest: typeof pool = [];
for (let round = 0; round < 3; round++)
  for (const [cls] of WANT) {
    const w = cls === "Edge-Ring" ? undefined : picks.get(cls)![round];
    if (w) rest.push(w);
  }
const order: typeof pool = [];
while (ring.length || rest.length) {
  if (ring.length) order.push(ring.shift()!);
  order.push(...rest.splice(0, 2));
}
const out = Buffer.alloc(order.length * 1024);
order.forEach((w, i) => bin.copy(out, i * 1024, w.index * 1024, w.index * 1024 + 1024));
writeFileSync("public/data/landing-wafers.bin", out);
writeFileSync("src/data/landing-wafers.json", JSON.stringify(order.map((w) => ({ cls: w.cls, conf: w.conf, source: w.source }))));
console.log(order.length, "wafers", out.length, "bytes:", order.map((w) => w.cls).join(", "));

// npx -y tsx scripts/fab-eval.ts [n] [wafers.json]
import { readFileSync } from "node:fs";
import { decodePool } from "../src/lib/fab/pool";
import { runEval } from "../src/lib/fab/eval";

const n = Number(process.argv[2] ?? 60);
const pool = decodePool(JSON.parse(readFileSync(process.argv[3] ?? "src/data/wafers.json", "utf8")));
const t = Date.now();
const r = runEval(pool, n, true);
console.log({ ...r, cases: undefined, ms: Date.now() - t });
for (const c of r.cases) for (const x of c.results) if (!x.correct) console.log("miss", c.seed, x.pattern, "truth", x.truth, "found", x.found, x.verdict);

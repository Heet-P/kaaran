import { runEval } from "../src/lib/kaaran/eval";
const t = Date.now();
const r = runEval(Number(process.argv[2] ?? 40));
console.log({ ...r, cases: undefined, ms: Date.now() - t });
for (const c of r.cases) for (const x of c.results) if (!x.correct) console.log("MISS", c.seed, x.defect, "truth", x.truth, "found", x.found, x.verdict);

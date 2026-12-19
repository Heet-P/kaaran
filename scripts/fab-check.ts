// npx -y tsx scripts/fab-check.ts [wafers.json]
import { readFileSync } from "node:fs";
import { decodePool } from "../src/lib/fab/pool";
import { DEMO_CONFIG, dayToISO, generate } from "../src/lib/fab/generate";
import { joinSystems } from "../src/lib/fab/join";
import { investigate, earlyWarning } from "../src/lib/fab/engine";
import { PATTERNS } from "../src/lib/fab/types";

const file = process.argv[2] ?? "src/data/wafers.json";
const pool = decodePool(JSON.parse(readFileSync(file, "utf8")));
const s = generate(pool, DEMO_CONFIG);
const j = joinSystems(s.exports, DEMO_CONFIG.start);
console.log("lots", j.lots.length, "orphans", j.stats.orphans.length, "truth", s.truth.map((t) => `${t.pattern}:${t.candidate}@${t.onset}`).join("  "));
const date = (d: number) => dayToISO(DEMO_CONFIG.start, d);
for (const p of PATTERNS) {
  const inv = investigate(j.lots, s.exports.cmms, p, { dayToISO: date });
  const head = `${p.padEnd(10)} ${inv.defects}/${inv.units} (${(inv.rate * 100).toFixed(1)}%)`;
  if (!inv.findings.length) {
    console.log(head, "→ undetermined");
    continue;
  }
  for (const f of inv.findings)
    console.log(head, `#${f.rank} ${f.factor.candidate.id} ${f.confidence.toFixed(2)} ${f.verdict} lift ${f.factor.lift.toFixed(1)} thread[${f.thread.map((t) => t.candidate.id)}] explained[${f.explainedAway.map((t) => t.candidate.id)}] onset ${f.onset?.day ?? "-"} events[${f.events.map((e) => e.id)}] dose ${f.dose?.rho.toFixed(2) ?? "-"}`);
}
for (const t of s.truth) {
  const w = earlyWarning(j.lots, s.exports.cmms, t.pattern, [t.candidate, ...t.alt], DEMO_CONFIG.days - 1);
  console.log("early warning", t.pattern, w ? `day ${w.day} (onset ${t.onset})` : "never");
}

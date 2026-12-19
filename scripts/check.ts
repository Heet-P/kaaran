import { DEMO_CONFIG, generate, dayToISO } from "../src/lib/kaaran/generate";
import { joinSystems } from "../src/lib/kaaran/join";
import { investigate, earlyWarning, whatIf } from "../src/lib/kaaran/engine";
import { DEFECT_TYPES } from "../src/lib/kaaran/types";

const s = generate(DEMO_CONFIG);
const j = joinSystems(s.exports, DEMO_CONFIG.start);
console.log("rows", Object.fromEntries(Object.entries(s.exports).map(([k, v]) => [k, v.length])), "linked", j.stats.linked, "orphans", j.stats.orphans.length);
const date = (d: number) => dayToISO(DEMO_CONFIG.start, d);
for (const d of DEFECT_TYPES) {
  const inv = investigate(j.batches, s.exports.cmms, d, { dayToISO: date });
  console.log(`\n== ${d}: ${inv.defects} defects, rate ${(inv.rate * 100).toFixed(2)}%, undetermined=${inv.undetermined}`);
  console.log("  first look:", inv.initial.slice(0, 5).map((f) => `${f.candidate.id} x${f.lift.toFixed(1)} p=${f.p.toExponential(1)}`).join(" | "));
  for (const f of inv.findings) {
    console.log(`  #${f.rank} ${f.factor.candidate.id} conf=${f.confidence.toFixed(2)} ${f.verdict} thread=[${f.thread.map((t) => t.candidate.id)}] away=[${f.explainedAway.map((t) => t.candidate.id)}] onset=${f.onset?.day} events=${f.events.length} dose=${f.dose?.rho.toFixed(2)} avoided=${whatIf(f).avoided}`);
    for (const e of f.evidence) console.log("     -", e.kind, e.text.slice(0, 150));
  }
}
for (const t of s.truth) {
  const ew = earlyWarning(j.batches, s.exports.cmms, t.defect, [t.candidate, ...t.alt], 41);
  console.log("truth", t.candidate, "onset", t.onsetDay, "early warning day", ew?.day);
}

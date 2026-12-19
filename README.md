# Kaaran (कारण): find the cause behind a production defect

**HACKDAY 2.0 · challenge IND06 (cross-system root-cause analysis for multi-stage production defects) · team DuckDuckGo**

Live: **https://kaaran-brown.vercel.app**

A gear plant records its raw-material lots in ERP, furnace runs in SCADA, batch routing in MES, hardness and crack tests in LIMS, and repairs in CMMS. Each system names the same batch differently, so when cracks go up, an engineer spends days joining spreadsheets, and the night shift usually gets blamed first.

Kaaran joins those five systems, ranks the likely causes with honest confidence, and shows the reasoning on a hand-drawn evidence board. It will say "no clear cause" when the data doesn't support one.

> All plant data is **synthetic**: it comes from a seeded generator in `src/lib/kaaran/generate.ts`. No real plant, company or person is represented.

## What to try

| Page | What it shows |
| --- | --- |
| `/case` | **Evidence board**: every factor the engine checked, grouped by stage. Magenta threads lead to the cause. Factors that looked guilty but are explained away are struck through. Click any note to see the raw rows behind it. |
| `/case` → Replay | **What-if replay**: drag through the six weeks to see the day Kaaran would have raised the alarm and how many defective gears that would have saved. |
| `/case` → Ask Kaaran | **Investigator**: ask in English, हिन्दी, ગુજરાતી, தமிழ் or मराठी, by text or voice. Each step is a call to the same engine tools, and the answer cites source records (`CMMS EV-002`, `LIMS QC-213`). |
| `/sources` | How one batch is named in each of the five systems, and how Kaaran links them (252 batches linked, 5 orphan rows flagged rather than guessed). |
| `/benchmark` | Live test: Kaaran generates brand-new plants with hidden, planted causes and grades itself in the browser. |

## How it reasons

1. **Join**: the five exports are normalised to one batch key, with each system's ID and date format handled. Rows that can't be linked are listed, not dropped silently.
2. **Rank**: for each factor (lot, supplier, furnace, temperature band, tool, machine, line, shift, operator), Kaaran compares the defect rate with and without it. The test is a one-sided two-proportion z-test, Bonferroni-corrected, and needs a lift above 1.5× and at least 5 extra defects.
3. **Explain away**: Kaaran removes the top cause's batches and re-tests everything else. A factor that stops being significant (often a shift or operator who just worked the bad furnace) is shown struck through, not blamed. People are never named as the top cause while a process factor explains the pattern.
4. **Corroborate**: a change-point test finds when the rate jumped; maintenance events near that day are lined up with it (for example, *Thermocouple TC-2 replaced on F2, 20 Nov*). A dose-response check confirms that more deviation means more defects.
5. **Calibrate**: confidence is a weighted mix of significance, coverage, metallurgical plausibility, timing and dose-response. Below 0.5 the verdict is "weak lead"; with nothing significant it is "undetermined".

## Accuracy (synthetic, measured)

The evaluation runs 80 random plants. Each has 0 to 2 planted causes and decoy maintenance events. About half also make the night shift work mostly on one furnace, so the shift looks guilty.

- Top-1 cause correct: **99.1%** (115 of 116 planted cause-and-defect pairs)
- False alarms on defect types with no planted cause: **0 of 209**
- Mean detection delay after the cause started: **1.3 days**

Reproduce with `npx -y tsx scripts/eval.ts 80`. These numbers come from our own generator. They show that the method recovers causes it was built to find, not that it is accurate on real plants.

## Run it

```bash
pnpm install
cp .env.example .env.local   # all keys are optional
pnpm dev
```

| Variable | Used for | Without it |
| --- | --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | The investigator chooses which engine tool to call next | A built-in deterministic planner calls the same tools |
| `SARVAM_API_KEY` | Indian-language answers, speech in and out | English text only |

The language model never computes numbers. It only picks tools, and every figure in an answer comes from a tool result shown in the trace.

## Stack

Next.js 16 (App Router), React 19, Tailwind v4, shadcn/ui on Base UI, React Flow for the board, rough.js and rough-notation for the hand-drawn look, Motion, Gemini function calling, Sarvam AI (translate, bulbul TTS, saaras STT). The root-cause engine is plain TypeScript with no ML dependency: `src/lib/kaaran/engine.ts`.

## Layout

```
src/lib/kaaran/   generate.ts (synthetic plant) · join.ts · engine.ts · eval.ts · tools.ts · sarvam.ts
src/app/          / · /case · /sources · /benchmark · api/investigate · api/voice
src/components/   case/ (board, findings, investigator, records) · sketch/ (rough.js primitives)
scripts/          check.ts (demo plant report) · eval.ts (benchmark)
```

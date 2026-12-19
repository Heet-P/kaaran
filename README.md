# Kaaran (कारण): find the cause behind a yield excursion

**HACKDAY 2.0 · challenge IND06 (cross-system root-cause analysis for multi-stage production defects) · team DuckDuckGo**

Live: **https://kaaran-brown.vercel.app**

When a ring of dead dies shows up at wafer sort, the cause is in another system: an etch chamber's maintenance log, a CMP pad lot, a slurry lot. Each system names the lot differently, so a yield engineer spends days joining exports by hand.

Kaaran reads the wafer maps with a neural network, joins the fab's systems into one genealogy per lot, and ranks the tool or consumable behind each defect pattern. Every claim links to the source rows. When the data doesn't support a cause, Kaaran says "undetermined".

## What to try

| Page | What it shows |
| --- | --- |
| `/case` | **Evidence board.** Every tool, consumable and shift checked, grouped by stage. Magenta threads lead to the cause; whatever only looked guilty is struck through. Below it are the real wafers behind the finding. Click any lot or citation for its raw rows and wafer maps. |
| `/case` → Replay | Drag through six weeks to see the day Kaaran would have raised the alarm, and the wafers that would have been saved. |
| `/case` → Ask Kaaran | Ask in English, हिन्दी, ગુજરાતી, தமிழ் or मराठी, by text or voice. Each step is a call to the engine's tools, and the answer cites records (`CMMS WO-4113`, `MES LT-24417`). |
| `/lab` | **Wafer lab.** Paint failing dies on a wafer and the CNN classifies the pattern live, in the browser, and shows where it looked. Also: CMP removal-rate prediction with calibrated intervals, and SECOM sensor drift. |
| `/sources` | One lot in every system, how Kaaran links them, and exactly what is real and what is simulated. |
| `/benchmark` | Live test on fresh simulated fabs with hidden faults, plus held-out scores for every model. |

## Data: what is real and what is simulated

| Part | Source | Status |
| --- | --- | --- |
| Wafer maps | WM-811K (Wu et al., 2015), 811,457 maps from a production fab | real, public |
| Pattern on each wafer | our CNN, trained on WM-811K's training split | our model |
| Process sensors | UCI SECOM, 1,567 wafers × 590 sensors | real, public |
| CMP removal rate | PHM Society 2016 Data Challenge | real, public |
| Lot routing, tool counters, maintenance log | our simulator | **simulated** |

WM-811K does not publish which tools each lot ran through, so the routing is simulated. Each simulated lot holds 25 real wafers, and tool faults are planted in the routing. A lot that runs through a faulty tool draws more wafers of that fault's pattern. The engine only ever sees the classifier's calls on real maps.

## Models (scored on data they never trained on)

- **Wafer classifier:** a 268k-parameter residual CNN trained on WM-811K's labelled training split. On the 9,357-wafer held-out test split, averaged over 8 rotations and flips, it reaches a macro F1 of **0.920** and an accuracy of 96.1%. Per-class F1 ranges from 0.84 (Scratch, Local) to 0.98 (Edge-Ring, Near-full). It runs in the browser through ONNX and WebAssembly.
- **CMP virtual metrology:** gradient-boosted trees with normalised split-conformal intervals. Over 10 splits by wafer, the mean error is 3.6 (predicting the median gives 18.9) and the 90% intervals cover 89.8% of outcomes. The 16% of wafers with the widest intervals are sent to metrology instead.
- **SECOM sensors:** a robust drift score reaches an AUC of only 0.60 on later wafers, and the alternatives we tried did worse. So sensor drift is shown as supporting evidence, never as a verdict.

## Root-cause engine

1. **Join:** MES `LT-24417`, FDC `lt24417`, sort `24417.W07` and CMMS work orders are normalised to one lot key. Rows that don't link are listed, not dropped.
2. **Rank:** for each factor (scanner, etch chamber, kit past 400 RF hours, polisher, pad lot, slurry lot, wet bench, shift, operator), compare the share of wafers with the pattern against the rest of the fab. The test is a one-sided two-proportion z-test, Bonferroni-corrected, and needs a lift above 1.5× and at least 5 extra wafers.
3. **Explain away:** set the top cause's lots aside and re-test. Anything that stops being significant, often the night shift that happened to run the bad chamber, is struck through. People are never named first while a tool explains the pattern.
4. **Corroborate:** change-point timing, work orders near the onset, and dose-response (RF hours, pad hours).
5. **Calibrate:** confidence combines significance, coverage, process plausibility, timing and dose-response. "Likely" needs 0.7 or more.

**Benchmark: 160 simulated fabs** (seeds 1001–1160), each with 252 lots of real test-split wafers drawn by their human label. The engine sees only the CNN's calls, so classification mistakes flow through. Each fab gets 0–2 planted faults at 10–100% of the demo's strength, decoy work orders, and in half the fabs a night shift scheduled onto the faulty tool.

| Fault strength | Right cause ranked first | Days from onset to flag |
| --- | --- | --- |
| 10–25% | 21 / 28 | 6.0 |
| 25–50% | 63 / 64 | 3.2 |
| 50–75% | 64 / 64 | 2.4 |
| 75–100% | 53 / 53 | 1.4 |
| **all** | **201 / 209 (96.2%)** | **2.7** |

There were no false alarms in 1,071 checks of patterns with nothing planted. Seven of the eight misses were Kaaran reporting "undetermined"; one named the wrong consumable, as a "Possible" cause. Reproduce with `npx -y tsx scripts/fab-eval.ts 160`. The faults come from our own simulator, so this shows the method recovers what it was built to find, not that it is accurate in a real fab.

## Run it

```bash
pnpm install
cp .env.example .env.local   # keys optional
pnpm dev
```

| Variable | Used for | Without it |
| --- | --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | the investigator picks which engine tool to call | a built-in planner calls the same tools |
| `SARVAM_API_KEY` | Indian-language answers, voice in and out | English text only |

The language model never computes a number; every figure comes from a tool result shown in the trace.

Retrain the models (needs the prepared WM-811K arrays, SECOM from UCI, and the PHM 2016 CMP table):

```bash
python ml/wafer.py train && python ml/wafer.py export
python ml/lots.py && python ml/sensors.py && python ml/cmp.py && python ml/metrics.py
npx -y tsx scripts/fab-eval.ts 80
```

## Stack

Next.js 16, React 19, Tailwind v4, shadcn/ui, React Flow, rough.js and rough-notation, Motion, onnxruntime-web (the CNN runs in the browser), PyTorch, scikit-learn, Gemini function calling, and Sarvam AI (translate, bulbul TTS, saaras STT).

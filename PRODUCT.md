# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary, for this build: judges of DECODEP HACKDAY 2.0 (challenge IND06, cross-system root cause for multi-stage production defects). They spend two to three minutes on the deployed site and score problem understanding, innovation, technical implementation, UI/UX, real-world impact, and business potential.
The product's real users: yield and process engineers in semiconductor fabs and OSATs, the fab managers who answer for scrap, and the equipment teams and technicians who fix the tool.

## Product Purpose
Kaaran (कारण, "cause") finds why wafers come out with a defect pattern. It reads every wafer map with a classifier, joins four systems that disagree on IDs and clocks (MES routing, FDC tool counters, wafer sort, CMMS work orders) into one history per lot, ranks the tool or consumable that explains the extra bad wafers, checks the lead against timing, the maintenance log and dose-response, and names the cause with the records attached. Success: the right cause, ranked first, days earlier than a manual hunt, without blaming people who only looked guilty.

## Positioning
A decision with evidence, not a dashboard: confounders such as a night shift scheduled onto the faulty tool are explained away, weak evidence is reported as "undetermined", and every claim links to raw rows. The wafer classifier runs in the visitor's browser. The method is scored openly on fabs with planted faults.

## Operating Context
Engineers start from a yield excursion seen at wafer sort and work back through exports from the four systems. Judges open the deployed link, the GitHub repo and a 7-slide deck.

## Capabilities and Constraints
- Next.js 16 app, deployed on Vercel (kaaran-brown.vercel.app). Pages: landing, /case (investigation), /lab (wafer lab), /sources (data), /benchmark.
- In-browser ONNX wafer classifier (onnxruntime-web, WASM from CDN), 9 classes: Center, Donut, Edge-Loc, Edge-Ring, Local, Random, Scratch, Near-full, None.
- Ask Kaaran: LLM investigator with tool calls (Gemini or Groq) and a deterministic fallback; voice via Sarvam in Indian languages. No paid Claude API at runtime.
- Light (paper) theme by default and a charcoal dark theme; never dark-only.
- The landing must never use DuckDuckGo's logo or branding (DuckDuckGo is only the team name).

## Brand Commitments
Name Kaaran, with the Devanagari कारण. Voice: plain, specific, honest about limits ("undetermined", "simulated").

## Evidence on Hand
- Wafer maps: real WM-811K maps (public/data/wafers.bin, pool in src/data/wafers.json); classifier macro F1 0.920, accuracy 96.1% on 9,357 held-out wafers.
- Benchmark: 160 simulated fabs, 209 planted faults at 10–100% strength: 96% right cause first, 0 "likely cause" false alarms in 1,071 clean checks, 2.7 days onset to flag.
- Demo fab: worn etch chamber ETX-2/B (kit past 400 RF hours), 320 extra Edge-Ring wafers, ₹4.80 crore at an assumed ₹1.5 lakh per wafer.
- SECOM sensors (AUC 0.60, stated as weak) and PHM 2016 CMP virtual metrology.
- Absent: customers, testimonials, pilots, pricing. Do not invent them. Lot routing, tool counters and work orders are simulated and must be labelled so.

## Product Principles
- Show the evidence, not just the answer.
- Say "undetermined" rather than guess.
- Label what is real and what is simulated.

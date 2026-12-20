import { Header } from "@/components/shell/header";
import { FabStory } from "@/components/landing/fab-story";
import { LiveLine } from "@/components/landing/live-line";
import Link from "next/link";
import { RoughBox } from "@/components/sketch/rough";

const PLAIN = [
  {
    title: "The problem",
    points: [
      "A chip factory (a fab) sends every silicon wafer through hundreds of machines over six weeks.",
      "Broken chips only show up at the final test, as a pattern of dead spots on the wafer.",
      "The cause is one machine earlier in the line, but the records sit in four systems with different IDs and clocks.",
      "Engineers take days to dig it out. One worn chamber in our demo factory scrapped 320 extra wafers, about ₹4.8 crore.",
    ],
  },
  {
    title: "What Kaaran does",
    points: [
      "Looks at every wafer's test map and names the defect pattern, with an AI model that runs right in your browser.",
      "Connects the four systems so each batch has one history.",
      "Finds the machine the broken wafers have in common, and rules out what only looked guilty, like the night shift.",
      "Shows its proof and the day it would have raised the alarm. You can ask it questions, also by voice in Indian languages.",
    ],
  },
  {
    title: "Why you can trust it",
    points: [
      "The wafer images are real: WM-811K, 811,000 wafers from real factories.",
      "We hid faulty machines in 160 test factories. Kaaran named the right one first 96% of the time.",
      "It never cried wolf in 1,071 checks with nothing wrong.",
      "When the evidence is thin it says “undetermined” instead of guessing.",
    ],
  },
];

const TOUR = [
  { href: "/case", go: "Open the investigation", see: "Kaaran's evidence board for the demo factory: the guilty etch chamber, the proof, and the suspects it cleared." },
  { href: "/lab", go: "Draw a defect", see: "Sketch dead spots on a wafer and watch the AI name the pattern as you draw. Or load a real wafer." },
  { href: "/benchmark", go: "Check how often it's right", see: "Run Kaaran on factories it has never seen, with hidden faults, and score it yourself." },
];

const FEATURES = [
  {
    title: "It reads the wafers",
    body: "A neural network trained on WM-811K calls the defect pattern on every wafer map: Edge-Ring, Center, Scratch and six more. Draw your own wafer in the lab and watch it decide.",
    note: "runs in your browser",
  },
  {
    title: "It follows the lots back through the line",
    body: "Kaaran joins MES routing, equipment counters, wafer sort and the maintenance log, finds the tool the bad wafers share, and crosses out whatever only looked guilty, with the reason.",
    note: "click any note → the raw rows",
  },
  {
    title: "It tells you when it would have known",
    body: "A replay re-runs the investigation day by day, shows the morning it would have raised the alarm and the wafers that would have been saved. Ask it anything, in five Indian languages.",
    note: "₹ saved, not just charts",
  },
];

const STEPS = [
  ["Read", "Classifies every wafer map into one of nine patterns, with the confidence it has in each call."],
  ["Join", "Resolves four ID formats across MES, FDC, wafer sort and CMMS into one genealogy per lot."],
  ["Rank", "Finds the tool or consumable that explains the most extra patterned wafers, sets those lots aside, and looks again."],
  ["Check", "Scores each lead on signal, coverage, process physics, timing and dose-response. Weak evidence is reported as undetermined, not guessed."],
];

export default function Home() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <FabStory />

        <section id="plain" className="mx-auto w-full max-w-[1240px] scroll-mt-6 px-[max(3vw,16px)] py-12">
          <h2 className="text-[clamp(28px,3.2vw,38px)]">In plain words</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {PLAIN.map((c, i) => (
              <RoughBox key={c.title} seed={`plain-${i}`} fill={i === 1 ? "wash" : "sheet"} shadow={i === 1 ? "mag" : undefined} className="grid content-start gap-3 p-6">
                <h3 className="text-[22px]">{c.title}</h3>
                <ul className="grid gap-2 text-[15.5px] text-soft">
                  {c.points.map((t) => (
                    <li key={t} className="flex gap-2"><span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-full bg-soft" />{t}</li>
                  ))}
                </ul>
              </RoughBox>
            ))}
          </div>
          <h3 className="mt-10 text-[24px]">Try it in 60 seconds</h3>
          <ol className="mt-4 grid gap-4 md:grid-cols-3">
            {TOUR.map((t, i) => (
              <li key={t.href}>
                <Link href={t.href} className="press group grid h-full content-start gap-2 rounded-md border border-rule bg-sheet p-5 transition-colors hover:border-ink">
                  <span className="font-hand text-[15px] text-magt">Step {i + 1}</span>
                  <span className="font-hand text-[20px] font-bold">{t.go} →</span>
                  <span className="text-[15px] text-soft">{t.see}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section id="live" className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] py-10">
          <h2 className="text-[clamp(28px,3.2vw,38px)]">Live from a real factory tool</h2>
          <p className="mt-2 max-w-[70ch] text-[16px] text-soft">
            Beyond wafer maps, Kaaran reads the machines&apos; own sensors. Below, real data from an industrial polisher streams in one wafer a second. Before each wafer is measured, Kaaran predicts the result with an honest range, then the real measurement lands.
          </p>
          <div className="mt-6"><LiveLine /></div>
        </section>

        <section className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] py-10">
          <h2 className="text-[clamp(28px,3.2vw,38px)]">Three things a yield dashboard doesn&apos;t do</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {FEATURES.map((f, i) => (
              <RoughBox key={f.title} seed={`feat-${i}`} fill="sheet" shadow={i === 0 ? "mag" : undefined} className="grid content-start gap-3 p-6">
                <div className="font-hand text-[40px] font-extrabold leading-none text-magt">{i + 1}</div>
                <h3 className="text-[22px]">{f.title}</h3>
                <p className="text-[15.5px] text-soft">{f.body}</p>
                <p className="font-note text-[16px] text-magt">{f.note}</p>
              </RoughBox>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] py-10">
          <h2 className="text-[clamp(28px,3.2vw,38px)]">How Kaaran reasons</h2>
          <ol className="mt-6 grid gap-6 md:grid-cols-4">
            {STEPS.map(([t, b], i) => (
              <li key={t} className="grid content-start gap-2">
                <RoughBox shape="ellipse" seed={`step-l-${i}`} className="grid size-12 place-items-center font-hand text-[20px] font-bold">
                  {i + 1}
                </RoughBox>
                <h3 className="text-[21px]">{t}</h3>
                <p className="text-[15px] text-soft">{b}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] py-10">
          <RoughBox seed="proof" fill="wash" fillStyle="hachure" className="grid gap-6 p-[clamp(22px,4vw,44px)] md:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] md:items-end">
            <div>
              <h2 className="text-[clamp(26px,3vw,34px)]">We hid the causes to check it.</h2>
              <p className="mt-2 text-[15px] text-soft">160 simulated fabs over real wafer maps, 209 planted tool faults at 10% to 100% strength, decoy work orders and a night shift that looks guilty but isn&apos;t.</p>
            </div>
            {[
              ["96%", "right cause ranked first"],
              ["0", "false alarms in 1,071 clean checks"],
              ["0.920", "classifier macro F1 on 9,357 held-out wafers"],
            ].map(([v, k]) => (
              <div key={k}>
                <div className="font-hand text-[clamp(34px,4vw,48px)] font-extrabold leading-none">{v}</div>
                <div className="mt-1 text-[14px] text-soft">{k}</div>
              </div>
            ))}
          </RoughBox>
        </section>

        <footer className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-3 px-[max(3vw,16px)] pb-10 pt-6 font-note text-[16px] text-soft">
          <span>Kaaran · team DuckDuckGo · HACKDAY 2.0 · challenge IND06</span>
          <span>wafer maps: WM-811K · fab routing simulated</span>
        </footer>
      </main>
    </>
  );
}

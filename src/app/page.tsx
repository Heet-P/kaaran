import { Header } from "@/components/shell/header";
import { LineArt } from "@/components/landing/line-art";
import { RoughBox, Mark, SketchLink } from "@/components/sketch/rough";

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
        <section className="mx-auto grid w-full max-w-[1240px] items-center gap-8 px-[max(3vw,16px)] pb-10 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="grid gap-5">
            <p className="font-note text-[17px] text-magt">for yield engineers in semiconductor fabs</p>
            <h1 className="text-[clamp(36px,4.4vw,54px)] leading-[1.05]">
              Every bad wafer has a <Mark type="highlight" color="wash" strokeWidth={1} delay={250}>kaaran</Mark>. Find it in minutes, not weeks.
            </h1>
            <p className="max-w-[54ch] text-[17px] text-soft">
              When a ring of dead dies shows up at wafer sort, the cause is hiding in a different system: a chamber log, a pad lot, a work order. Kaaran reads the wafer maps, joins the systems, traces the pattern back through the line, and names the cause with the evidence attached.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <SketchLink href="/case" seed="cta" fill="ink" shadow="mag" className="press inline-flex min-h-12 items-center px-6 font-hand text-[17px] font-semibold text-paper">
                Open the investigation →
              </SketchLink>
              <SketchLink href="/benchmark" seed="cta2" className="press inline-flex min-h-12 items-center px-5 font-hand text-[16px]">
                See it tested on 40 fabs
              </SketchLink>
            </div>
          </div>
          <div className="min-w-0">
            <LineArt />
          </div>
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

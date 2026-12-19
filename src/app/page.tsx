import { Header } from "@/components/shell/header";
import { LineArt } from "@/components/landing/line-art";
import { RoughBox, Mark, SketchLink } from "@/components/sketch/rough";

const FEATURES = [
  {
    title: "An evidence board, not a dashboard",
    body: "Every suspect becomes a note on a board. Magenta threads connect the real cause to the defects, and anything that only looked guilty gets crossed out, with the reason.",
    note: "click any note → the raw rows",
  },
  {
    title: "An investigator you can watch, and talk to",
    body: "Ask in English, Hindi, Gujarati, Tamil or Marathi, by voice or text. Kaaran answers only by calling its own tools, so every number on screen traces back to a record.",
    note: "every step shown live",
  },
  {
    title: "A replay that shows what you'd have saved",
    body: "Kaaran re-runs the investigation day by day using only the data available then. It shows the morning it would have raised the alarm, and the gears that would have been saved.",
    note: "₹ saved, not just charts",
  },
];

const STEPS = [
  ["Join", "Reads ERP, furnace SCADA, MES, LIMS and the maintenance log as they are, and resolves five ID formats into one genealogy per batch."],
  ["Rank", "Finds the factor that explains the most extra defects, sets those batches aside, and looks again, so travelling companions get explained away."],
  ["Check", "Each lead is scored on signal, coverage, metallurgy, timing and dose-response. Weak evidence is reported as undetermined, not guessed."],
  ["Act", "Shows the cause, the records behind it, and what fixing it is worth. A flag is a lead to verify on the floor, never a verdict on a person."],
];

export default function Home() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-[1240px] items-center gap-8 px-[max(3vw,16px)] pb-10 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="grid gap-5">
            <p className="font-note text-[17px] text-magt">for quality heads in multi-stage manufacturing</p>
            <h1 className="text-[clamp(36px,4.4vw,54px)] leading-[1.05]">
              Every defect has a <Mark type="highlight" color="wash" strokeWidth={1} delay={250}>kaaran</Mark>. Find it in minutes, not weeks.
            </h1>
            <p className="max-w-[54ch] text-[17px] text-soft">
              Raw-material, furnace and assembly records live in separate systems, so a bad batch takes weeks of spreadsheet archaeology to explain. Kaaran joins them, traces each defect back through the line, and tells you the cause with the evidence attached.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <SketchLink href="/case" seed="cta" fill="ink" shadow="mag" className="press inline-flex min-h-12 items-center px-6 font-hand text-[17px] font-semibold text-paper">
                Open the investigation →
              </SketchLink>
              <SketchLink href="/benchmark" seed="cta2" className="press inline-flex min-h-12 items-center px-5 font-hand text-[16px]">
                See it tested on 40 plants
              </SketchLink>
            </div>
          </div>
          <div className="min-w-0">
            <LineArt />
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1240px] px-[max(3vw,16px)] py-10">
          <h2 className="text-[clamp(28px,3.2vw,38px)]">Three things no spreadsheet does</h2>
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
              <p className="mt-2 text-[15px] text-soft">80 synthetic plants, 116 planted causes, decoy maintenance events and a night shift that looks guilty but isn&apos;t.</p>
            </div>
            {[
              ["99%", "right cause ranked first"],
              ["0", "false alarms in 209 clean checks"],
              ["1.3 days", "from onset to flag, on average"],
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
          <span>all plant data is synthetic</span>
        </footer>
      </main>
    </>
  );
}

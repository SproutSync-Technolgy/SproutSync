import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, ChevronDown, ClipboardCheck, Droplets, Eye, Leaf, Scale, ShoppingBasket, Download, Sparkles, Store, Thermometer, type LucideIcon, } from "lucide-react";
import { navigate } from "../lib/hooks";
import { useStore, publicListings, approvedProfile } from "../lib/store";
import { useTelemetry } from "../lib/telemetry";
import { FAQ, PLAIN, plainStatus, type SensorKey } from "../lib/core";
import { Badge, Button, CHAMBER_IMG, InfoTip, cn, levelTone, toneDot } from "../components/kit";
import { ChamberTwin } from "../components/chamber";
import { Sparkline } from "../components/Sparkline";
import { PublicLayout } from "./PublicChrome";
import { ProducerCard } from "./Products";
import { Ecosystem } from "./Ecosystem";
const JOURNEY: {
    icon: LucideIcon;
    who: string;
    title: string;
    text: string;
    tag: "You" | "Monitoring" | "Evaluator" | "Buyers";
}[] = [
    { icon: Leaf, who: "Grower", title: "Load the seeds", text: "Soak mung beans and spread them on an empty tray. Tell the app which tray you used.", tag: "You" },
    { icon: Droplets, who: "Grower", title: "Review the watering plan", text: "Check the rinse schedule for each tray and review the latest tank readings before watering.", tag: "You" },
    { icon: Eye, who: "App", title: "Check growing conditions", text: "See the latest readings from a connected chamber and review alerts that need your attention.", tag: "Monitoring" },
    { icon: Scale, who: "Grower", title: "Harvest & weigh", text: "When the tray says Ready, harvest, weigh the good sprouts and clean the tray.", tag: "You" },
    { icon: ClipboardCheck, who: "Evaluator", title: "Quality check", text: "A verified evaluator scores a sample from 1 to 5 — no grower can change it.", tag: "Evaluator" },
    { icon: ShoppingBasket, who: "Buyers", title: "Sell locally", text: "Buyers find you in the directory, see your rating and contact you directly.", tag: "Buyers" },
];
const TAG_TONE = { You: "gray", Monitoring: "green", Evaluator: "blue", Buyers: "violet" } as const;
const LIVE_KEYS: SensorKey[] = ["airTemp", "humidity", "waterTemp", "freshTank"];
export function Landing() {
    const { db, session } = useStore();
    const tel = useTelemetry();
    const [faq, setFaq] = useState<number | null>(0);
    const listings = publicListings(db).sort((a, b) => (b.rating.avg ?? 0) - (a.rating.avg ?? 0)).slice(0, 3);
    const profile = approvedProfile(db);
    useEffect(() => { if (window.location.hash === "#how")
        setTimeout(() => document.getElementById("how")?.scrollIntoView({ block: "start" }), 200); }, []);

    return (<PublicLayout>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 ss-dots opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]"/>
        <div className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-sprout-300/30 blur-3xl"/>
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-xs font-semibold text-forest-800"><span className="rounded-full bg-forest-900 px-2 py-0.5 text-[10px] font-bold text-sprout-300">3 trays</span>Smart mung bean sprout chamber</span>
            <h1 className="mt-5 font-display text-[44px] font-semibold leading-[1.02] tracking-tight text-forest-900 sm:text-[58px] lg:text-[66px]">Fresh sprouts, grown <em className="font-medium text-emerald-700">on schedule.</em></h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-stone-600">Track each tray from seed to harvest, check growing conditions and share your latest harvest with quality evaluators and local buyers.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {!session && <Button size="lg" iconRight={ArrowRight} onClick={() => navigate("/register")}>Create account</Button>}
              <Button size="lg" variant={session ? "primary" : "outline"} icon={Store} onClick={() => navigate("/products")}>Browse fresh sprouts</Button>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-3">
              {[["3 trays", "one batch each"], ["4 criteria", "per quality check"], ["1–5 rating", "by verified evaluators"]].map(([k, val]) => (<div key={k} className="rounded-2xl border border-line bg-white/80 p-3"><dt className="text-lg font-bold text-forest-900">{k}</dt><dd className="text-[11px] text-stone-500">{val}</dd></div>))}
            </dl>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }} className="relative mx-auto w-full max-w-[560px]">
            <figure className="overflow-hidden rounded-[36px] border border-white bg-gradient-to-b from-stone-100 to-emerald-50 shadow-[0_40px_80px_-40px_rgba(8,27,20,0.55)]">
              <img src={CHAMBER_IMG} alt="The SproutSync three-tray chamber: clean water tank on top, three sprout trays and a used-water tank below" className="aspect-[7/5.4] w-full object-cover"/>
              <figcaption className="flex items-center justify-between gap-2 border-t border-line bg-white/90 px-5 py-3 text-[11px] text-stone-500"><span>SproutSync growing chamber</span><span className="flex items-center gap-1.5 font-semibold text-emerald-700">Three growing trays</span></figcaption>
            </figure>
            <div className="absolute -left-4 top-10 hidden w-56 rounded-2xl bg-white p-3.5 shadow-2xl ss-float sm:block">
              <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-orange-50 text-orange-600"><Thermometer className="h-4 w-4"/></span><div><p className="text-[10px] font-semibold text-stone-500">Environment</p><p className="text-sm font-bold text-forest-900">Heat &amp; humidity</p></div></div>
            </div>
            <div className="absolute -right-3 bottom-24 hidden rounded-2xl bg-forest-900 px-4 py-3 text-white shadow-2xl sm:block" style={{ animation: "ss-float 7s ease-in-out infinite 1s" }}>
              <p className="flex items-center gap-1.5 text-[10px] font-semibold text-sprout-300"><Sparkles className="h-3 w-3"/>Traceability</p>
              <p className="text-sm font-bold">From seed lot to harvest</p>
            </div>
            <div className="absolute bottom-14 left-8 hidden items-center gap-2.5 rounded-full bg-white py-2 pl-2 pr-4 shadow-xl sm:flex">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-50 text-blue-600"><Droplets className="h-4 w-4"/></span>
              <span className="text-xs"><span className="block font-bold text-forest-900">Water levels</span><span className="text-stone-500">Fresh and used tanks</span></span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Ecosystem */}
      <section id="how" className="scroll-mt-24 border-y border-line bg-white/60">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionTitle eyebrow="How SproutSync works" title="One chamber, four roles." text="Follow a batch from the chamber to the buyer. Select a role to see its tasks and which records it can access."/>
          <Ecosystem className="mt-10" showCta={!session}/>
        </div>
      </section>

      {/* Journey */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <SectionTitle eyebrow="From seed to sale" title="Six steps, start to finish" text="Track each batch as it grows. After harvest, clean the tray and complete the checklist before loading the next seed lot."/>
        <ol className="relative mt-12 grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          <span className="absolute left-8 right-8 top-7 hidden h-0.5 bg-gradient-to-r from-emerald-200 via-sky-200 to-violet-200 xl:block"/>
          {JOURNEY.map((s, i) => (<li key={s.title} className="relative flex flex-col">
              <span className={cn("relative z-10 grid h-14 w-14 place-items-center rounded-2xl border-4 border-canvas text-white shadow-sm", s.tag === "Monitoring" ? "bg-emerald-600" : s.tag === "Evaluator" ? "bg-blue-600" : s.tag === "Buyers" ? "bg-violet-600" : "bg-forest-900")}><s.icon className="h-6 w-6"/></span>
              <div className="mt-4 flex-1 rounded-[22px] border border-line bg-white p-4">
                <div className="flex items-center justify-between"><span className="font-mono text-[11px] font-bold text-emerald-700">0{i + 1}</span><Badge tone={TAG_TONE[s.tag]}>{s.tag === "You" ? "By hand" : s.tag}</Badge></div>
                <h3 className="mt-2 text-[15px] font-bold leading-snug text-forest-900">{s.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-500">{s.text}</p>
              </div>
            </li>))}
        </ol>
      </section>

      {/* Live */}
      <section className="bg-forest-950 ss-grain text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-sprout-300">Chamber monitoring</p>
            <h2 className="mt-3 font-display text-[38px] font-semibold leading-[1.08] sm:text-[46px]">Your chamber, <em className="font-medium text-sprout-300">in your pocket.</em></h2>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-forest-100">See where each batch is growing and when the chamber last reported. Open a tray in your workspace to review its history.</p>
            <div className="mt-7 grid max-w-lg grid-cols-2 gap-3">
              {LIVE_KEYS.map((k) => {
            if (tel.stale || tel.reading[k] == null) {
              return <div key={k} className="rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
                <p className="text-sm font-semibold text-sprout-300">{PLAIN[k].name}</p>
                <p className="mt-2 text-sm leading-relaxed text-forest-100">{PLAIN[k].why}</p>
              </div>;
            }
            const st = plainStatus(profile, k, tel.reading[k]);
            return (<div key={k} className="rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-forest-200">{PLAIN[k].name}<InfoTip dark>{PLAIN[k].why}</InfoTip></p>
                    <p className="tabular mt-1 text-2xl font-bold">{tel.reading[k] ?? "—"}<span className="ml-1 text-sm font-medium text-forest-300">{k === "freshTank" || k === "humidity" ? "%" : "°C"}</span></p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-forest-100"><span className={cn("h-1.5 w-1.5 rounded-full", toneDot(levelTone(st.level)))}/>{st.word}</p>
                    <Sparkline values={tel.recent.map((p) => (p as unknown as Record<string, number | null>)[k])} color="#D4F27A" height={26} className="mt-2" fill={false}/>
                  </div>);
        })}
            </div>
            <div className="mt-8">
              <Button variant="accent" icon={Download} onClick={() => navigate("/download?start=1")}>Download mobile app</Button>
              <p className="mt-3 text-xs text-forest-200">For Android phones</p>
            </div>
          </div>
          <div className="relative">
            <ChamberTwin />
            <p className="mt-3 text-center text-[11px] text-forest-300">{tel.stale ? "Check the latest readings in your workspace." : "Latest readings from your connected chamber"}</p>
          </div>
        </div>
      </section>

      {/* Producers */}
      {listings.length > 0 && <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionTitle align="left" eyebrow="Fresh from verified growers" title="Buy sprouts near you" text="See price, stock and quality rating, then contact the grower directly. No account, cart or online payment."/>
          <Button variant="outline" iconRight={ArrowRight} onClick={() => navigate("/products")}>See all growers</Button>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{listings.map((l) => <ProducerCard key={l.operatorId} l={l} onOpen={() => navigate(`/products/${l.operator.serialId}`)}/>)}</div>
      </section>}

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        <SectionTitle eyebrow="Questions" title="Straight answers"/>
        <div className="mt-10 space-y-2">
          {FAQ.map((f, i) => (<div key={f.q} className={cn("rounded-2xl border bg-white transition", faq === i ? "border-emerald-200 shadow-sm" : "border-line")}>
              <button onClick={() => setFaq(faq === i ? null : i)} aria-expanded={faq === i} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-semibold text-forest-900">{f.q}<span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full transition", faq === i ? "rotate-180 bg-forest-900 text-white" : "bg-canvas text-stone-500")}><ChevronDown className="h-4 w-4"/></span></button>
              {faq === i && <p className="px-5 pb-5 text-sm leading-relaxed text-stone-600">{f.a}</p>}
            </div>))}
        </div>
      </section>

    </PublicLayout>);
}
function SectionTitle({ eyebrow, title, text, align = "center" }: {
    eyebrow: string;
    title: string;
    text?: string;
    align?: "center" | "left";
}) {
    return (<div className={cn(align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-xl")}>
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">{eyebrow}</p>
      <h2 className="mt-3 font-display text-[34px] font-semibold leading-[1.1] tracking-tight text-forest-900 sm:text-[42px]">{title}</h2>
      {text && <p className="mt-4 text-[15px] leading-relaxed text-stone-600">{text}</p>}
    </div>);
}

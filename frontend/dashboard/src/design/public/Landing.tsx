import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, BadgeCheck, ChevronDown, ClipboardCheck, Droplets, Eye, Hand, Leaf, Scale, ShieldCheck, ShoppingBasket, Smartphone, Sparkles, Sprout, Store, Thermometer, type LucideIcon, } from "lucide-react";
import { navigate } from "../lib/hooks";
import { useStore, publicListings, approvedProfile } from "../lib/store";
import { useTelemetry } from "../lib/telemetry";
import { FAQ, PLAIN, plainStatus, type SensorKey } from "../lib/core";
import { Badge, Button, CHAMBER_IMG, InfoTip, StatusDot, cn, levelTone, toneDot } from "../components/kit";
import { ChamberTwin } from "../components/chamber";
import { Sparkline } from "../components/charts";
import { PublicLayout } from "./PublicChrome";
import { ProducerCard } from "./Products";
import { Ecosystem } from "./Ecosystem";
const JOURNEY: {
    icon: LucideIcon;
    who: string;
    title: string;
    text: string;
    tag: "You" | "Automatic" | "Evaluator" | "Buyers";
}[] = [
    { icon: Leaf, who: "Grower", title: "Load the seeds", text: "Soak mung beans and spread them on an empty tray. Tell the app which tray you used.", tag: "You" },
    { icon: Droplets, who: "Machine", title: "Watering happens by itself", text: "Every few hours the machine rinses Tray 1, 2 and 3 in turn and checks each one drains.", tag: "Automatic" },
    { icon: Eye, who: "App", title: "The app keeps watch", text: "Warmth, moisture and water levels are checked all day. You get an alert if something needs you.", tag: "Automatic" },
    { icon: Scale, who: "Grower", title: "Harvest & weigh", text: "When the tray says Ready, harvest, weigh the good sprouts and clean the tray.", tag: "You" },
    { icon: ClipboardCheck, who: "Evaluator", title: "Quality check", text: "A verified evaluator scores a sample from 1 to 5 — no grower can change it.", tag: "Evaluator" },
    { icon: ShoppingBasket, who: "Buyers", title: "Sell locally", text: "Buyers find you in the directory, see your rating and contact you directly.", tag: "Buyers" },
];
const TAG_TONE = { You: "gray", Automatic: "green", Evaluator: "blue", Buyers: "violet" } as const;
const LIVE_KEYS: SensorKey[] = ["airTemp", "humidity", "waterTemp", "freshTank"];
export function Landing() {
    const { db } = useStore();
    const tel = useTelemetry();
    const [faq, setFaq] = useState<number | null>(0);
    const listings = publicListings(db).sort((a, b) => (b.rating.avg ?? 0) - (a.rating.avg ?? 0)).slice(0, 3);
    const profile = approvedProfile(db);
    useEffect(() => { if (window.location.hash === "#how")
        setTimeout(() => document.getElementById("how")?.scrollIntoView({ block: "start" }), 200); }, []);
    const air = plainStatus(profile, "airTemp", tel.reading.airTemp);
    return (<PublicLayout>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 ss-dots opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]"/>
        <div className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-sprout-300/30 blur-3xl"/>
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-xs font-semibold text-forest-800"><span className="rounded-full bg-forest-900 px-2 py-0.5 text-[10px] font-bold text-sprout-300">NEW</span>Smart mung bean sprout chamber</span>
            <h1 className="mt-5 font-display text-[44px] font-semibold leading-[1.02] tracking-tight text-forest-900 sm:text-[58px] lg:text-[66px]">Fresh sprouts, grown <em className="font-medium text-emerald-700">on schedule.</em></h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-stone-600">SproutSync is a three-tray chamber that waters your sprouts by itself and keeps an eye on warmth and water — then connects growers with quality checkers and local buyers.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" iconRight={ArrowRight} onClick={() => navigate("/register")}>Get started</Button>
              <Button size="lg" variant="outline" icon={Store} onClick={() => navigate("/products")}>Browse fresh sprouts</Button>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-3">
              {[["3 trays", "one batch each"], [`Every ${profile?.rinseEveryH ?? 4} h`, "automatic watering"], ["1–5 rating", "by verified evaluators"]].map(([k, val]) => (<div key={k} className="rounded-2xl border border-line bg-white/80 p-3"><dt className="text-lg font-bold text-forest-900">{k}</dt><dd className="text-[11px] text-stone-500">{val}</dd></div>))}
            </dl>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }} className="relative mx-auto w-full max-w-[560px]">
            <figure className="overflow-hidden rounded-[36px] border border-white bg-gradient-to-b from-stone-100 to-emerald-50 shadow-[0_40px_80px_-40px_rgba(8,27,20,0.55)]">
              <img src={CHAMBER_IMG} alt="The SproutSync three-tray chamber: clean water tank on top, three sprout trays and a used-water tank below" className="aspect-[7/5.4] w-full object-cover"/>
              <figcaption className="flex items-center justify-between gap-2 border-t border-line bg-white/90 px-5 py-3 text-[11px] text-stone-500"><span>Concept model · real-world testing still to come</span><span className="flex items-center gap-1.5 font-semibold text-emerald-700"><StatusDot pulse={!tel.stale} tone={tel.stale ? "amber" : "green"}/>Chamber concept</span></figcaption>
            </figure>
            <div className="absolute -left-4 top-10 hidden w-56 rounded-2xl bg-white p-3.5 shadow-2xl ss-float sm:block">
              <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-orange-50 text-orange-600"><Thermometer className="h-4 w-4"/></span><div><p className="text-[10px] font-semibold text-stone-500">Air warmth</p><p className="tabular text-base font-bold text-forest-900">{tel.reading.airTemp ?? "—"}°C</p></div><Badge tone={levelTone(air.level)} className="ml-auto">{air.word}</Badge></div>
            </div>
            <div className="absolute -right-3 bottom-24 hidden rounded-2xl bg-forest-900 px-4 py-3 text-white shadow-2xl sm:block" style={{ animation: "ss-float 7s ease-in-out infinite 1s" }}>
              <p className="flex items-center gap-1.5 text-[10px] font-semibold text-sprout-300"><Sparkles className="h-3 w-3"/>Just now</p>
              <p className="text-sm font-bold">Tray 2 is ready to harvest</p>
            </div>
            <div className="absolute -bottom-5 left-8 hidden items-center gap-2.5 rounded-full bg-white py-2 pl-2 pr-4 shadow-xl sm:flex">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-50 text-blue-600"><Droplets className="h-4 w-4"/></span>
              <span className="text-xs"><span className="block font-bold text-forest-900">Clean water {tel.reading.freshTank ?? "—"}%</span><span className="text-stone-500">about {tel.reading.freshTank === null ? "—" : ((tel.reading.freshTank / 100) * 25).toFixed(0)} litres left</span></span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Ecosystem */}
      <section id="how" className="scroll-mt-24 border-y border-line bg-white/60">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionTitle eyebrow="How SproutSync works" title="One shared record. Five connected roles." text="The machine, the grower, the quality checker, the buyers and the administrator all see the same information — each in their own simple view. Tap a role to follow how work moves between them."/>
          <Ecosystem className="mt-10"/>
        </div>
      </section>

      {/* Journey */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <SectionTitle eyebrow="From seed to sale" title="Six steps, start to finish" text={`A batch takes about ${profile?.growDays ?? 4} growing days plus ${profile?.turnaroundDays ?? 1} day to clean the tray. Grey steps are done by hand; green steps happen by themselves.`}/>
        <ol className="relative mt-12 grid gap-4 md:grid-cols-3 lg:grid-cols-6">
          <span className="absolute left-8 right-8 top-7 hidden h-0.5 bg-gradient-to-r from-emerald-200 via-sky-200 to-violet-200 lg:block"/>
          {JOURNEY.map((s, i) => (<li key={s.title} className="relative">
              <span className={cn("relative z-10 grid h-14 w-14 place-items-center rounded-2xl border-4 border-canvas text-white shadow-sm", s.tag === "Automatic" ? "bg-emerald-600" : s.tag === "Evaluator" ? "bg-blue-600" : s.tag === "Buyers" ? "bg-violet-600" : "bg-forest-900")}><s.icon className="h-6 w-6"/></span>
              <div className="mt-4 rounded-[22px] border border-line bg-white p-4">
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
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-sprout-300">See it live</p>
            <h2 className="mt-3 font-display text-[38px] font-semibold leading-[1.08] sm:text-[46px]">Your chamber, <em className="font-medium text-sprout-300">in your pocket.</em></h2>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-forest-100">The app shows your machine just like it looks in real life: clean water on top, Trays 3·2·1 in the middle, used water at the bottom. Watch it water a tray, see the growing day, and tap any part for details.</p>
            <div className="mt-7 grid max-w-lg grid-cols-2 gap-3">
              {LIVE_KEYS.map((k) => {
            const st = plainStatus(profile, k, tel.reading[k]);
            return (<div key={k} className="rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-forest-200">{PLAIN[k].name}<InfoTip dark>{PLAIN[k].why}</InfoTip></p>
                    <p className="tabular mt-1 text-2xl font-bold">{tel.reading[k] ?? "—"}<span className="ml-1 text-sm font-medium text-forest-300">{k === "freshTank" || k === "humidity" ? "%" : "°C"}</span></p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-forest-100"><span className={cn("h-1.5 w-1.5 rounded-full", toneDot(levelTone(st.level)))}/>{st.word}</p>
                    <Sparkline values={tel.recent.map((p) => (p as unknown as Record<string, number | null>)[k])} color="#D4F27A" height={26} className="mt-2" fill={false}/>
                  </div>);
        })}
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button variant="accent" iconRight={ArrowRight} onClick={() => navigate("/login?role=operator")}>Open the grower workspace</Button>
              <Button variant="ghost" icon={Smartphone} className="text-white hover:bg-white/10 hover:text-white" onClick={() => navigate("/app")}>Open the mobile preview</Button>
            </div>
          </div>
          <div className="relative">
            <ChamberTwin />
            <p className="mt-3 text-center text-[11px] text-forest-300">Public illustration · sign in for your recorded chamber conditions</p>
          </div>
        </div>
      </section>

      {/* Producers */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionTitle align="left" eyebrow="Fresh from verified growers" title="Buy sprouts near you" text="See price, stock and quality rating, then contact the grower directly. No account, cart or online payment."/>
          <Button variant="outline" iconRight={ArrowRight} onClick={() => navigate("/products")}>See all growers</Button>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{listings.map((l) => <ProducerCard key={l.operatorId} l={l} onOpen={() => navigate(`/products/${l.operator.serialId}`)}/>)}</div>
      </section>

      {/* Paths */}
      <section className="border-y border-line bg-white/60">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionTitle eyebrow="Pick your path" title="Where do you fit in?"/>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {([
            { icon: Sprout, title: "I grow sprouts", text: "Run a SproutSync chamber, watch your trays and sell to local buyers.", cta: "Join as a grower", to: "/register?role=operator", color: "bg-emerald-600", note: "Needs your controller serial number" },
            { icon: ClipboardCheck, title: "I check quality", text: "Score samples from growers and publish fair ratings buyers can trust.", cta: "Join as an evaluator", to: "/register?role=evaluator", color: "bg-blue-600", note: "Needs an accreditation or faculty ID" },
            { icon: ShoppingBasket, title: "I want to buy", text: "Find fresh sprouts from verified growers. No sign-up needed.", cta: "Browse fresh sprouts", to: "/products", color: "bg-violet-600", note: "Also in the mobile app" },
        ] as const).map((p) => (<div key={p.title} className="group flex flex-col rounded-[28px] border border-line bg-white p-6 transition hover:-translate-y-1 hover:shadow-[0_24px_50px_-30px_rgba(8,27,20,0.45)]">
                <span className={cn("grid h-12 w-12 place-items-center rounded-2xl text-white", p.color)}><p.icon className="h-6 w-6"/></span>
                <h3 className="mt-5 font-display text-2xl font-semibold text-forest-900">{p.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-stone-600">{p.text}</p>
                <p className="mt-4 flex items-center gap-1.5 text-[11px] text-stone-500"><BadgeCheck className="h-3.5 w-3.5"/>{p.note}</p>
                <Button className="mt-4 w-full" variant={p.to === "/products" ? "outline" : "primary"} iconRight={ArrowRight} onClick={() => navigate(p.to)}>{p.cta}</Button>
              </div>))}
          </div>
          <p className="mt-6 text-center text-sm text-stone-500"><ShieldCheck className="mr-1 inline h-4 w-4 text-amber-600"/>Administrator? <button className="font-semibold text-emerald-700 hover:underline" onClick={() => navigate("/admin")}>Open the secure console</button></p>
        </div>
      </section>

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

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-[36px] bg-forest-900 ss-grain px-6 py-14 text-center text-white sm:px-12">
          <div className="pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl"/>
          <div className="pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-sprout-300/15 blur-3xl"/>
          <Hand className="mx-auto h-8 w-8 text-sprout-300"/>
          <h2 className="relative mt-4 font-display text-[36px] font-semibold leading-tight sm:text-[46px]">Ready to grow with less guesswork?</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-forest-100">Create an account in a few minutes. An administrator checks every grower and evaluator before they can start.</p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button size="lg" variant="accent" iconRight={ArrowRight} onClick={() => navigate("/register")}>Get started</Button>
            <Button size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => navigate("/login")}>I already have an account</Button>
          </div>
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

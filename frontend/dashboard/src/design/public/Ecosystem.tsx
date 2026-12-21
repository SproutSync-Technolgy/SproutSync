import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ClipboardCheck, Eye, Layers, MapPin, ShieldCheck, ShoppingBasket, Sprout, type LucideIcon } from "lucide-react";
import { navigate } from "../lib/hooks";
import { Button, cn } from "../components/kit";
export type EcoNode = "chamber" | "operator" | "evaluator" | "buyer" | "admin";
export const ECO: Record<EcoNode, {
    title: string;
    role: string;
    icon: LucideIcon;
    x: number;
    y: number;
    color: string;
    does: string[];
    sees: string[];
    cta?: [
        string,
        string
    ];
}> = {
    chamber: { title: "The chamber", role: "Machine", icon: Layers, x: 13, y: 76, color: "bg-sky-500", does: ["Holds three separate growing trays", "Reports readings from connected sensors", "Tracks fresh and used water levels when sensors are available"], sees: ["Assigned trays and batches", "Last reported chamber status"], cta: ["View growing conditions", "/workspace/readings"] },
    operator: { title: "Grower", role: "Operator", icon: Sprout, x: 31, y: 36, color: "bg-emerald-600", does: ["Loads seeds and starts a batch on an empty tray", "Keeps the water tanks topped up and handles alerts", "Harvests, weighs the sprouts and sells them locally"], sees: ["Home with a live picture of the chamber", "My trays · Watering · Conditions · Alerts", "My store page that buyers see"], cta: ["Join as a grower", "/register?role=operator"] },
    evaluator: { title: "Quality checker", role: "Evaluator", icon: ClipboardCheck, x: 69, y: 36, color: "bg-blue-600", does: ["Takes quality-check requests from growers", "Scores a sample on 4 simple qualities", "Publishes a fair 1–5 rating"], sees: ["Check-request board (new → checking → rated)", "Grower profiles and history", "Batch records — view only"], cta: ["Join as an evaluator", "/register?role=evaluator"] },
    buyer: { title: "Buyers", role: "Public · no account", icon: ShoppingBasket, x: 87, y: 76, color: "bg-violet-600", does: ["Browse verified growers near them", "Compare price, stock and quality rating", "Contact the grower and pay at pickup"], sees: ["Fresh sprouts directory", "Grower store pages", "Android app"], cta: ["Browse fresh sprouts", "/products"] },
    admin: { title: "Administrator", role: "Governance", icon: ShieldCheck, x: 50, y: 9, color: "bg-amber-500", does: ["Approves new growers and evaluators", "Keeps listings honest and handles buyer reports", "Watches chamber health, settings and backups"], sees: ["Approvals and accounts", "Listings & reports", "Network health and audit trail"] },
};
export const ECO_LINKS: {
    from: EcoNode;
    to: EcoNode;
    label: string;
    lx?: number;
    ly?: number;
    hide?: boolean;
}[] = [
    { from: "chamber", to: "operator", label: "readings & alerts", lx: 15, ly: 56 },
    { from: "operator", to: "evaluator", label: "asks for a quality check", ly: 25 },
    { from: "evaluator", to: "buyer", label: "rating shows on store", lx: 85, ly: 56 },
    { from: "operator", to: "buyer", label: "store page · price · stock", lx: 56, ly: 63 },
    { from: "buyer", to: "admin", label: "report a listing", lx: 76, ly: 20 },
    { from: "admin", to: "operator", label: "approves accounts", lx: 32, ly: 18 },
    { from: "admin", to: "evaluator", label: "approves accounts", hide: true },
];
const ORDER: EcoNode[] = ["chamber", "operator", "evaluator", "buyer", "admin"];
/** Interactive map of how every role connects. Tap a role to see what they do and where their work goes. */
export function Ecosystem({ initial = "operator", you, showCta = true, className }: {
    initial?: EcoNode;
    you?: EcoNode;
    showCta?: boolean;
    className?: string;
}) {
    const [sel, setSel] = useState<EcoNode>(you ?? initial);
    const n = ECO[sel];
    const outgoing = ECO_LINKS.filter((l) => l.from === sel);
    const incoming = ECO_LINKS.filter((l) => l.to === sel);
    const lit = (l: (typeof ECO_LINKS)[number]) => l.from === sel || l.to === sel;
    return (<div className={cn("grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[1.35fr_1fr]", className)}>
      {/* Diagram (tablet & desktop) */}
      <div className="relative hidden aspect-[16/11] min-h-[380px] overflow-hidden rounded-[28px] border border-line bg-white ss-dots md:block">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {ECO_LINKS.map((l, i) => {
            const a = ECO[l.from], b = ECO[l.to];
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" strokeLinecap="round" stroke={lit(l) ? "#10B981" : "#D9DED4"} strokeWidth={lit(l) ? 2.5 : 1.5} className={lit(l) ? "ss-flow" : undefined}/>;
        })}
        </svg>
        {ECO_LINKS.map((l, i) => {
            if (l.hide)
                return null;
            const a = ECO[l.from], b = ECO[l.to];
            return (<span key={i} className={cn("absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold transition", lit(l) ? "bg-forest-900 text-white" : "bg-white text-stone-500 ring-1 ring-line")} style={{ left: `${l.lx ?? (a.x + b.x) / 2}%`, top: `${l.ly ?? (a.y + b.y) / 2}%` }}>{l.label}</span>);
        })}
        {ORDER.map((k) => {
            const node = ECO[k];
            const on = sel === k;
            return (<button key={k} onClick={() => setSel(k)} aria-pressed={on} className="group absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${node.x}%`, top: `${node.y}%` }}>
              <span className={cn("relative flex items-center gap-2.5 rounded-2xl border bg-white py-2 pl-2 pr-3.5 shadow-sm transition", on ? "scale-105 border-forest-900 shadow-[0_14px_30px_-14px_rgba(8,27,20,0.55)]" : "border-line group-hover:border-emerald-300")}>
                <span className={cn("grid h-9 w-9 place-items-center rounded-xl text-white", node.color)}><node.icon className="h-[18px] w-[18px]"/></span>
                <span className="text-left leading-tight"><span className="block text-sm font-bold text-forest-900">{node.title}</span><span className="block text-[10px] font-medium text-stone-500">{node.role}</span></span>
                {you === k && <span className="absolute -right-2 -top-2.5 flex items-center gap-1 rounded-full bg-sprout-300 px-2 py-0.5 text-[9px] font-bold text-forest-900 shadow"><MapPin className="h-2.5 w-2.5"/>You</span>}
              </span>
            </button>);
        })}
        <p className="absolute bottom-3 left-4 text-[11px] text-stone-500">Tap a role to follow its connections</p>
      </div>

      {/* Compact chain (phones) */}
      <div className="grid min-w-0 grid-cols-2 gap-2 [&>button]:min-w-0 [&>button]:text-xs [&>button:last-child]:col-span-2 [&>button:last-child]:justify-center sm:flex sm:flex-wrap md:hidden">
        {ORDER.map((k) => (<button key={k} onClick={() => setSel(k)} aria-pressed={sel === k} className={cn("flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-sm font-semibold transition", sel === k ? "border-forest-900 bg-forest-900 text-white" : "border-line bg-white text-forest-900")}>
            <span className={cn("grid h-7 w-7 place-items-center rounded-full text-white", ECO[k].color)}>{(() => { const I = ECO[k].icon; return <I className="h-3.5 w-3.5"/>; })()}</span>{ECO[k].title}
          </button>))}
      </div>

      {/* Detail panel */}
      <AnimatePresence mode="wait">
        <motion.div key={sel} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="flex min-w-0 flex-col rounded-[28px] bg-forest-900 p-4 text-white ss-grain sm:p-6">
          <div className="flex items-center gap-3">
            <span className={cn("grid h-12 w-12 place-items-center rounded-2xl text-white", n.color)}><n.icon className="h-6 w-6"/></span>
            <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sprout-300">{n.role}</p><p className="font-display text-2xl font-semibold">{n.title}{you === sel && <span className="ml-2 align-middle text-xs font-sans font-bold text-sprout-300">(you)</span>}</p></div>
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-wider text-forest-300">What they do</p>
          <ul className="mt-2 space-y-2">{n.does.map((d, i) => <li key={d} className="flex gap-2.5 text-sm text-forest-50"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/10 text-[10px] font-bold text-sprout-300">{i + 1}</span>{d}</li>)}</ul>
          <p className="mt-5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-forest-300"><Eye className="h-3.5 w-3.5"/>What they see</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{n.sees.map((s) => <span key={s} className="rounded-full bg-white/[0.08] px-2.5 py-1 text-xs text-forest-50 ring-1 ring-white/10">{s}</span>)}</div>
          {(outgoing.length > 0 || incoming.length > 0) && (<>
              <p className="mt-5 text-xs font-bold uppercase tracking-wider text-forest-300">Connected to</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {outgoing.map((l) => <li key={`o-${l.to}`} className="flex flex-wrap items-center gap-x-2 text-forest-50"><ArrowRight className="h-3.5 w-3.5 shrink-0 text-sprout-300"/>{l.label.charAt(0).toUpperCase() + l.label.slice(1)} → <button className="font-semibold text-white underline decoration-white/30 underline-offset-2" onClick={() => setSel(l.to)}>{ECO[l.to].title}</button></li>)}
                {incoming.map((l) => <li key={`i-${l.from}`} className="flex flex-wrap items-center gap-x-2 text-forest-50"><ArrowRight className="h-3.5 w-3.5 shrink-0 rotate-180 text-sky-300"/><button className="font-semibold text-white underline decoration-white/30 underline-offset-2" onClick={() => setSel(l.from)}>{ECO[l.from].title}</button> {l.label}</li>)}
              </ul>
            </>)}
          {showCta && n.cta && <div className="mt-auto pt-6"><Button variant="accent" iconRight={ArrowRight} onClick={() => navigate(n.cta![1])}>{n.cta[0]}</Button></div>}
        </motion.div>
      </AnimatePresence>
    </div>);
}

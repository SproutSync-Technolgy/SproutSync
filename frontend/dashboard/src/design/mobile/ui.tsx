import { createContext, useContext, useState, type ReactNode } from "react";
import { ArrowLeft, Bell, ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { RATING_CRITERIA, type Evaluation, type StaffRole } from "../lib/core";
import { cn } from "../components/kit";
/* ---------------- Screen model ---------------- */
export type SproutTab = "batches" | "evaluation" | "irrigation";
export type Screen = {
    id: "onboarding";
} | {
    id: "welcome";
} | {
    id: "ended";
    reason: "user" | "idle";
} | {
    id: "b-home";
} | {
    id: "b-search";
} | {
    id: "b-saved";
} | {
    id: "b-account";
} | {
    id: "b-detail";
    op: string;
} | {
    id: "b-contact";
    op: string;
} | {
    id: "b-ratings";
    op: string;
} | {
    id: "b-report";
    op: string;
} | {
    id: "b-help";
} | {
    id: "b-privacy";
} | {
    id: "b-states";
} | {
    id: "s-role";
} | {
    id: "s-login";
    role?: StaffRole;
} | {
    id: "s-forgot";
} | {
    id: "s-home";
} | {
    id: "s-sprout";
    tab?: SproutTab;
} | {
    id: "s-machine";
} | {
    id: "s-account";
} | {
    id: "s-batch";
    batch: string;
} | {
    id: "s-request-eval";
    batch: string;
} | {
    id: "s-harvest";
    batch: string;
} | {
    id: "s-maintenance";
    comp?: string;
} | {
    id: "s-notifications";
} | {
    id: "s-edit-profile";
} | {
    id: "s-reset-password";
} | {
    id: "s-ratings";
} | {
    id: "s-evaluate";
    evalId: string;
};
export interface DialogOpts {
    title: string;
    body?: ReactNode;
    tone?: "primary" | "danger" | "success" | "error";
    confirmLabel?: string;
    cancelLabel?: string | null;
    icon?: LucideIcon;
}
export interface MobileValue {
    screen: Screen;
    push: (s: Screen) => void;
    back: () => void;
    reset: (s: Screen) => void;
    ask: (o: DialogOpts) => Promise<boolean>;
    sheet: (title: string, content: (close: () => void) => ReactNode) => void;
    toast: (msg: string) => void;
    saved: string[];
    toggleSave: (id: string) => void;
    clearSaved: () => void;
}
export const MobileCtx = createContext<MobileValue | null>(null);
export const useMobile = () => { const m = useContext(MobileCtx); if (!m)
    throw new Error("useMobile outside MobileApp"); return m; };
/** Validation dialog: lists what needs fixing, then returns to the form. */
export const checkInput = (m: MobileValue, errors: string[]) => m.ask({
    title: "A few things to fix",
    body: <ul className="mt-1 space-y-1 text-left">{errors.map((e) => <li key={e} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-red-400"/>{e}</li>)}</ul>,
    tone: "error", confirmLabel: "Back to the form", cancelLabel: null,
});
/* ---------------- Mobile UI kit ---------------- */
export function MTop({ title, back, right, sub }: {
    title: ReactNode;
    back?: boolean;
    right?: ReactNode;
    sub?: ReactNode;
}) {
    const m = useMobile();
    return (<div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line/80 bg-canvas/90 px-4 py-3 backdrop-blur-md">
      {back && <button onClick={m.back} aria-label="Back" className="-ml-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-forest-900 ring-1 ring-line active:scale-95"><ArrowLeft className="h-5 w-5"/></button>}
      <div className="min-w-0 flex-1"><p className="truncate text-[18px] font-bold tracking-tight text-forest-900">{title}</p>{sub && <p className="truncate text-[11px] text-stone-500">{sub}</p>}</div>
      {right}
    </div>);
}
export function MBell({ count, dark }: {
    count: number;
    dark?: boolean;
}) {
    const m = useMobile();
    return (<button onClick={() => m.push({ id: "s-notifications" })} aria-label={`Notifications${count ? `, ${count} unread` : ""}`} className={cn("relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-95", dark ? "bg-white/10 text-white" : "bg-white text-forest-800 ring-1 ring-line")}>
      <Bell className="h-[18px] w-[18px]"/>
      {count > 0 && <span className={cn("absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white ring-2", dark ? "ring-forest-900" : "ring-canvas")}>{count > 9 ? "9+" : count}</span>}
    </button>);
}
export function MSection({ title, action, children, className }: {
    title?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return <section className={cn("px-4 pt-5", className)}>{title && <div className="mb-2.5 flex items-center justify-between gap-2"><p className="text-[15px] font-bold text-forest-900">{title}</p>{action}</div>}{children}</section>;
}
export type MTone = "green" | "amber" | "red" | "blue" | "gray" | "violet" | "cyan";
export const M_TONE: Record<MTone, string> = { green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-600", blue: "bg-blue-50 text-blue-700", gray: "bg-stone-100 text-stone-500", violet: "bg-violet-50 text-violet-700", cyan: "bg-cyan-50 text-cyan-700" };
export function MItem({ icon: Icon, title, sub, right, onClick, tone = "green", chevron, disabled }: {
    icon?: LucideIcon;
    title: ReactNode;
    sub?: ReactNode;
    right?: ReactNode;
    onClick?: () => void;
    tone?: MTone;
    chevron?: boolean;
    disabled?: boolean;
}) {
    const Comp = onClick ? "button" : "div";
    return (<Comp onClick={disabled ? undefined : onClick} disabled={onClick ? disabled : undefined} className={cn("flex w-full items-center gap-3 rounded-[20px] border border-line bg-white p-3 text-left", onClick && !disabled && "transition active:scale-[0.99] active:bg-canvas", disabled && "opacity-55")}>
      {Icon && <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-[14px]", M_TONE[tone])}><Icon className="h-[18px] w-[18px]"/></span>}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-forest-900">{title}</span>{sub && <span className="block truncate text-xs text-stone-500">{sub}</span>}</span>
      {right}
      {chevron && <ChevronRight className="h-4 w-4 shrink-0 text-stone-300"/>}
    </Comp>);
}
export function MSegment<T extends string>({ value, onChange, items, dark }: {
    value: T;
    onChange: (v: T) => void;
    items: {
        id: T;
        label: string;
        count?: number;
    }[];
    dark?: boolean;
}) {
    return (<div className={cn("flex rounded-full p-1", dark ? "bg-white/10" : "bg-forest-900/[0.06]")} role="tablist">
      {items.map((i) => {
            const on = value === i.id;
            return (<button key={i.id} role="tab" onClick={() => onChange(i.id)} aria-selected={on} className={cn("flex flex-1 items-center justify-center gap-1 rounded-full py-2 text-xs font-semibold transition", on ? (dark ? "bg-sprout-300 text-forest-900" : "bg-white text-forest-900 shadow-sm") : dark ? "text-forest-100" : "text-stone-500")}>
            {i.label}{i.count !== undefined && i.count > 0 && <span className={cn("rounded-full px-1.5 text-[10px] font-bold", on ? (dark ? "bg-forest-900 text-sprout-300" : "bg-forest-900 text-white") : dark ? "bg-white/15 text-white" : "bg-stone-200 text-stone-600")}>{i.count}</span>}
          </button>);
        })}
    </div>);
}
export function MField({ label, error, children, hint, optional }: {
    label: string;
    error?: string;
    children: ReactNode;
    hint?: string;
    optional?: boolean;
}) {
    return <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-forest-900">{label}{optional && <span className="ml-1 font-normal text-stone-500">(optional)</span>}</span>{children}{error ? <span className="mt-1 block text-xs text-red-600" role="alert">{error}</span> : hint ? <span className="mt-1 block text-xs text-stone-500">{hint}</span> : null}</label>;
}
export const mInput = (err?: string) => cn("h-12 w-full rounded-2xl border bg-white px-3.5 text-[15px] text-forest-900 outline-none transition placeholder:text-stone-400 focus:ring-4 disabled:bg-canvas disabled:text-stone-500", err ? "border-red-400 focus:ring-red-500/10" : "border-line focus:border-emerald-500 focus:ring-emerald-500/10");
export const mTextarea = (err?: string) => cn(mInput(err), "h-auto min-h-[110px] py-3 leading-relaxed");
export function MCard({ children, className, onClick }: {
    children: ReactNode;
    className?: string;
    onClick?: () => void;
}) {
    const Comp = onClick ? "button" : "div";
    return <Comp onClick={onClick} className={cn("block w-full rounded-[22px] border border-line bg-white p-4 text-left shadow-[0_10px_24px_-20px_rgba(14,42,32,0.35)]", onClick && "transition active:scale-[0.99]", className)}>{children}</Comp>;
}
export function MRows({ rows, className }: {
    rows: [
        ReactNode,
        ReactNode
    ][];
    className?: string;
}) {
    return (<dl className={cn("divide-y divide-line rounded-[20px] border border-line bg-white px-4", className)}>
      {rows.map(([k, val], i) => <div key={i} className="flex items-start justify-between gap-4 py-2.5"><dt className="shrink-0 text-xs text-stone-500">{k}</dt><dd className="min-w-0 text-right text-[13px] font-semibold text-forest-900">{val}</dd></div>)}
    </dl>);
}
/** Option row used inside bottom sheets. Pass `selected` for single-choice lists; omit it for plain actions. */
export function MOption({ label, sub, selected, onClick, icon: Icon }: {
    label: ReactNode;
    sub?: ReactNode;
    selected?: boolean;
    onClick: () => void;
    icon?: LucideIcon;
}) {
    const choice = selected !== undefined;
    return (<button onClick={onClick} role={choice ? "radio" : undefined} aria-checked={choice ? selected : undefined} className={cn("flex w-full items-center gap-3 rounded-[20px] border p-3 text-left transition", selected ? "border-forest-900 bg-white shadow-[0_10px_24px_-18px_rgba(8,27,20,0.6)]" : "border-line bg-white active:bg-canvas")}>
      {Icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-emerald-50 text-emerald-700"><Icon className="h-4 w-4"/></span>}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-forest-900">{label}</span>{sub && <span className="block truncate text-xs text-stone-500">{sub}</span>}</span>
      {choice ? <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", selected ? "border-forest-900" : "border-stone-300")}>{selected && <span className="h-2.5 w-2.5 rounded-full bg-forest-900"/>}</span> : <ChevronRight className="h-4 w-4 shrink-0 text-stone-300"/>}
    </button>);
}
/** Sticky action bar that stays above the tab bar while the screen scrolls. */
export function MActions({ children, className }: {
    children: ReactNode;
    className?: string;
}) {
    return <div className={cn("sticky bottom-0 z-10 mt-5 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur", className)}>{children}</div>;
}
export function MAccordion({ items }: {
    items: {
        q: string;
        a: ReactNode;
    }[];
}) {
    const [open, setOpen] = useState<number | null>(0);
    return (<div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-white">
      {items.map((it, i) => (<div key={it.q}>
          <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-forest-900">
            {it.q}<ChevronDown className={cn("h-4 w-4 shrink-0 text-stone-500 transition", open === i && "rotate-180")}/>
          </button>
          {open === i && <div className="-mt-1 px-4 pb-4 text-[13px] leading-relaxed text-stone-600">{it.a}</div>}
        </div>))}
    </div>);
}
/** Simple 1–5 score selector used for quality-check criteria. */
export function MScore({ value, onChange, label }: {
    value: number;
    onChange: (n: number) => void;
    label: string;
}) {
    return (<div className="flex gap-1.5" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (<button key={n} role="radio" aria-checked={value === n} aria-label={`${n} of 5`} onClick={() => onChange(n)} className={cn("h-10 flex-1 rounded-xl text-sm font-bold transition active:scale-95", value >= n && value > 0 ? "bg-forest-900 text-sprout-300" : "bg-forest-900/[0.06] text-stone-500")}>{n}</button>))}
    </div>);
}
/** Rating distribution (5→1) and per-quality averages for a set of finished quality checks. */
export function RatingBreakdown({ evals, avg }: {
    evals: Evaluation[];
    avg: number | null;
}) {
    const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: evals.filter((e) => e.rating === n).length }));
    const crit = RATING_CRITERIA.map((c) => {
        const vals = evals.map((e) => e.criteria?.[c]).filter((x): x is number => typeof x === "number");
        return { c, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
    });
    return (<div className="rounded-[22px] border border-line bg-white p-4">
      <div className="flex items-center gap-4">
        <div className="w-20 shrink-0 text-center">
          <p className="font-display text-[42px] font-semibold leading-none text-forest-900">{avg ? avg.toFixed(1) : "—"}</p>
          <p className="mt-1 text-[11px] text-stone-500">{evals.length} check{evals.length === 1 ? "" : "s"}</p>
        </div>
        <div className="min-w-0 flex-1 space-y-1" aria-label="Rating distribution">
          {dist.map((d) => (<div key={d.n} className="flex items-center gap-2 text-[11px] text-stone-500">
              <span className="w-2.5 font-semibold">{d.n}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-forest-900/[0.06]"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${evals.length ? (d.c / evals.length) * 100 : 0}%` }}/></div>
              <span className="w-3 text-right">{d.c}</span>
            </div>))}
        </div>
      </div>
      {evals.length > 0 && (<div className="mt-4 space-y-2.5 border-t border-line pt-3.5">
          {crit.map((c) => (<div key={c.c}>
              <div className="flex justify-between text-xs"><span className="text-stone-600">{c.c}</span><span className="font-semibold text-forest-900">{c.avg ? c.avg.toFixed(1) : "—"} / 5</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-forest-900/[0.06]"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${((c.avg ?? 0) / 5) * 100}%` }}/></div>
            </div>))}
        </div>)}
    </div>);
}

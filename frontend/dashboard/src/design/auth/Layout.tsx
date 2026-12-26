import { type ReactNode } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, ClipboardCheck, Lock, Mail, ShieldCheck, ShoppingBasket, Smartphone, Sparkles, Sprout, UserRound, type LucideIcon } from "lucide-react";
import { navigate } from "../lib/hooks";
import { ROLE_INFO, passwordStrength, type Role, type StaffRole } from "../lib/core";
import { CHAMBER_IMG, Callout, Logo, PHOTOS, SproutRating, cn } from "../components/kit";
const ROLE_ICON: Record<Role, LucideIcon> = { operator: Sprout, evaluator: ClipboardCheck, admin: ShieldCheck };
export function AuthLayout({ aside, children, wide }: {
    aside: ReactNode;
    children: ReactNode;
    wide?: boolean;
}) {
    return (<div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <aside className="relative hidden overflow-hidden bg-forest-900 ss-grain lg:block">{aside}</aside>
      <main className="flex min-h-dvh flex-col pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between px-4 py-4 sm:px-10 sm:py-5">
          <button type="button" onClick={() => navigate("/")} aria-label="SproutSync home" className="inline-flex min-h-11 items-center lg:hidden"><Logo size={36}/></button>
          <button type="button" onClick={() => navigate("/")} className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-600 transition hover:bg-white hover:text-forest-900"><ArrowLeft className="h-4 w-4"/>Back to home</button>
        </div>
        <div className="flex flex-1 items-start justify-center px-4 pb-8 pt-2 sm:px-10 sm:pb-10 lg:items-center lg:pt-0">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className={cn("w-full", wide ? "max-w-[540px]" : "max-w-[440px]")}>{children}</motion.div>
        </div>
        <p className="px-5 pb-6 text-center text-[11px] text-stone-500">SproutSync · secure access to your growing workspace</p>
      </main>
    </div>);
}
function AsideShell({ title, accent, children, foot }: {
    eyebrow?: string;
    title: string;
    accent: string;
    children: ReactNode;
    foot?: ReactNode;
}) {
    return (<div className="relative flex h-full min-h-dvh flex-col justify-between p-10 xl:p-14">
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl"/>
      <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-sprout-300/10 blur-3xl"/>
      <button onClick={() => navigate("/")} className="relative w-fit" aria-label="SproutSync home"><Logo size={40} light subtitle="Smart sprout growing"/></button>
      <div className="relative">
        <h2 className="max-w-md font-display text-[40px] font-semibold leading-[1.05] text-white xl:text-[46px]">{title} <em className="font-medium text-sprout-300">{accent}</em></h2>
        <div className="mt-8">{children}</div>
      </div>
      <div className="relative text-xs text-forest-200">{foot ?? "One shared record connects growers, quality evaluators, buyers and the administrator."}</div>
    </div>);
}
function Bullets({ items }: {
    items: string[];
}) {
    return <ul className="space-y-3">{items.map((t) => <li key={t} className="flex items-center gap-3 text-[15px] text-forest-50"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sprout-300 text-forest-900"><Check className="h-3.5 w-3.5"/></span>{t}</li>)}</ul>;
}
export function SignInAside({ role }: {
    role: Role | "staff";
}) {
    if (role === "evaluator")
        return (<AsideShell eyebrow="For evaluators" title="Fair quality checks," accent="in a few taps.">
      <Bullets items={ROLE_INFO.evaluator.does}/>
      <div className="relative mt-10 w-[340px]">
        <img src={PHOTOS.harvest} alt="" width={960} height={640} decoding="async" className="h-52 w-full rounded-[28px] object-cover ring-1 ring-white/10"/>
        <div className="absolute -bottom-8 left-6 right-6 rounded-2xl bg-white p-3.5 shadow-2xl">
          <div className="flex items-center justify-between"><p className="text-xs font-bold text-forest-900">Independent quality checks</p><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Rated</span></div>
          <SproutRating value={null} className="mt-1.5"/>
        </div>
      </div>
    </AsideShell>);
    if (role === "admin")
        return (<AsideShell eyebrow="For administrators" title="The whole network," accent="safely managed.">
      <Bullets items={ROLE_INFO.admin.does}/>
      <div className="mt-10 flex w-fit items-center gap-3 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10"><Lock className="h-5 w-5 text-sprout-300"/><p className="text-sm text-forest-100">Separate console with administrator access</p></div>
    </AsideShell>);
    if (role === "staff") {
        const roles: [LucideIcon, string, string][] = [
            [Sprout, "Growers", "Monitor chambers, watering cycles, and harvests"],
            [ClipboardCheck, "Quality evaluators", "Score batches independently from 1 to 5"],
            [ShoppingBasket, "Local buyers", "Browse published stores without an account"],
        ];
        return (<AsideShell eyebrow="SproutSync workspace" title="From seed to harvest," accent="all in one record.">
      <div className="relative mb-6 w-full max-w-[380px]">
        <img src={CHAMBER_IMG} alt="SproutSync automated sprout growing chamber" width={1200} height={800} decoding="async" className="h-44 w-full rounded-[24px] object-cover ring-1 ring-white/10"/>
      </div>
      <ul className="grid max-w-md gap-2.5">
        {roles.map(([Icon, t, d]) => (<li key={t} className="flex items-center gap-3.5 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sprout-300 text-forest-900"><Icon className="h-4 w-4"/></span>
            <span><span className="block text-sm font-semibold text-white">{t}</span><span className="text-xs text-forest-200">{d}</span></span>
          </li>))}
      </ul>
    </AsideShell>);
    }
    return (<AsideShell eyebrow="For growers" title="Your sprouts, watered on time —" accent="even when you're away.">
      <Bullets items={ROLE_INFO.operator.does}/>
      <div className="relative mt-10 w-[360px]">
        <img src={CHAMBER_IMG} alt="SproutSync automated sprout growing chamber" width={1200} height={800} decoding="async" className="h-56 w-full rounded-[28px] object-cover ring-1 ring-white/10"/>
        <div className="absolute -bottom-5 left-5 flex items-center gap-2 rounded-2xl bg-sprout-300 px-3.5 py-2.5 shadow-2xl"><Sparkles className="h-4 w-4 text-forest-900"/><p className="text-xs font-bold text-forest-900">From seed to harvest, all in one place</p></div>
      </div>
    </AsideShell>);
}
export function JoinAside({ role = "operator" }: { role?: StaffRole }) {
    const isGrower = role === "operator";
    const steps: [
        LucideIcon,
        string,
        string
    ][] = isGrower
        ? [
            [UserRound, "Create your account", "Sign up with Google or email & password"],
            [Sprout, "Enter farm & mobile details", "Add your controller serial and PH mobile"],
            [Smartphone, "Verify your 6-digit SMS code", "Quick one-time code sent to your phone"],
            [ShieldCheck, "Admin approves your chamber", "Unlock live monitoring and your store"],
        ]
        : [
            [UserRound, "Create your account", "Sign up with Google or email & password"],
            [ClipboardCheck, "Enter institution & ID", "Add your faculty or accreditation ID"],
            [Mail, "Verify your 6-digit email code", "Sent to your email (auto-verified with Google)"],
            [ShieldCheck, "Admin approves your credential", "Unlock the quality evaluation board"],
        ];
    return (<AsideShell eyebrow={isGrower ? "Join as a grower" : "Join as an evaluator"} title="Four clear steps" accent="to get started.">
      <ol className="relative space-y-5">
        <span className="absolute bottom-4 left-[19px] top-4 w-px bg-white/15"/>
        {steps.map(([Icon, t, d], i) => (<li key={t} className="relative flex items-center gap-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest-800 text-sprout-300 ring-4 ring-forest-900"><Icon className="h-[18px] w-[18px]"/></span>
            <span><span className="block text-[15px] font-semibold text-white">{i + 1}. {t}</span><span className="text-sm text-forest-200">{d}</span></span>
          </li>))}
      </ol>
    </AsideShell>);
}
export function RolePicker({ value, onChange, includeAdmin, size = "md" }: {
    value: Role;
    onChange: (r: Role) => void;
    includeAdmin?: boolean;
    size?: "md" | "lg";
}) {
    const roles: Role[] = includeAdmin ? ["operator", "evaluator", "admin"] : ["operator", "evaluator"];
    return (<div role="radiogroup" aria-label="Choose your role" className={cn("grid gap-2", roles.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {roles.map((r) => {
            const Icon = ROLE_ICON[r];
            const on = value === r;
            return (<button key={r} type="button" role="radio" aria-checked={on} onClick={() => onChange(r)} className={cn("relative flex flex-col items-start rounded-2xl border-2 text-left transition", size === "lg" ? "p-4" : "p-3", on ? "border-emerald-600 bg-white shadow-[0_10px_24px_-16px_rgba(4,120,87,0.6)]" : "border-transparent bg-white/70 ring-1 ring-line hover:bg-white")}>
            {on && <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-white"><Check className="h-3 w-3"/></span>}
            <span className={cn("grid h-9 w-9 place-items-center rounded-xl", on ? "bg-forest-900 text-sprout-300" : "bg-forest-900/[0.06] text-forest-700")}><Icon className="h-[18px] w-[18px]"/></span>
            <span className="mt-2 text-sm font-bold text-forest-900">{ROLE_INFO[r].title}</span>
            <span className="text-[11px] leading-snug text-stone-500">{r === "operator" ? "I grow sprouts" : r === "evaluator" ? "I check quality" : "I manage it all"}</span>
            {size === "lg" && <span className="mt-2 text-xs leading-relaxed text-stone-600">{ROLE_INFO[r].tagline} You'll need your <b className="font-semibold text-forest-900">{r === "operator" ? "controller serial number" : "accreditation or faculty ID"}</b>.</span>}
          </button>);
        })}
    </div>);
}
function ChooseAside() {
    const roles: [
        LucideIcon,
        string,
        string
    ][] = [[Sprout, "Growers", "Run a chamber, harvest and sell"], [ClipboardCheck, "Quality checkers", "Rate batches fairly, from 1 to 5"], [ShoppingBasket, "Buyers", "Browse without an account"]];
    return (<AsideShell eyebrow="Welcome back" title="One app," accent="a place for every role.">
      <ul className="grid max-w-md gap-3">
        {roles.map(([Icon, t, d]) => (<li key={t} className="flex items-center gap-3.5 rounded-2xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sprout-300 text-forest-900"><Icon className="h-5 w-5"/></span>
            <span><span className="block text-[15px] font-semibold text-white">{t}</span><span className="text-sm text-forest-200">{d}</span></span>
          </li>))}
      </ul>
    </AsideShell>);
}
export function SignInRoleStep() {
    const staff: StaffRole[] = ["operator", "evaluator"];
    return (<AuthLayout aside={<ChooseAside />}>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">Step 1 of 2 · Your role</p>
      <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-tight text-forest-900">Welcome back</h1>
      <p className="mt-1 text-sm text-stone-500">How do you use SproutSync? We'll open the right sign-in for you.</p>
      <ul className="mt-6 space-y-3" aria-label="Choose your role">
        {staff.map((r) => {
            const Icon = ROLE_ICON[r];
            const info = ROLE_INFO[r];
            return (<li key={r}><button type="button" onClick={() => navigate(`/login?role=${r}`)} className="group flex w-full items-center gap-4 rounded-[24px] bg-white p-4 text-left ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-24px_rgba(4,120,87,0.6)] hover:ring-emerald-300">
              <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", r === "operator" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700")}><Icon className="h-6 w-6"/></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2"><span className="text-base font-bold text-forest-900">{info.short}</span><span className="rounded-full bg-canvas px-2 py-0.5 text-[10px] font-semibold text-stone-500 ring-1 ring-line">{info.title}</span></span>
                <span className="mt-0.5 block text-sm text-stone-500">{info.tagline}</span>
              </span>
              <ArrowRight className="h-5 w-5 shrink-0 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"/>
            </button></li>);
        })}
      </ul>
      <p className="mt-6 text-center text-sm text-stone-500">New to SproutSync? <button type="button" onClick={() => navigate("/register")} className="font-semibold text-emerald-700 hover:underline">Create an account</button></p>
      <Callout tone="gray" icon={ShoppingBasket} className="mt-4">Buying sprouts? You don't need an account — <button type="button" className="font-semibold text-emerald-700 underline" onClick={() => navigate("/products")}>browse fresh sprouts</button>.</Callout>
    </AuthLayout>);
}
export function StrengthMeter({ value }: {
    value: string;
}) {
    const s = passwordStrength(value);
    const colors = ["bg-stone-200", "bg-red-500", "bg-amber-500", "bg-emerald-500", "bg-emerald-600"];
    return (<div className="mt-2" aria-live="polite">
      <div className="flex gap-1">{[1, 2, 3, 4].map((i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i <= s.score ? colors[s.score] : "bg-stone-200")}/>)}</div>
      <p className="mt-1 text-[11px] text-stone-500">Strength: <span className="font-semibold text-forest-900">{value ? s.label : "—"}</span> · 8+ characters with a capital letter, a small letter and a number</p>
    </div>);
}

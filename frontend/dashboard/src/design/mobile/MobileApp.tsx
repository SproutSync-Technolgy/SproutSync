import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, Cpu, Heart, Home, Info, Layers, LogOut, Monitor, Search, ShieldCheck, ShoppingBasket, Smartphone, Sprout, Thermometer, Timer, UserRound, X, XCircle, type LucideIcon, } from "lucide-react";
import { navigate, useIdleTimer, wait } from "../lib/hooks";
import { useStore, userById } from "../lib/store";
import { ROLE_INFO, maskEmail, v, type StaffRole } from "../lib/core";
import { supabase } from "../../supabase";
import { Button, Logo, OtpInput, PHOTOS, cn } from "../components/kit";
import { MField, MobileCtx, mInput, useMobile, type DialogOpts, type MobileValue, type Screen } from "./ui";
import { BuyerScreen } from "./BuyerScreens";
import { StaffScreen } from "./StaffScreens";
/* ---------------- Floating tab bar ---------------- */
function NavBar({ items, active, onPick }: {
    items: {
        id: string;
        label: string;
        icon: LucideIcon;
        badge?: number;
    }[];
    active: string;
    onPick: (id: string) => void;
}) {
    return (<nav className="shrink-0 px-3 pb-3 pt-2" aria-label="App">
      <div className="flex gap-1 rounded-[26px] bg-forest-900 p-1.5 shadow-[0_18px_36px_-16px_rgba(8,27,20,0.75)]">
        {items.map((t) => {
            const on = active === t.id;
            return (<button key={t.id} onClick={() => onPick(t.id)} aria-current={on ? "page" : undefined} className={cn("relative flex flex-1 flex-col items-center gap-0.5 rounded-[20px] py-2 transition", on ? "bg-sprout-300 text-forest-900" : "text-forest-200 active:bg-white/10")}>
              <t.icon className="h-[19px] w-[19px]"/>
              <span className="text-[10.5px] font-semibold">{t.label}</span>
              {t.badge ? <span className="absolute right-[24%] top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-forest-900"/> : null}
            </button>);
        })}
      </div>
    </nav>);
}
/* ---------------- Root ---------------- */
const BUYER_TABS = [{ id: "b-home", label: "Home", icon: Home }, { id: "b-search", label: "Search", icon: Search }, { id: "b-saved", label: "Saved", icon: Heart }, { id: "b-account", label: "Account", icon: UserRound }] as const;
const STAFF_TABS: Record<StaffRole, {
    id: string;
    label: string;
    icon: LucideIcon;
}[]> = {
    operator: [{ id: "s-home", label: "Home", icon: Home }, { id: "s-sprout", label: "Trays", icon: Layers }, { id: "s-machine", label: "Machine", icon: Cpu }, { id: "s-account", label: "Account", icon: UserRound }],
    evaluator: [{ id: "s-home", label: "Home", icon: Home }, { id: "s-sprout", label: "Requests", icon: ClipboardCheck }, { id: "s-machine", label: "Conditions", icon: Thermometer }, { id: "s-account", label: "Account", icon: UserRound }],
};
const STAFF_IDS = ["s-home", "s-sprout", "s-machine", "s-account"];
const AUTH_SCREENS = ["s-role", "s-login", "s-forgot"];
function MobileRoot() {
    const { db, me, actions } = useStore();
    const [stack, setStack] = useState<Screen[]>(() => [me && me.role !== "admin" ? { id: "s-home" } : { id: "onboarding" }]);
    const [dialog, setDialog] = useState<(DialogOpts & {
        resolve: (b: boolean) => void;
    }) | null>(null);
    const [sheet, setSheet] = useState<{
        title: string;
        content: (close: () => void) => ReactNode;
    } | null>(null);
    const [toastMsg, setToastMsg] = useState<string | null>(null);
    const [saved, setSaved] = useState<string[]>(() => {
        try {
            return JSON.parse(localStorage.getItem("sproutsync.saved") ?? "[]");
        }
        catch {
            return [];
        }
    });
    const scroller = useRef<HTMLDivElement>(null);
    const screen = stack[stack.length - 1];
    const staff = !!me && me.role !== "admin";
    useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [stack.length, screen.id]);
    useEffect(() => { try{localStorage.setItem("sproutsync.saved", JSON.stringify(saved));}catch{setToastMsg("Saved for this session only; browser storage is unavailable.");} }, [saved]);
    // If the session ends elsewhere, leave protected staff screens.
    useEffect(() => {
        if (!staff && screen.id.startsWith("s-") && !AUTH_SCREENS.includes(screen.id))
            setStack([{ id: "welcome" }]);
    }, [staff, screen.id]);
    const toast = useCallback((msg: string) => { setToastMsg(msg); setTimeout(() => setToastMsg(null), 2600); }, []);
    const value: MobileValue = {
        screen,
        push: (s) => setStack((st) => [...st, s]),
        back: () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)),
        reset: (s) => setStack([s]),
        ask: (o) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })),
        sheet: (title, content) => setSheet({ title, content }),
        toast,
        saved,
        toggleSave: (id) => { const has = saved.includes(id); toast(has ? "Removed from saved" : "Saved on this phone"); setSaved((s) => (has ? s.filter((x) => x !== id) : [...s, id])); },
        clearSaved: () => { setSaved([]); toast("Saved growers cleared"); },
    };
    const idle = useIdleTimer({ timeoutMs: db.settings.sessionTimeoutMin * 60000, warnMs: 60000, enabled: staff && screen.id.startsWith("s-"), onTimeout: async () => { await actions.signOut("idle"); actions.clearSignOut(); setStack([{ id: "ended", reason: "idle" }]); } });
    const unread = staff ? db.notices.filter((n) => (n.to === me!.id || n.to === `role:${me!.role}`) && !n.readBy.includes(me!.id)).length : 0;
    const buyerTab = BUYER_TABS.find((t) => t.id === screen.id)?.id ?? (screen.id.startsWith("b-") ? stack.slice().reverse().find((s) => BUYER_TABS.some((t) => t.id === s.id))?.id ?? "b-home" : null);
    const staffTab = STAFF_IDS.includes(screen.id) ? screen.id : screen.id.startsWith("s-") && !AUTH_SCREENS.includes(screen.id) ? stack.slice().reverse().find((s) => STAFF_IDS.includes(s.id))?.id ?? "s-home" : null;
    let body: ReactNode;
    if (screen.id === "onboarding")
        body = <Onboarding />;
    else if (screen.id === "welcome")
        body = <Welcome />;
    else if (screen.id === "ended")
        body = <Ended reason={screen.reason}/>;
    else if (screen.id === "s-role")
        body = <RoleStep />;
    else if (screen.id === "s-login")
        body = <StaffLogin role={screen.role}/>;
    else if (screen.id === "s-forgot")
        body = <StaffForgot />;
    else if (screen.id.startsWith("b-"))
        body = <BuyerScreen />;
    else
        body = <StaffScreen />;
    const close = (val: boolean) => { dialog?.resolve(val); setDialog(null); };
    const DIcon = dialog?.icon ?? (dialog?.tone === "success" ? CheckCircle2 : dialog?.tone === "error" ? XCircle : dialog?.tone === "danger" ? LogOut : Info);
    return (<MobileCtx.Provider value={value}>
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas font-sans text-forest-900">
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <AnimatePresence mode="wait"><motion.div key={`${stack.length}:${JSON.stringify(screen)}`} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="min-h-full pb-6">{body}</motion.div></AnimatePresence>
        </div>
        {buyerTab && <NavBar items={[...BUYER_TABS]} active={buyerTab} onPick={(id) => setStack([{ id } as Screen])}/>}
        {staffTab && staff && <NavBar items={STAFF_TABS[me!.role as StaffRole].map((t) => ({ ...t, badge: t.id === "s-home" ? unread : 0 }))} active={staffTab} onPick={(id) => setStack([{ id } as Screen])}/>}

        <AnimatePresence>
          {toastMsg && (<motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-x-5 bottom-28 z-40 flex items-center gap-2 rounded-full bg-forest-900 px-4 py-3 text-xs font-semibold text-white shadow-xl" role="status">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sprout-300"/><span className="min-w-0 flex-1 truncate">{toastMsg}</span>
            </motion.div>)}
        </AnimatePresence>

        <AnimatePresence>
          {sheet && (<motion.div className="absolute inset-0 z-40 flex items-end bg-forest-950/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
              <motion.div role="dialog" aria-label={sheet.title} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }} className="max-h-[82%] w-full overflow-y-auto rounded-t-[30px] bg-canvas p-5 pb-7">
                <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-stone-300"/>
                <div className="mb-4 flex items-center justify-between gap-3"><p className="text-[17px] font-bold text-forest-900">{sheet.title}</p><button onClick={() => setSheet(null)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-white ring-1 ring-line"><X className="h-4 w-4"/></button></div>
                {sheet.content(() => setSheet(null))}
              </motion.div>
            </motion.div>)}
        </AnimatePresence>

        <AnimatePresence>
          {(dialog || idle.warning) && (<motion.div className="absolute inset-0 z-50 grid place-items-center bg-forest-950/55 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div role="alertdialog" aria-modal="true" initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }} className="w-full rounded-[28px] bg-white p-6 text-center shadow-2xl">
                {idle.warning && !dialog ? (<>
                    <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600"><Timer className="h-6 w-6"/></span>
                    <p className="mt-3 text-base font-bold text-forest-900">Still there?</p>
                    <p className="mt-1 text-sm text-stone-600">We'll sign you out in {idle.secondsLeft} s to keep your account safe.</p>
                    <div className="mt-5 grid gap-2"><Button block onClick={idle.stay}>Keep me signed in</Button><Button block variant="ghost" onClick={async () => { await actions.signOut("user"); actions.clearSignOut(); setStack([{ id: "ended", reason: "user" }]); }}>Sign out</Button></div>
                  </>) : dialog && (<>
                    <span className={cn("mx-auto grid h-12 w-12 place-items-center rounded-full", dialog.tone === "success" ? "bg-emerald-50 text-emerald-600" : dialog.tone === "error" || dialog.tone === "danger" ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700")}><DIcon className="h-6 w-6"/></span>
                    <p className="mt-3 text-base font-bold text-forest-900">{dialog.title}</p>
                    {dialog.body && <div className="mt-1 text-sm leading-relaxed text-stone-600">{dialog.body}</div>}
                    <div className="mt-5 grid gap-2"><Button block variant={dialog.tone === "danger" ? "danger" : "primary"} onClick={() => close(true)}>{dialog.confirmLabel ?? "Confirm"}</Button>{dialog.cancelLabel !== null && <Button block variant="ghost" onClick={() => close(false)}>{dialog.cancelLabel ?? "Cancel"}</Button>}</div>
                  </>)}
              </motion.div>
            </motion.div>)}
        </AnimatePresence>
      </div>
    </MobileCtx.Provider>);
}
/* ---------------- Onboarding, welcome, auth ---------------- */
function BackButton() {
    const m = useMobile();
    return <button onClick={m.back} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-white text-forest-900 ring-1 ring-line active:scale-95"><ArrowLeft className="h-5 w-5"/></button>;
}
const SLIDES = [
    { img: PHOTOS.market, kicker: "Find", title: "Fresh sprouts from growers near you", text: "Every grower is checked and approved before they appear." },
    { img: PHOTOS.harvest, kicker: "Compare", title: "See price, stock and a fair rating", text: "Quality ratings come from independent evaluators — not the grower." },
    { img: PHOTOS.packed, kicker: "Connect", title: "Message the grower, pay at pickup", text: "No cart and no online payment. You deal with the grower directly." },
];
function Onboarding() {
    const m = useMobile();
    const [i, setI] = useState(0);
    const s = SLIDES[i];
    return (<div className="flex min-h-full flex-col">
      <div className="relative mx-3 mt-2 overflow-hidden rounded-[32px]">
        <motion.img key={i} src={s.img} alt="" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }} className="aspect-[4/4.3] w-full object-cover"/>
        <div className="absolute inset-0 bg-gradient-to-t from-forest-900/70 via-transparent to-transparent"/>
        <button onClick={() => m.reset({ id: "welcome" })} className="absolute right-3 top-3 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-forest-900 backdrop-blur">Skip</button>
        <span className="absolute bottom-4 left-4 rounded-full bg-sprout-300 px-3 py-1 text-[11px] font-bold text-forest-900">{i + 1} · {s.kicker}</span>
      </div>
      <div className="px-6 pt-6">
        <h1 className="font-display text-[30px] font-semibold leading-[1.08] text-forest-900">{s.title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-stone-600">{s.text}</p>
      </div>
      <div className="mt-auto px-6 pb-6 pt-8">
        <div className="mb-5 flex justify-center gap-1.5">{SLIDES.map((_, k) => <span key={k} className={cn("h-2 rounded-full transition-all", k === i ? "w-7 bg-forest-900" : "w-2 bg-stone-300")}/>)}</div>
        <Button block size="lg" iconRight={ArrowRight} onClick={() => (i < 2 ? setI(i + 1) : m.reset({ id: "welcome" }))}>{i < 2 ? "Next" : "Get started"}</Button>
      </div>
    </div>);
}
function ChoiceCard({ icon: Icon, title, text, onClick, primary }: {
    icon: LucideIcon;
    title: string;
    text: string;
    onClick: () => void;
    primary?: boolean;
}) {
    return (<button onClick={onClick} className={cn("flex w-full items-center gap-3.5 rounded-[24px] p-4 text-left transition active:scale-[0.99]", primary ? "bg-forest-900 text-white shadow-[0_16px_30px_-18px_rgba(8,27,20,0.8)]" : "bg-white text-forest-900 ring-1 ring-line")}>
      <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", primary ? "bg-sprout-300 text-forest-900" : "bg-emerald-50 text-emerald-700")}><Icon className="h-5 w-5"/></span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold">{title}</span><span className={cn("block text-xs leading-snug", primary ? "text-forest-200" : "text-stone-500")}>{text}</span></span>
      <ArrowRight className={cn("h-5 w-5 shrink-0", primary ? "text-sprout-300" : "text-stone-300")}/>
    </button>);
}
function Welcome() {
    const m = useMobile();
    return (<div className="flex min-h-full flex-col">
      <div className="relative mx-3 mt-2 overflow-hidden rounded-[32px] bg-forest-900 px-5 pb-7 pt-5 text-white">
        <img src={PHOTOS.harvest} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40"/>
        <div className="absolute inset-0 bg-gradient-to-b from-forest-900/40 via-forest-900/70 to-forest-900"/>
        <div className="relative">
          <Logo size={38} light subtitle="Fresh sprouts, verified growers"/>
          <h1 className="mt-20 font-display text-[34px] font-semibold leading-[1.04]">Fresh sprouts, <em className="font-medium text-sprout-300">closer to you.</em></h1>
          <p className="mt-2 text-sm leading-relaxed text-forest-100">Find approved local growers — or keep an eye on your own chamber.</p>
        </div>
      </div>
      <div className="mt-auto space-y-2.5 px-4 pb-5 pt-6">
        <p className="px-1 text-xs font-semibold text-stone-500">How will you use SproutSync?</p>
        <ChoiceCard primary icon={ShoppingBasket} title="I'm buying sprouts" text="Browse growers near you. No account needed." onClick={() => m.reset({ id: "b-home" })}/>
        <ChoiceCard icon={Sprout} title="I grow or check sprouts" text="Sign in as a grower or a quality checker." onClick={() => m.push({ id: "s-role" })}/>
        <p className="pt-1 text-center text-[11px] text-stone-500">Grower and evaluator accounts are approved by the administrator.</p>
      </div>
    </div>);
}
function RoleStep() {
    const m = useMobile();
    const roles: {
        id: StaffRole;
        icon: LucideIcon;
        tone: string;
    }[] = [{ id: "operator", icon: Sprout, tone: "bg-emerald-50 text-emerald-700" }, { id: "evaluator", icon: ClipboardCheck, tone: "bg-blue-50 text-blue-700" }];
    return (<div className="flex min-h-full flex-col px-5 pt-4">
      <BackButton />
      <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">Step 1 of 2 · Your role</p>
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-forest-900">Which one are you?</h1>
      <p className="mt-1.5 text-sm text-stone-500">We'll open the right tools after you sign in.</p>
      <div className="mt-6 space-y-3">
        {roles.map((r) => {
            const info = ROLE_INFO[r.id];
            return (<button key={r.id} onClick={() => m.push({ id: "s-login", role: r.id })} className="w-full rounded-[24px] bg-white p-4 text-left ring-1 ring-line transition active:scale-[0.99]">
              <div className="flex items-center gap-3">
                <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", r.tone)}><r.icon className="h-6 w-6"/></span>
                <span className="min-w-0 flex-1"><span className="block text-base font-bold text-forest-900">{info.short}</span><span className="block text-xs text-stone-500">{info.title} account</span></span>
                <ArrowRight className="h-5 w-5 shrink-0 text-stone-300"/>
              </div>
              <p className="mt-3 text-[13px] font-medium text-forest-800">“{info.tagline}”</p>
              <ul className="mt-2 space-y-1">{info.does.map((d) => <li key={d} className="flex gap-2 text-xs text-stone-500"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"/>{d}</li>)}</ul>
            </button>);
        })}
      </div>
      <div className="mt-auto pb-6 pt-6">
        <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-200"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0"/>Administrators sign in from the web admin console, using their configured authentication factors.</div>
      </div>
    </div>);
}

function StaffLogin({ role = "operator" }: {
    role?: StaffRole;
}) {
    const m = useMobile();
    const { db, actions } = useStore();
    const [email, setEmail] = useState("");
    const [pw, setPw] = useState("");
    const [show, setShow] = useState(false);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const info = ROLE_INFO[role];
    const RoleIcon = role === "operator" ? Sprout : ClipboardCheck;
    const errs = { email: v.email(email), pw: pw ? "" : "Type your password." };
    const submit = async () => {
        setTouched(true);
        if (errs.email || errs.pw)
            return m.ask({ title: "A few things to fix", body: "Type a valid email address and your password.", tone: "error", confirmLabel: "Back to the form", cancelLabel: null });
        setBusy(true);
        await wait(800);
        setBusy(false);
        const r = await actions.signIn(email, pw);
        if (!r.ok)
            return m.ask({ title: "Couldn't sign you in", body: r.error, tone: "error", confirmLabel: "Try again", cancelLabel: null });
        m.toast(r.message ?? "Signed in");
        navigate("/app");
        window.location.reload();
    };
    return (<div className="px-5 pt-4">
      <BackButton />
      <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">Step 2 of 2 · Sign in</p>
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-forest-900">Welcome back</h1>
      <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-white p-2.5 ring-1 ring-line">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-forest-900 text-sprout-300"><RoleIcon className="h-4 w-4"/></span>
        <p className="min-w-0 flex-1 text-sm text-stone-600">Signing in as a <b className="font-semibold text-forest-900">{info.short.toLowerCase()}</b></p>
        <button onClick={m.back} className="px-2 text-xs font-semibold text-emerald-700">Change</button>
      </div>
      <></>
      <div className="mt-5 space-y-4">
        <MField label="Email" error={touched ? errs.email : ""}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" className={mInput(touched ? errs.email : "")}/></MField>
        <MField label="Password" error={touched ? errs.pw : ""}><div className="relative"><input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" className={cn(mInput(touched ? errs.pw : ""), "pr-16")}/><button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-emerald-700">{show ? "Hide" : "Show"}</button></div></MField>
        <button onClick={() => m.push({ id: "s-forgot" })} className="text-sm font-semibold text-emerald-700">Forgot password?</button>
        <Button block size="lg" loading={busy} onClick={submit}>Sign in</Button>
        
      </div>
    </div>);
}
function StaffForgot() { const m = useMobile(); const [email,setEmail] = useState(""); const [sent,setSent] = useState(false); const [busy,setBusy] = useState(false); return <div className="px-5 pt-4"><BackButton/><h1 className="mt-6 font-display text-[28px] font-semibold text-forest-900">Forgot your password?</h1><p className="mt-2 text-sm text-stone-500">We’ll send a secure reset link to your email.</p><div className="mt-6 space-y-4"><MField label="Email"><input type="email" value={email} onChange={e=>setEmail(e.target.value)} className={mInput()}/></MField><Button block loading={busy} onClick={async()=>{if(v.email(email))return m.toast(v.email(email));setBusy(true);const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+"/reset-password"});setBusy(false);if(error)m.toast(error.message);else setSent(true);}}>Send reset link</Button>{sent&&<p role="status" className="text-sm text-emerald-700">If this address has an account, a reset link is on its way.</p>}</div></div>; }
function Ended({ reason }: {
    reason: "user" | "idle";
}) {
    const m = useMobile();
    return (<div className="flex min-h-full flex-col items-center justify-center px-8 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-forest-900 text-sprout-300">{reason === "idle" ? <Timer className="h-8 w-8"/> : <LogOut className="h-8 w-8"/>}</span>
      <h1 className="mt-5 font-display text-2xl font-semibold text-forest-900">{reason === "idle" ? "Signed out for safety" : "You're signed out"}</h1>
      <p className="mt-2 text-sm text-stone-600">{reason === "idle" ? "Nothing happened for a while, so we signed you out to protect your account." : "You've signed out of SproutSync on this phone."}</p>
      <Button className="mt-8" block size="lg" onClick={() => m.reset({ id: "welcome" })}>Continue</Button>
    </div>);
}
/* ---------------- Page with device frame ---------------- */
function useSmall() {
    const [small, setSmall] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
    useEffect(() => { const h = () => setSmall(window.innerWidth < 640); window.addEventListener("resize", h); return () => window.removeEventListener("resize", h); }, []);
    return small;
}
export function MobilePage() {
    const small = useSmall();
    if (small)
        return <div className="h-[100dvh]"><MobileRoot /></div>;
    return (<div className="min-h-screen bg-forest-950 text-white ss-grain">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
        <button onClick={() => navigate("/")}><Logo light subtitle="Mobile app preview"/></button>
        <div className="flex gap-2"><Button size="sm" variant="ghost" icon={Monitor} className="text-forest-100 hover:bg-white/10 hover:text-white" onClick={() => navigate("/")}>Website</Button><Button size="sm" variant="accent" onClick={() => navigate("/login")}>Web sign in</Button></div>
      </div>
      <div className="mx-auto flex max-w-7xl items-start justify-center gap-10 px-6 pb-12">
        <aside className="hidden w-80 pt-10 lg:block">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-sprout-300">One app · every role</p>
          <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.08]">Buyers browse. Growers and checkers get to work.</h1>
          <div className="mt-6 space-y-3 text-sm">
            <Mode icon={ShoppingBasket} title="Buyers · no account" text="Browse approved growers, compare price, stock and ratings, save favourites and contact sellers directly. No cart or payment."/>
            <Mode icon={Sprout} title="Growers" text="Home with water left and every tray's day, watering, machine health, repairs, quality-check requests and alerts."/>
            <Mode icon={ClipboardCheck} title="Quality checkers" text="Requests from growers, batch details and a guided 1–5 rating with four simple qualities."/>
          </div>
        </aside>
        <div className="relative shrink-0 rounded-[54px] border-[10px] border-[#07130E] bg-[#07130E] shadow-[0_40px_90px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/10" style={{ width: 410, height: "min(864px, calc(100vh - 110px))" }}>
          <div className="absolute left-1/2 top-2 z-[60] h-6 w-28 -translate-x-1/2 rounded-full bg-[#07130E]"/>
          <div className="h-full overflow-hidden rounded-[44px] bg-canvas pt-8"><MobileRoot /></div>
        </div>
        <aside className="hidden w-72 pt-10 xl:block">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-sprout-300">Try these</p>
          <ul className="mt-3 space-y-2.5 text-sm text-forest-100">
            {["I'm buying sprouts → open a grower → report the listing. It lands in the admin's Listings & reports.", "I grow sprouts → Grower → Trays → B-013 → ask for a quality check. It lands on the evaluator's board.", "Sign in as a quality checker → open a request → score it 1–5. The grower's public rating updates.", "Grower → Machine → Valve 2 alert → 'I'm on it', or send a repair request with a photo.", "Grower → Home → Water now, and watch the machine check its tanks first.", "Leave the app alone for a while to see the safety sign-out."].map((t) => <li key={t} className="flex gap-2.5"><Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-sprout-300"/>{t}</li>)}
          </ul>
          <p className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-3 text-[11px] leading-relaxed text-forest-200">Uses the same permitted records as the web workspace. This is the browser companion; native device features need the installed app.</p>
        </aside>
      </div>
    </div>);
}
function Mode({ icon: Icon, title, text }: {
    icon: LucideIcon;
    title: string;
    text: string;
}) {
    return <div className="flex gap-3 rounded-[22px] border border-white/10 bg-white/[0.04] p-3.5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sprout-300 text-forest-900"><Icon className="h-[18px] w-[18px]"/></span><div><p className="font-semibold text-white">{title}</p><p className="mt-0.5 text-xs leading-relaxed text-forest-200">{text}</p></div></div>;
}

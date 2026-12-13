import { useStore } from "../lib/store";
import { useState, type ReactNode } from "react";
import { ArrowRight, Menu, MessageCircle, Phone, X } from "lucide-react";
import { navigate, useRoute } from "../lib/hooks";
import { Button, DemoBanner, Logo, Modal, cn } from "../components/kit";
/** Scrolls to the "How it works" section, from any public page. */
export function goHow() {
    if (window.location.pathname === "/")
        document.getElementById("how")?.scrollIntoView({ behavior: "smooth", block: "start" });
    else {
        navigate("/");
        setTimeout(() => document.getElementById("how")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    }
}
const LINKS: {
    label: string;
    to?: string;
    onClick?: () => void;
}[] = [
    { label: "Home", to: "/" },
    { label: "How it works", onClick: goHow },
    { label: "Fresh sprouts", to: "/products" },
    { label: "System design", to: "/system" },
];
export function PublicHeader() {
    const path = useRoute();
    const [open, setOpen] = useState(false);
    const go = (l: (typeof LINKS)[number]) => { setOpen(false); if (l.onClick)
        l.onClick();
    else if (l.to)
        navigate(l.to); };
    return (<>
      <DemoBanner />
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <button onClick={() => navigate("/")} aria-label="SproutSync home"><Logo size={36}/></button>
          <nav className="hidden items-center gap-1 rounded-full border border-line bg-white/70 p-1 md:flex" aria-label="Main">
            {LINKS.map((l) => {
            const on = !!l.to && (path === l.to || (l.to !== "/" && path.startsWith(`${l.to}/`)));
            return <button key={l.label} onClick={() => go(l)} aria-current={on ? "page" : undefined} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold transition", on ? "bg-forest-900 text-white" : "text-stone-600 hover:bg-forest-900/[0.05] hover:text-forest-900")}>{l.label}</button>;
        })}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate("/login")} className="hidden sm:inline-flex">Sign in</Button>
            <Button size="sm" iconRight={ArrowRight} onClick={() => navigate("/register")}>Get started</Button>
            <button onClick={() => setOpen((o) => !o)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} className="grid h-10 w-10 place-items-center rounded-full text-stone-600 hover:bg-white md:hidden">{open ? <X className="h-5 w-5"/> : <Menu className="h-5 w-5"/>}</button>
          </div>
        </div>
        {open && (<nav className="border-t border-line bg-white px-4 py-3 md:hidden" aria-label="Mobile">
            {LINKS.map((l) => <button key={l.label} onClick={() => go(l)} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-forest-900 hover:bg-canvas">{l.label}</button>)}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-3">
              <Button variant="outline" size="sm" onClick={() => { setOpen(false); navigate("/login"); }}>Sign in</Button>
              <Button size="sm" onClick={() => { setOpen(false); navigate("/register"); }}>Get started</Button>
            </div>
          </nav>)}
      </header>
    </>);
}
export function PublicFooter() {
    return (<footer className="bg-forest-950 text-forest-100">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo size={38} light subtitle="Smart sprout growing"/>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-forest-200">A three-tray chamber that waters mung bean sprouts on schedule, plus web and mobile apps that connect growers, quality evaluators, buyers and an administrator.</p>
          <p className="mt-4 text-xs text-forest-300">Public pages do not expose private chamber readings. Sign in to view your equipment.</p>
        </div>
        <FooterCol title="Explore" links={[["How it works", goHow], ["Fresh sprouts", "/products"], ["System design", "/system"], ["Mobile app preview", "/app"],["Download Android app","/download?start=1"]]}/>
        <FooterCol title="Join" links={[["Sign in", "/login"], ["Join as a grower", "/register?role=operator"], ["Join as an evaluator", "/register?role=evaluator"]]}/>
        <FooterCol title="Staff" links={[["Administrator console", "/admin"], ["Help for buyers", "/products"]]}/>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-[11px] text-forest-300">© 2026 SproutSync · Thesis prototype · No online payments are processed</div>
    </footer>);
}
function FooterCol({ title, links }: {
    title: string;
    links: [
        string,
        string | (() => void)
    ][];
}) {
    return (<div>
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-sprout-300">{title}</p>
      <ul className="mt-4 space-y-2.5">{links.map(([l, to]) => <li key={l}><button onClick={() => (typeof to === "string" ? navigate(to) : to())} className="text-sm text-forest-100 transition hover:text-white">{l}</button></li>)}</ul>
    </div>);
}
export function PublicLayout({ children }: {
    children: ReactNode;
}) {
    const {directory} = useStore();
    return (<div className="min-h-screen bg-canvas">
      <a className="sr-only focus:not-sr-only focus:fixed focus:z-[100] focus:bg-white focus:p-4" href="#public-content">Skip to content</a><PublicHeader />
      <main id="public-content" tabIndex={-1}>{directory.error && <div className="mx-auto max-w-7xl px-4 pt-5"><p role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">{directory.error} <button className="font-bold underline" onClick={directory.retry}>Try again</button></p></div>}{children}</main>
      <PublicFooter />
    </div>);
}
export function ContactHandoffModal({ open, onClose, kind, target }: {
    open: boolean;
    onClose: () => void;
    kind: "call" | "message";
    target: string;
}) {
    const number = target.replace(/[^+0-9]/g, "");
    return (<Modal open={open} onClose={onClose} size="sm" icon={kind === "call" ? Phone : MessageCircle} title={kind === "call" ? "Contact the grower" : "Message the grower"} footer={<Button size="sm" onClick={onClose}>Close</Button>}>
      <p className="text-sm leading-relaxed text-stone-600">Open your phone’s {kind === "call" ? "dialer" : "message composer"} for <span className="font-semibold text-forest-900">{target}</span>. You choose when to call or send.</p>
      {number ? <a className="mt-4 inline-flex rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" href={`${kind === "call" ? "tel" : "sms"}:${number}`}>{kind === "call" ? "Open dialer" : "Open message composer"}</a> : <p className="mt-3 text-sm text-stone-500">No public phone number is available.</p>}
      <p className="mt-3 text-xs text-stone-500">Confirm stock, price and pickup with the grower. You pay them directly — SproutSync never takes payment.</p>
    </Modal>);
}

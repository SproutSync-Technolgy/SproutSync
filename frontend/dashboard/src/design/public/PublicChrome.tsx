import { useStore } from "../lib/store";
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Menu, MessageCircle, Phone, X } from "lucide-react";
import { navigate, useRoute } from "../lib/hooks";
import { Button, Logo, Modal, cn } from "../components/kit";
// Keep the native download in the original tap, including on mobile browsers
// that require an active user gesture to save a file.
export function AndroidDownloadLink({className, children, onClick}: {
    className: string;
    children: ReactNode;
    onClick?: () => void;
}) {
    return <a href="/downloads/sproutsync-preview.apk" download="SproutSync.apk"
              className={className} onClick={onClick}>{children}</a>;
}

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
];
export function PublicHeader() {
    const path = useRoute();
    const { session } = useStore();
    const [open, setOpen] = useState(false);
    const go = (l: (typeof LINKS)[number]) => { setOpen(false); if (l.onClick)
        l.onClick();
    else if (l.to)
        navigate(l.to); };
    return (<>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/95 pt-[env(safe-area-inset-top)] backdrop-blur-md"
        onKeyDown={(event) => {
          if (open && event.key === "Escape") {
            event.currentTarget.querySelector<HTMLButtonElement>('[aria-controls="public-menu"]')?.focus();
            setOpen(false);
          }
        }}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 sm:gap-4 sm:px-6 lg:gap-6">
          <button onClick={() => navigate("/")} aria-label="SproutSync home"><Logo size={36} className="max-[360px]:[&>span:last-child]:hidden"/></button>
          <nav className="hidden items-center gap-1 rounded-full border border-line bg-white/70 p-1 md:flex" aria-label="Main">
            {LINKS.map((l) => {
            const on = !!l.to && (path === l.to || (l.to !== "/" && path.startsWith(`${l.to}/`)));
            return <button key={l.label} onClick={() => go(l)} aria-current={on ? "page" : undefined} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold transition", on ? "bg-forest-900 text-white" : "text-stone-600 hover:bg-forest-900/[0.05] hover:text-forest-900")}>{l.label}</button>;
        })}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            {session ? (
              <Button size="sm" onClick={() => navigate("/workspace/overview")}>Workspace</Button>
            ) : (
              <>
                <Button size="sm" variant="ghost" className="h-11 px-2.5 sm:h-10 sm:px-3.5" onClick={() => navigate("/login")}>Sign in</Button>
                <Button size="sm" className="h-11 px-3.5 sm:h-10 sm:px-4" onClick={() => navigate("/register")}>Sign up</Button>
              </>
            )}
            <button onClick={() => setOpen((o) => !o)} aria-label={open ? "Close menu" : "Open menu"} aria-controls="public-menu" aria-expanded={open} className="grid h-11 w-11 place-items-center rounded-full text-stone-600 transition hover:bg-white md:hidden">{open ? <X className="h-5 w-5"/> : <Menu className="h-5 w-5"/>}</button>
          </div>
        </div>
        <AnimatePresence>
          {open && (
            <>
              <motion.button
                type="button"
                aria-label="Close menu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setOpen(false)}
                className="fixed inset-x-0 bottom-0 top-16 z-30 bg-forest-950/35 backdrop-blur-[2px] md:hidden"
              />
              <motion.nav
                id="public-menu"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="relative z-40 max-h-[calc(100dvh-4.5rem)] space-y-1 overflow-y-auto overscroll-contain border-t border-line bg-white px-4 py-3 shadow-xl md:hidden"
                aria-label="Mobile"
              >
                {LINKS.map((l) => <button key={l.label} onClick={() => go(l)} className="flex min-h-[44px] w-full items-center rounded-xl px-3 text-left text-sm font-semibold text-forest-900 transition active:bg-canvas hover:bg-canvas">{l.label}</button>)}
                <AndroidDownloadLink onClick={() => setOpen(false)} className="flex min-h-[44px] w-full items-center rounded-xl px-3 text-left text-sm font-semibold text-forest-900 transition active:bg-canvas hover:bg-canvas">Download mobile app</AndroidDownloadLink>
              </motion.nav>
            </>
          )}
        </AnimatePresence>
      </header>
    </>);
}
export function PublicFooter() {
    const { session } = useStore();
    const home = useRoute() === "/";
    return (<footer className="bg-forest-950 text-forest-100">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Logo size={38} light subtitle="Smart sprout growing"/>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-forest-200">Grow mung bean sprouts across three trays, review harvest quality and connect with local buyers on web and mobile.</p>
        </div>
        <FooterCol title="Explore" links={home ? [["How it works", goHow], ["Fresh sprouts", "/products"]] : [["How it works", goHow], ["Android download", "/download"]]}/>
        <FooterCol title="Account" links={session ? [["Open workspace", "/workspace/overview"]] : [["Sign in", "/login"], ["Create account", "/register"]]}/>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-[11px] text-forest-300">© 2026 SproutSync · No online payments are processed</div>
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
      <ul className="mt-4 space-y-2.5">{links.map(([l, to]) => <li key={l}>
        {to === "/download"
          ? <AndroidDownloadLink className="text-sm text-forest-100 transition hover:text-white">{l}</AndroidDownloadLink>
          : <button onClick={() => (typeof to === "string" ? navigate(to) : to())} className="text-sm text-forest-100 transition hover:text-white">{l}</button>}
      </li>)}</ul>
    </div>);
}
export function PublicLayout({ children }: {
    children: ReactNode;
}) {
    const {directory} = useStore();
    return (<div className="min-h-dvh bg-canvas">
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

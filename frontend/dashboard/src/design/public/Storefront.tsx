import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Bookmark, CalendarClock, Check, ChevronRight, Clock, Copy, Share, Flag, Link2, Mail, MapPin, MessageCircle, Phone, PhoneCall, Scale, Share2, ShieldCheck, ShoppingBag, Star, Store, Wallet, type LucideIcon, } from "lucide-react";
import { CRITERIA_SHORT, RATING_CRITERIA, fmtDate } from "../lib/core";
import { navigate } from "../lib/hooks";
import { growerTrends, signed, delta } from "../lib/insights";
import { storefrontBySerial, useStore } from "../lib/store";
import { Badge, Button, Callout, EmptyState, InfoTip, PHOTOS, Progress, SproutRating, cn, useToast } from "../components/kit";
import { TrendTile } from "../components/trends";
import { ContactHandoffModal, PublicLayout } from "./PublicChrome";
import { AVAIL, ReportListingModal } from "./Products";
/** The public, bookmarkable address of a grower's store. */
export const storeUrl = (serial: string) => `${window.location.origin}/products/${serial}`;
const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
async function copyText(text: string) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch { /* clipboard API blocked (e.g. inside a preview frame) — fall back below */ }
    try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
    }
    catch {
        return false;
    }
}
function ShareButton({ label, color, icon: Icon, onClick, disabled }: {
    label: string;
    color: string;
    icon: LucideIcon;
    onClick: () => void;
    disabled?: boolean;
}) {
    return (<button type="button" onClick={onClick} disabled={disabled} className="flex items-center justify-center gap-2 rounded-full border border-line bg-white px-3 py-2 text-xs font-semibold text-forest-900 transition hover:border-emerald-300 hover:bg-emerald-50/40 disabled:cursor-not-allowed disabled:opacity-50">
      <span className="grid h-5 w-5 place-items-center rounded-full text-white" style={{ background: color }}><Icon className="h-3 w-3" aria-hidden="true"/></span>{label}
    </button>);
}
/** Copy the store link or share it to Facebook, Messenger or Viber. Messenger and Viber open the app on phones; on computers the link is copied to paste into a chat. */
export function ShareBar({ url, title, disabled }: {
    url: string;
    title: string;
    disabled?: boolean;
}) {
    const toast = useToast();
    const [copied, setCopied] = useState(false);
    const copy = async (description = "Paste it anywhere to share this store.") => {
        const ok = await copyText(url);
        if (ok) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
        toast(ok ? { title: "Link copied", description } : { title: "Couldn't copy the link", description: "Select the link and copy it by hand.", tone: "error" });
    };
    const open = (href: string) => window.open(href, "_blank", "noopener,noreferrer");
    const viaApp = (href: string, app: string) => { if (isPhone())
        window.location.href = href;
    else
        void copy(`Paste it into a ${app} chat.`); };
    const canNative = typeof navigator !== "undefined" && typeof navigator.share === "function";
    return (<div aria-disabled={disabled || undefined}>
      <div className={cn("flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-4 pr-1", disabled && "opacity-50")}>
        <Link2 className="h-4 w-4 shrink-0 text-stone-500" aria-hidden="true"/>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-forest-900" title={url}>{url.replace(/^https?:\/\//, "")}</span>
        <Button size="sm" variant={copied ? "soft" : "primary"} icon={copied ? Check : Copy} disabled={disabled} onClick={() => void copy()}>{copied ? "Copied" : "Copy link"}</Button>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        <ShareButton label="Facebook" color="#1877F2" icon={Share} disabled={disabled} onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`)}/>
        <ShareButton label="Messenger" color="#0084FF" icon={MessageCircle} disabled={disabled} onClick={() => viaApp(`fb-messenger://share/?link=${encodeURIComponent(url)}`, "Messenger")}/>
        <ShareButton label="Viber" color="#7360F2" icon={PhoneCall} disabled={disabled} onClick={() => viaApp(`viber://forward?text=${encodeURIComponent(`${title} ${url}`)}`, "Viber")}/>
      </div>
      {canNative && !disabled && <Button variant="ghost" size="sm" icon={Share2} block className="mt-1.5" onClick={() => { navigator.share({ title, url }).catch(() => { }); }}>More ways to share</Button>}
    </div>);
}
function Fact({ icon: Icon, label, children }: {
    icon: LucideIcon;
    label: string;
    children: ReactNode;
}) {
    return (<div className="rounded-2xl bg-white p-3 ring-1 ring-line">
      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500"><Icon className="h-3 w-3" aria-hidden="true"/>{label}</p>
      <p className="mt-0.5 text-[13px] font-semibold leading-snug text-forest-900">{children}</p>
    </div>);
}
const counted = new Set<string>();
/** /products/:serialId — one grower's own store page that buyers can bookmark and growers can share. */
export function StorefrontPage({ serial }: {
    serial: string;
}) {
    const { db, actions, directory } = useStore();
    const l = storefrontBySerial(db, serial);
    const [handoff, setHandoff] = useState<null | "call" | "message">(null);
    const [report, setReport] = useState(false);
    const opId = l?.operatorId;
    useEffect(() => { window.scrollTo({ top: 0 }); }, [serial]);
    // One storefront view per store per page load feeds the grower's "store views" trend.
    useEffect(() => { if (opId && !counted.has(opId)) {
        counted.add(opId);
        actions.recordVisit(opId);
    } }, [opId, actions]);
    if (!l && directory.loading) return <PublicLayout><section className="mx-auto max-w-7xl p-10" role="status">Loading store…</section></PublicLayout>;
    if (!l && directory.error) return <PublicLayout><section className="mx-auto max-w-7xl p-10"><h1 className="text-xl font-bold">Store details unavailable</h1></section></PublicLayout>;
    if (!l) {
        return (<PublicLayout>
        <section className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-white ring-1 ring-line"><Store className="h-7 w-7 text-stone-500"/></span>
          <h1 className="mt-5 font-display text-[32px] font-semibold leading-tight text-forest-900">This store isn't available right now</h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">The link for <span className="font-mono font-semibold text-forest-900">{serial}</span> may be mistyped, or the grower has paused their store. Other verified growers are selling near you.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2"><Button icon={Store} onClick={() => navigate("/products")}>Browse fresh sprouts</Button><Button variant="outline" onClick={() => navigate("/")}>SproutSync home</Button></div>
        </section>
      </PublicLayout>);
    }
    const evals = db.evaluations.filter((e) => e.operatorId === l.operatorId && e.status === "completed").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    const crit = RATING_CRITERIA.map((c) => { const vals = evals.map((e) => e.criteria?.[c]).filter((x): x is number => typeof x === "number"); return { c, avg: vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : null }; });
    const trends = growerTrends(db, l.operatorId);
    const warned = l.moderation === "warned";
    const url = storeUrl(l.operator.serialId);
    const dy = delta(trends.yield), dq = delta(trends.rating);
    return (<PublicLayout>
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-stone-500">
          <button onClick={() => navigate("/products")} className="inline-flex items-center gap-1 font-semibold hover:text-emerald-700"><ArrowLeft className="h-3.5 w-3.5"/>Fresh sprouts</button>
          <ChevronRight className="h-3 w-3" aria-hidden="true"/><span className="truncate font-semibold text-forest-900" aria-current="page">{l.storeName}</span>
        </nav>
      </div>

      <section className="mx-auto grid max-w-7xl items-start gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:py-10">
        <div className="relative overflow-hidden rounded-[32px] shadow-[0_40px_80px_-40px_rgba(8,27,20,0.55)]">
          <img src={PHOTOS[l.photo]} alt={`Fresh mung bean sprouts from ${l.storeName}`} className={cn("aspect-[4/3] w-full object-cover", l.availability === "sold_out" && "grayscale-[35%]")}/>
          <div className="absolute inset-x-4 top-4 flex flex-wrap gap-1.5"><Badge tone={AVAIL[l.availability].tone} dot className="bg-white/95">{AVAIL[l.availability].label}</Badge>{warned && <Badge tone="amber" className="bg-white/95">Under review</Badge>}</div>
          <div className="absolute bottom-4 right-4 rounded-full bg-forest-900/90 px-4 py-2 text-lg font-bold text-white backdrop-blur">₱{l.pricePerKg}<span className="text-xs font-medium text-forest-200"> / kg</span></div>
        </div>
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><ShieldCheck className="h-4 w-4"/>Verified grower · {l.operator.serialId}</p>
          <h1 className="mt-2 font-display text-[40px] font-semibold leading-[1.05] tracking-tight text-forest-900 sm:text-[52px]">{l.storeName}</h1>
          <p className="mt-2 flex items-start gap-1.5 text-sm text-stone-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0"/>{l.pickup}, {l.city}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2"><SproutRating value={l.rating.avg} count={l.rating.count} size={18}/><span className="text-xs text-stone-500">from verified quality evaluators</span></div>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-stone-600">{l.description}</p>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Fact icon={Scale} label="Price">₱{l.pricePerKg} per kg</Fact>
            <Fact icon={ShoppingBag} label="Minimum">{l.minOrderKg} kg</Fact>
            <Fact icon={CalendarClock} label="Next harvest">{fmtDate(l.nextHarvest)}</Fact>
            <Fact icon={Clock} label="Pickup hours">{l.hours}</Fact>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button size="lg" icon={Phone} onClick={() => setHandoff("call")}>Call grower</Button>
            <Button size="lg" variant="outline" icon={MessageCircle} onClick={() => setHandoff("message")}>Message on {l.channel.split(" / ")[0]}</Button>
          </div>
          {warned && <Callout tone="amber" className="mt-5" title="Listing under review">The administrator is looking into a buyer report about this store. Confirm price and stock with the grower before pickup.</Callout>}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl items-start gap-5 px-4 pb-16 sm:px-6 lg:grid-cols-[1.45fr_1fr]">
        <div className="space-y-5">
          <div className="rounded-[26px] border border-line bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="flex items-center gap-1.5 text-lg font-bold text-forest-900">Quality checks<InfoTip>Scores come from verified evaluators who looked at a real sample. They aren't customer reviews and growers can't change them.</InfoTip></h2><p className="text-xs text-stone-500">{evals.length ? `Average of ${evals.length} published check${evals.length === 1 ? "" : "s"}` : "No published checks yet"}</p></div>
              <SproutRating value={l.rating.avg} count={l.rating.count} size={16}/>
            </div>
            {evals.length ? (<>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {crit.map(({ c, avg }) => <div key={c}><div className="flex items-center justify-between text-xs"><span className="font-semibold text-stone-600">{CRITERIA_SHORT[c]}</span><span className="tabular font-bold text-forest-900">{avg?.toFixed(1) ?? "—"} / 5</span></div><Progress value={((avg ?? 0) / 5) * 100} size="sm" className="mt-1.5"/></div>)}
                </div>
                <ul className="mt-5 space-y-2">
                  {evals.slice(0, 4).map((e) => (<li key={e.id} className="rounded-2xl bg-canvas p-3.5">
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-forest-900">Batch {e.batchId} · {e.completedAt && fmtDate(e.completedAt)}</span><SproutRating value={e.rating ?? null} size={12} showValue={false}/></div>
                      <p className="mt-1 text-xs leading-relaxed text-stone-600">“{e.observations}”</p>
                    </li>))}
                </ul>
              </>) : <EmptyState compact icon={Star} title="Not rated yet" description="This grower hasn't had a published quality check yet."/>}
          </div>
          {trends.harvests.length > 1 && (<div>
              <div className="mb-3"><h2 className="text-lg font-bold text-forest-900">Track record</h2><p className="text-xs text-stone-500">From the grower's own harvest records and published ratings</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TrendTile label="Good sprouts per harvest" value={trends.yield.current?.toFixed(1) ?? "—"} unit="kg" trend={trends.yield} deltaText={dy !== null ? signed(dy, 1, " kg") : undefined} icon={Scale} from={fmtDate(trends.harvests[0].harvest!.at)} to="Latest" hint={`Last ${Math.min(3, trends.harvests.length)} harvests · latest ${trends.harvests[trends.harvests.length - 1].harvest!.marketableKg} kg on ${fmtDate(trends.harvests[trends.harvests.length - 1].harvest!.at)}`}/>
                <TrendTile label="Quality rating" value={trends.rating.current?.toFixed(1) ?? "—"} unit={trends.rating.current !== null ? "/ 5" : undefined} trend={trends.rating} tone="blue" deltaText={dq !== null ? signed(dq, 1) : undefined} icon={Star} from={trends.rating.values.length ? "First check" : undefined} to={trends.rating.values.length ? "Now" : undefined} hint="The store average after each published check"/>
              </div>
            </div>)}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24">
          <div className="rounded-[26px] border border-line bg-white p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-forest-900"><Share2 className="h-4 w-4 text-emerald-700"/>Share this store</h2>
            <p className="mb-4 mt-1 text-xs leading-relaxed text-stone-500">Send it to a friend or post it in your neighbourhood group. The link always shows this grower's latest price and stock.</p>
            <ShareBar url={url} title={`${l.storeName} · fresh togue on SproutSync`}/>
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-stone-500"><Bookmark className="mt-0.5 h-3.5 w-3.5 shrink-0"/>Buying often? Bookmark this page (Ctrl + D, or ⌘ + D on a Mac) to come straight back.</p>
          </div>
          <div className="rounded-[26px] border border-line bg-white p-6">
            <h2 className="text-base font-bold text-forest-900">How to buy</h2>
            <ol className="mt-3 space-y-2.5 text-sm text-stone-600">
              {([[Phone, `Call or message ${l.phone} (${l.channel})`], [CalendarClock, "Agree on a pickup time"], [Wallet, "Pay the grower when you pick up"]] as const).map(([I, t], i) => <li key={i} className="flex items-center gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><I className="h-4 w-4"/></span>{t}</li>)}
            </ol>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-stone-500"><Mail className="h-3.5 w-3.5"/>{l.email ? <a aria-label="Email the grower" className="underline" href={`mailto:${encodeURIComponent(l.email)}`}>{l.email}</a> : "No public email"}</p>
            <p className="mt-3 rounded-2xl bg-canvas p-3 text-[11px] leading-relaxed text-stone-500">No account, cart or online payment. SproutSync never takes payment — you deal with the grower directly.</p>
          </div>
          <button onClick={() => setReport(true)} className="flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"><Flag className="h-3.5 w-3.5"/>Report something wrong with this listing</button>
        </aside>
      </section>

      <ContactHandoffModal open={!!handoff} onClose={() => setHandoff(null)} kind={handoff ?? "call"} target={handoff === "message" ? `${l.channel} · ${l.phone}` : l.phone}/>
      <ReportListingModal open={report} onClose={() => setReport(false)} listing={l}/>
    </PublicLayout>);
}

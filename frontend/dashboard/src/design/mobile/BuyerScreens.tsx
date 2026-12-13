import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, CalendarClock, ChevronRight, Clock, Flag, Heart, HelpCircle, Info, Loader2, Lock, Mail, MapPin, MapPinOff, MessageCircle, PackageSearch, Phone, PhoneOff, RefreshCw, Search, ShieldCheck, ShoppingBag, Smartphone, Sparkles, Store, Trash2, UserRound, WifiOff, X, type LucideIcon, } from "lucide-react";
import { useStore, publicListings, userById, type PublicListing } from "../lib/store";
import { FAQ, REPORT_REASONS, fmtDate, fmtShort, timeAgo, v, type Evaluation } from "../lib/core";
import { wait } from "../lib/hooks";
import { Badge, Button, Callout, EmptyState, Logo, PHOTOS, Skeleton, SproutRating, cn } from "../components/kit";
import { AVAIL } from "../public/Products";
import { MAccordion, MActions, MCard, MField, MItem, MOption, MRows, MSection, MTop, RatingBreakdown, checkInput, mInput, mTextarea, useMobile } from "./ui";
/* Guest buyer mode: view-only product discovery. No cart, checkout, payment or delivery. */
export function BuyerScreen() {
    const { screen } = useMobile();
    switch (screen.id) {
        case "b-home": return <BHome />;
        case "b-search": return <BSearch />;
        case "b-saved": return <BSaved />;
        case "b-account": return <BAccount />;
        case "b-detail": return <BDetail op={screen.op}/>;
        case "b-contact": return <BContact op={screen.op}/>;
        case "b-ratings": return <BRatings op={screen.op}/>;
        case "b-report": return <BReport op={screen.op}/>;
        case "b-help": return <BHelp />;
        case "b-privacy": return <BPrivacy />;
        case "b-states": return <BStates />;
        default: return null;
    }
}
/* ---------------- Shared pieces ---------------- */
function useListings() {
    const { db } = useStore();
    return useMemo(() => publicListings(db), [db]);
}
const completedEvals = (evals: Evaluation[], operatorId: string) => evals.filter((e) => e.operatorId === operatorId && e.status === "completed").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
function SaveButton({ id, className }: {
    id: string;
    className?: string;
}) {
    const m = useMobile();
    const on = m.saved.includes(id);
    return (<button onClick={() => m.toggleSave(id)} aria-pressed={on} aria-label={on ? "Remove from saved" : "Save grower"} className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/95 shadow-sm transition active:scale-90", className)}>
      <Heart className={cn("h-[18px] w-[18px] transition", on ? "fill-rose-500 text-rose-500" : "text-stone-600")}/>
    </button>);
}
function AvailBadge({ l, onImage }: {
    l: PublicListing;
    onImage?: boolean;
}) {
    return <Badge tone={AVAIL[l.availability].tone} dot className={onImage ? "bg-white/95" : undefined}>{AVAIL[l.availability].label}</Badge>;
}
function ProducerFeature({ l }: {
    l: PublicListing;
}) {
    const m = useMobile();
    return (<article className="relative overflow-hidden rounded-3xl border border-line bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <button onClick={() => m.push({ id: "b-detail", op: l.operatorId })} className="block w-full text-left">
        <div className="relative aspect-[16/9] bg-stone-100">
          <img src={PHOTOS[l.photo]} alt={`Fresh mung bean sprouts from ${l.storeName}`} className={cn("h-full w-full object-cover", l.availability === "sold_out" && "grayscale-[35%]")} loading="lazy"/>
          <div className="absolute left-3 top-3 flex gap-1.5"><AvailBadge l={l} onImage/>{l.moderation === "warned" && <Badge tone="amber" className="bg-white/95">Under review</Badge>}</div>
        </div>
        <div className="p-4">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><BadgeCheck className="h-3.5 w-3.5"/>Approved grower</p>
          <div className="mt-0.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-base font-bold text-forest-900">{l.storeName}</p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-stone-500"><MapPin className="h-3.5 w-3.5 shrink-0"/>{l.city} · {l.pickup}</p>
            </div>
            <p className="shrink-0 text-right text-lg font-extrabold text-emerald-800">₱{l.pricePerKg}<span className="text-[11px] font-medium text-stone-500">/kg</span></p>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
            <SproutRating value={l.rating.avg} count={l.rating.count} size={14}/>
            <span className="text-[11px] text-stone-500">Next harvest <b className="font-semibold text-stone-700">{fmtShort(l.nextHarvest)}</b></span>
          </div>
        </div>
      </button>
      <SaveButton id={l.operatorId} className="absolute right-3 top-3"/>
    </article>);
}
function ProducerRow({ l }: {
    l: PublicListing;
}) {
    const m = useMobile();
    return (<article className="flex items-start gap-3 rounded-2xl border border-line bg-white p-3">
      <button onClick={() => m.push({ id: "b-detail", op: l.operatorId })} className="flex min-w-0 flex-1 items-start gap-3 text-left">
        <img src={PHOTOS[l.photo]} alt="" className={cn("h-[76px] w-[76px] shrink-0 rounded-xl object-cover", l.availability === "sold_out" && "grayscale-[35%]")} loading="lazy"/>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-forest-900">{l.storeName}</span>
          <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-stone-500"><MapPin className="h-3 w-3 shrink-0"/>{l.city} · {l.pickup}</span>
          <SproutRating value={l.rating.avg} count={l.rating.count} size={12} className="mt-1"/>
          <span className="mt-1.5 flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-emerald-800">₱{l.pricePerKg}<span className="text-[10px] font-medium text-stone-500">/kg</span></span><AvailBadge l={l}/></span>
        </span>
      </button>
      <SaveButton id={l.operatorId} className="bg-canvas shadow-none"/>
    </article>);
}
function EvalCard({ e }: {
    e: Evaluation;
}) {
    const { db } = useStore();
    const ev = userById(db, e.evaluatorId);
    return (<div className="rounded-2xl border border-line bg-white p-3.5">
      <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs font-semibold text-stone-700">Batch {e.batchId}</span><SproutRating value={e.rating ?? null} size={13}/></div>
      {e.observations && <p className="mt-1.5 text-[13px] leading-relaxed text-stone-600">“{e.observations}”</p>}
      <p className="mt-2 flex items-center gap-1 text-[11px] text-stone-500"><BadgeCheck className="h-3 w-3 shrink-0 text-blue-500"/><span className="truncate">Verified evaluator · {ev?.org ?? "SproutSync network"} · {e.completedAt ? fmtDate(e.completedAt) : ""}</span></p>
    </div>);
}
function Unavailable() {
    const m = useMobile();
    return (<div>
      <MTop back title="Listing unavailable"/>
      <EmptyState icon={Store} title="This listing isn't available" description="The grower may have paused it, or it's being reviewed." action={<Button size="sm" onClick={() => m.reset({ id: "b-home" })}>Browse growers</Button>}/>
    </div>);
}
/* ---------------- Home ---------------- */
const STEPS: [
    LucideIcon,
    string,
    string
][] = [
    [Search, "Find a grower", "Compare stock, price and rating"],
    [CalendarClock, "Check availability", "See the next harvest date"],
    [Phone, "Contact directly", "Call or message the seller"],
    [ShoppingBag, "Pick up & pay in person", "No online payment"],
];
function BHome() {
    const m = useMobile();
    const all = useListings();
    const [filter, setFilter] = useState<"all" | "available" | "top">("all");
    const list = useMemo(() => {
        const sorted = [...all].sort((a, b) => (b.rating.avg ?? 0) - (a.rating.avg ?? 0));
        if (filter === "available")
            return sorted.filter((l) => l.availability !== "sold_out");
        if (filter === "top")
            return sorted.filter((l) => (l.rating.avg ?? 0) >= 4.5);
        return sorted;
    }, [all, filter]);
    const inStock = all.filter((l) => l.availability !== "sold_out").length;
    const rated = all.filter((l) => l.rating.avg);
    const avg = rated.length ? rated.reduce((a, l) => a + (l.rating.avg ?? 0), 0) / rated.length : null;
    return (<div>
      <div className="relative overflow-hidden rounded-b-[32px] bg-forest-900 px-4 pb-6 pt-4 text-white">
        <img src={PHOTOS.harvest} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"/>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-forest-900/40 via-forest-900/80 to-forest-900"/>
        <div className="relative flex items-center justify-between">
          <Logo size={34} light subtitle="Guest browsing"/>
          <button onClick={() => m.push({ id: "b-help" })} aria-label="Help and safety" className="grid h-10 w-10 place-items-center rounded-full bg-white/10"><HelpCircle className="h-[18px] w-[18px]"/></button>
        </div>
        <h1 className="relative mt-6 font-display text-[30px] font-semibold leading-[1.06]">Fresh togue from <em className="font-medium text-sprout-300">approved growers</em> near you</h1>
        <p className="relative mt-1.5 text-[13px] text-forest-100">Browse and compare freely. No account, no cart, no online payment.</p>
        <button onClick={() => m.push({ id: "b-search" })} className="relative mt-4 flex h-12 w-full items-center gap-2.5 rounded-2xl bg-white px-4 text-left text-[15px] text-stone-500 shadow-lg shadow-emerald-950/20">
          <Search className="h-[18px] w-[18px] text-stone-500"/>Search grower or city
        </button>
        <div className="relative mt-4 grid grid-cols-3 gap-2 text-center">
          {([[String(all.length), "Approved growers"], [String(inStock), "In stock"], [avg ? avg.toFixed(1) : "—", "Avg. rating"]] as const).map(([n, label]) => (<div key={label} className="rounded-2xl bg-white/10 px-2 py-2.5"><p className="text-lg font-extrabold">{n}</p><p className="text-[10px] font-medium text-forest-100">{label}</p></div>))}
        </div>
      </div>

      <MSection title="Growers near you" action={<button onClick={() => m.push({ id: "b-search" })} className="text-xs font-semibold text-emerald-700">See all</button>}>
        <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {([["all", "All"], ["available", "In stock"], ["top", "Top rated"]] as const).map(([id, label]) => (<button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", filter === id ? "border-forest-900 bg-forest-900 text-white" : "border-line bg-white text-stone-600")}>{label}</button>))}
        </div>
        <div className="space-y-3">{list.map((l) => <ProducerFeature key={l.operatorId} l={l}/>)}</div>
        {!list.length && <MCard><EmptyState compact icon={PackageSearch} title="No growers in this filter" description="Choose All to see every approved grower."/></MCard>}
      </MSection>

      <MSection title="How buying works">
        <ol className="grid grid-cols-2 gap-2">
          {STEPS.map(([Icon, title, text], i) => (<li key={title} className="rounded-2xl border border-line bg-white p-3">
              <div className="flex items-center justify-between"><span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Icon className="h-4 w-4"/></span><span className="font-mono text-[10px] font-bold text-emerald-700">0{i + 1}</span></div>
              <p className="mt-2 text-[13px] font-bold leading-snug text-forest-900">{title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-stone-500">{text}</p>
            </li>))}
        </ol>
      </MSection>

      <MSection>
        <Callout tone="green" icon={ShieldCheck} title="SproutSync never asks for payment">Only growers approved by the administrator are listed. If something looks wrong, report it from the grower's page.</Callout>
      </MSection>
    </div>);
}
/* ---------------- Search ---------------- */
type Sort = "rating" | "price" | "harvest";
type AvailFilter = "all" | PublicListing["availability"];
function BSearch() {
    const all = useListings();
    const [q, setQ] = useState("");
    const [city, setCity] = useState("All");
    const [avail, setAvail] = useState<AvailFilter>("all");
    const [sort, setSort] = useState<Sort>("rating");
    const [loading, setLoading] = useState(true);
    useEffect(() => { setLoading(true); const t = setTimeout(() => setLoading(false), 380); return () => clearTimeout(t); }, [q, city, avail, sort]);
    const cities = ["All", ...Array.from(new Set(all.map((l) => l.city)))];
    const needle = q.trim().toLowerCase();
    const list = all
        .filter((l) => !needle || `${l.storeName} ${l.city} ${l.pickup} ${l.operator.serialId}`.toLowerCase().includes(needle))
        .filter((l) => city === "All" || l.city === city)
        .filter((l) => avail === "all" || l.availability === avail)
        .sort((a, b) => (sort === "price" ? a.pricePerKg - b.pricePerKg : sort === "harvest" ? a.nextHarvest.localeCompare(b.nextHarvest) : (b.rating.avg ?? 0) - (a.rating.avg ?? 0)));
    const clear = () => { setQ(""); setCity("All"); setAvail("all"); };
    return (<div>
      <MTop title="Search" sub="Approved growers only"/>
      <div className="space-y-3 px-4 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-stone-500"/>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Grower, city or ID" aria-label="Search growers" className={cn(mInput(), "pl-11 pr-11 [&::-webkit-search-cancel-button]:hidden")}/>
          {q && <button onClick={() => setQ("")} aria-label="Clear search" className="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-stone-100 text-stone-500"><X className="h-3.5 w-3.5"/></button>}
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {([["all", "All"], ["available", "Available"], ["limited", "Limited"], ["sold_out", "Sold out"]] as const).map(([id, label]) => (<button key={id} onClick={() => setAvail(id)} aria-pressed={avail === id} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", avail === id ? "border-forest-900 bg-forest-900 text-white" : "border-line bg-white text-stone-600")}>{label}</button>))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={cn(mInput(), "h-10 text-sm")}>{cities.map((c) => <option key={c} value={c}>{c === "All" ? "All cities" : c}</option>)}</select>
          <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={cn(mInput(), "h-10 text-sm")}><option value="rating">Top rated</option><option value="price">Lowest price</option><option value="harvest">Next harvest</option></select>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-stone-500" aria-live="polite">{loading ? <><Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600"/>Searching…</> : `${list.length} grower${list.length === 1 ? "" : "s"} found`}</p>
      </div>
      <div className="space-y-2.5 px-4 pt-2">
        {loading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-[102px] rounded-2xl"/>) : list.map((l) => <ProducerRow key={l.operatorId} l={l}/>)}
        {!loading && !list.length && <EmptyState icon={PackageSearch} title="No growers match" description="Try another city, clear the availability filter or check the spelling." action={<Button size="sm" variant="outline" onClick={clear}>Clear filters</Button>}/>}
      </div>
      <p className="px-4 pt-4 text-[11px] leading-relaxed text-stone-500">Each grower sets their own price, and it may change. Confirm with them before pickup.</p>
    </div>);
}
/* ---------------- Saved ---------------- */
function BSaved() {
    const m = useMobile();
    const all = useListings();
    const items = m.saved.map((id) => ({ id, l: all.find((x) => x.operatorId === id) }));
    const clearAll = async () => {
        if (await m.ask({ title: "Clear saved growers?", body: "This removes every saved grower from this phone.", tone: "danger", confirmLabel: "Clear all", icon: Trash2 }))
            m.clearSaved();
    };
    return (<div>
      <MTop title="Saved" sub="Kept on this phone only" right={items.length ? <button onClick={clearAll} className="text-xs font-semibold text-red-600">Clear</button> : undefined}/>
      <div className="space-y-2.5 px-4 pt-4">
        {items.map(({ id, l }) => l ? <ProducerRow key={id} l={l}/> : (<div key={id} className="flex items-center gap-3 rounded-2xl border border-dashed border-stone-300 bg-white p-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-500"><Store className="h-5 w-5"/></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-stone-700">No longer listed</span><span className="block text-xs text-stone-500">The listing was paused or is under review.</span></span>
            <Button size="xs" variant="ghost" onClick={() => m.toggleSave(id)}>Remove</Button>
          </div>))}
        {!items.length && <EmptyState icon={Heart} title="No saved growers yet" description="Tap the heart on a grower to keep them here." action={<Button size="sm" onClick={() => m.reset({ id: "b-home" })}>Browse growers</Button>}/>}
      </div>
    </div>);
}
/* ---------------- Guest account ---------------- */
function BAccount() {
    const m = useMobile();
    return (<div>
      <MTop title="Account"/>
      <MSection>
        <div className="rounded-3xl bg-gradient-to-br from-violet-50 to-white p-4 ring-1 ring-violet-100">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-violet-100 text-violet-700"><UserRound className="h-6 w-6"/></span>
            <div><p className="text-[11px] font-bold uppercase tracking-wider text-violet-700">Guest mode</p><p className="text-base font-bold text-forest-900">Browsing without an account</p></div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-stone-600">Buyers don't need an account. Saved growers stay on this phone, and SproutSync never asks for payment details.</p>
        </div>
      </MSection>
      <MSection title="For growers and evaluators">
        <MItem icon={ShieldCheck} title="Grower or evaluator sign in" sub="For approved SproutSync staff accounts" onClick={() => m.push({ id: "s-role" })} chevron/>
      </MSection>
      <MSection title="Help & safety">
        <div className="space-y-2">
          <MItem icon={HelpCircle} tone="blue" title="Help & safety" sub="Buying, ratings and reporting" onClick={() => m.push({ id: "b-help" })} chevron/>
          <MItem icon={Lock} tone="gray" title="Privacy & data" sub="What stays on this device" onClick={() => m.push({ id: "b-privacy" })} chevron/>
          <MItem icon={Sparkles} tone="violet" title="App states" sub="Loading, offline, empty and unavailable" onClick={() => m.push({ id: "b-states" })} chevron/>
        </div>
      </MSection>
      <MSection title="About">
        <div className="space-y-2">
          <MItem icon={Smartphone} tone="gray" title="Replay introduction" sub="See the three onboarding steps again" onClick={() => m.reset({ id: "onboarding" })} chevron/>
          <MRows rows={[["App", "Web companion"], ["Data", "Published grower records · shared with the website"], ["Hardware", "Real packets appear in staff workspaces"]]}/>
        </div>
      </MSection>
    </div>);
}
/* ---------------- Producer detail ---------------- */
function BDetail({ op }: {
    op: string;
}) {
    const m = useMobile();
    const { db } = useStore();
    const l = useListings().find((x) => x.operatorId === op);
    if (!l)
        return <Unavailable />;
    const evals = completedEvals(db.evaluations, op);
    const facts: [
        LucideIcon,
        string,
        string
    ][] = [[ShoppingBag, "Minimum order", `${l.minOrderKg} kg`], [CalendarClock, "Next harvest", fmtDate(l.nextHarvest)], [Clock, "Pickup hours", l.hours], [MapPin, "Pickup point", l.pickup]];
    return (<div>
      <div className="relative h-64 bg-stone-200">
        <img src={PHOTOS[l.photo]} alt={`Fresh mung bean sprouts from ${l.storeName}`} className="h-full w-full object-cover"/>
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/30"/>
        <div className="absolute inset-x-3 top-3 flex justify-between">
          <button onClick={m.back} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-white/95 text-forest-900 shadow"><ArrowLeft className="h-5 w-5"/></button>
          <div className="flex gap-2">
            <button onClick={() => m.push({ id: "b-report", op })} aria-label="Report listing" className="grid h-10 w-10 place-items-center rounded-full bg-white/95 text-stone-700 shadow"><Flag className="h-[18px] w-[18px]"/></button>
            <SaveButton id={op} className="h-10 w-10 shadow"/>
          </div>
        </div>
        <div className="absolute bottom-7 left-4 flex gap-1.5"><AvailBadge l={l} onImage/>{l.moderation === "warned" && <Badge tone="amber" className="bg-white/95">Under review</Badge>}</div>
      </div>
      <div className="relative -mt-4 rounded-t-3xl bg-[#F3F5EF] px-4 pt-5">
        <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><BadgeCheck className="h-3.5 w-3.5"/>Approved grower · <span className="font-mono text-stone-500">{l.operator.serialId}</span></p>
        <h1 className="mt-1 text-[22px] font-extrabold leading-tight tracking-tight text-forest-900">{l.storeName}</h1>
        <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><MapPin className="h-3.5 w-3.5 shrink-0"/>{l.pickup}, {l.city}</p>
        <button onClick={() => m.push({ id: "b-ratings", op })} className="mt-3 flex w-full items-center justify-between gap-2 rounded-2xl border border-line bg-white px-3.5 py-3 text-left">
          <span><SproutRating value={l.rating.avg} count={l.rating.count}/><span className="mt-0.5 block text-[11px] text-stone-500">Rated by independent evaluators — not customer reviews</span></span>
          <ChevronRight className="h-4 w-4 shrink-0 text-stone-300"/>
        </button>
      </div>

      <MSection>
        <MCard>
          <p className="text-xs font-semibold text-stone-500">Fresh mung bean sprouts (togue)</p>
          <p className="mt-1 text-[28px] font-extrabold leading-none text-emerald-800">₱{l.pricePerKg}<span className="ml-1 text-sm font-medium text-stone-500">per kg</span></p>
          <p className="mt-1 text-[11px] text-stone-500">Price set by the grower · updated {timeAgo(l.updatedAt)}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {facts.map(([Icon, k, val]) => (<div key={k} className="rounded-xl bg-canvas p-2.5"><p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500"><Icon className="h-3 w-3"/>{k}</p><p className="mt-0.5 text-xs font-semibold leading-snug text-forest-900">{val}</p></div>))}
          </div>
        </MCard>
        {l.availability === "sold_out" && <Callout tone="amber" className="mt-3" title="Sold out right now">The next harvest is expected {fmtDate(l.nextHarvest)}. You can still contact the grower to ask about reserving.</Callout>}
        {l.moderation === "warned" && <Callout tone="amber" className="mt-3" title="Listing under review">The administrator is reviewing a report about this listing. Confirm details with the grower before pickup.</Callout>}
      </MSection>

      <MSection title="About this grower"><p className="text-[13px] leading-relaxed text-stone-600">{l.description}</p></MSection>

      {l.lastHarvest?.harvest && (<MSection>
          <div className="rounded-2xl bg-emerald-50 p-3.5 text-xs text-emerald-900">
            <p className="font-semibold">Latest recorded harvest</p>
            <p className="mt-1 leading-relaxed">Batch {l.lastHarvest.id} · harvested {fmtDate(l.lastHarvest.harvest.at)} · {l.lastHarvest.harvest.marketableKg} kg good to sell (grower's record)</p>
          </div>
        </MSection>)}

      <MSection title="Quality ratings" action={evals.length ? <button onClick={() => m.push({ id: "b-ratings", op })} className="text-xs font-semibold text-emerald-700">See all</button> : undefined}>
        {evals.length ? <div className="space-y-2">{evals.slice(0, 2).map((e) => <EvalCard key={e.id} e={e}/>)}</div> : <MCard><EmptyState compact icon={BadgeCheck} title="Not yet rated" description="No quality checks for this grower yet."/></MCard>}
      </MSection>

      <MActions>
        <Button block size="lg" icon={Phone} onClick={() => m.push({ id: "b-contact", op })}>Contact the grower</Button>
        <p className="mt-1.5 text-center text-[11px] text-stone-500">Arrange pickup and payment directly with the seller</p>
      </MActions>
    </div>);
}
/* ---------------- Contact handoff ---------------- */
function BContact({ op }: {
    op: string;
}) {
    const m = useMobile();
    const l = useListings().find((x) => x.operatorId === op);
    if (!l)
        return <Unavailable />;
    const hasPhone = !!l.phone.trim();
    const open = async (kind: "call" | "message" | "email") => {
        const target = kind === "call" ? l.phone : kind === "message" ? `${l.channel} · ${l.phone}` : l.email;
        const app = kind === "call" ? "dialer" : kind === "message" ? "messaging app" : "email app";
        const ok = await m.ask({
            title: kind === "call" ? `Call ${l.storeName}?` : kind === "message" ? `Message ${l.storeName}?` : `Email ${l.storeName}?`,
            body: <>This opens your phone's {app} for <b className="font-semibold text-forest-900">{target}</b>. Arrange pickup and payment directly with the grower.</>,
            confirmLabel: kind === "call" ? "Call now" : kind === "message" ? "Open messages" : "Open email",
            icon: kind === "call" ? Phone : kind === "message" ? MessageCircle : Mail,
        });
        if (ok)
            window.location.href = kind === "email" ? `mailto:${encodeURIComponent(l.email)}` : `${kind === "call" ? "tel" : "sms"}:${l.phone.replace(/[^+0-9]/g,"")}`;
    };
    return (<div>
      <MTop back title="Contact the grower" sub={l.storeName}/>
      <MSection>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
          <img src={PHOTOS[l.photo]} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover"/>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-forest-900">{l.storeName}</p><p className="truncate text-xs text-stone-500">{l.pickup}, {l.city}</p><p className="truncate text-xs text-stone-500">{l.hours}</p></div>
          <AvailBadge l={l}/>
        </div>
      </MSection>
      <MSection title="Seller-approved contact">
        <div className="space-y-2">
          <MItem icon={hasPhone ? Phone : PhoneOff} title="Call" sub={hasPhone ? l.phone : "Not shared by the grower"} onClick={() => open("call")} disabled={!hasPhone} chevron/>
          <MItem icon={MessageCircle} tone="blue" title="Message" sub={hasPhone ? `${l.channel} · ${l.phone}` : "Not shared by the grower"} onClick={() => open("message")} disabled={!hasPhone} chevron/>
          <MItem icon={Mail} tone="gray" title="Email" sub={l.email || "Not shared by the grower"} onClick={() => open("email")} disabled={!l.email} chevron/>
        </div>
      </MSection>
      <MSection title="Before you contact">
        <ol className="space-y-2.5 rounded-2xl border border-line bg-white p-4 text-[13px] leading-snug text-stone-600">
          {["Check today's stock and the price.", "Agree on a pickup time at the grower's pickup point.", "Pay the grower in person at pickup. SproutSync never handles payment."].map((t, i) => (<li key={t} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-50 text-[11px] font-bold text-emerald-700">{i + 1}</span>{t}</li>))}
        </ol>
      </MSection>
      <MSection>
        <Callout tone="amber" title="Stay safe">Never send advance payment to accounts that aren't listed here. If anyone asks you to pay through SproutSync, it isn't us. Report the listing.</Callout>
        <button onClick={() => m.push({ id: "b-report", op })} className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-red-600"><Flag className="h-3.5 w-3.5"/>Report this listing</button>
      </MSection>
    </div>);
}
/* ---------------- Ratings (evaluator assessments) ---------------- */
function BRatings({ op }: {
    op: string;
}) {
    const { db } = useStore();
    const l = useListings().find((x) => x.operatorId === op);
    if (!l)
        return <Unavailable />;
    const evals = completedEvals(db.evaluations, op);
    return (<div>
      <MTop back title="Quality ratings" sub={l.storeName}/>
      <MSection><RatingBreakdown evals={evals} avg={l.rating.avg}/></MSection>
      <MSection title={`Quality checks (${evals.length})`}>
        {evals.length ? <div className="space-y-2">{evals.map((e) => <EvalCard key={e.id} e={e}/>)}</div> : <MCard><EmptyState compact icon={BadgeCheck} title="Not yet rated" description="Ratings appear after an approved evaluator checks a batch."/></MCard>}
      </MSection>
      <MSection><Callout tone="blue" title="About these ratings">They come from approved evaluators who checked real batches. They aren't customer reviews, don't certify food safety, and growers can't change them.</Callout></MSection>
    </div>);
}
/* ---------------- Report listing ---------------- */
function BReport({ op }: {
    op: string;
}) {
    const m = useMobile();
    const { actions } = useStore();
    const l = useListings().find((x) => x.operatorId === op);
    const [reason, setReason] = useState("");
    const [details, setDetails] = useState("");
    const [accurate, setAccurate] = useState(false);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    if (!l)
        return <Unavailable />;
    const errs = { reason: reason ? "" : "Choose a reason for the report.", details: v.minLen(details, 15, "Details"), accurate: accurate ? "" : "Confirm the report is accurate." };
    const submit = async () => {
        setTouched(true);
        const list = Object.values(errs).filter(Boolean);
        if (list.length)
            return void checkInput(m, list);
        if (!(await m.ask({ title: "Submit report?", body: `Your report about ${l.storeName} goes to the SproutSync administrator. The grower won't see who sent it.`, confirmLabel: "Submit report", icon: Flag })))
            return;
        setBusy(true);
        await wait(700);
        const r = await actions.submitReport({ operatorId: op, reason, details, source: "mobile" });
        setBusy(false);
        if (!r.ok)
            return void m.ask({ title: "Report not sent", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
        await m.ask({ title: "Report submitted", body: `${r.message} Thank you for helping keep listings accurate.`, tone: "success", confirmLabel: "Done", cancelLabel: null });
        m.back();
    };
    return (<div>
      <MTop back title="Report listing" sub={l.storeName}/>
      <MSection>
        <Callout tone="gray" icon={Info}>The administrator reads every report and can warn the grower, hide the listing or suspend the account. Please don't include payment or personal details.</Callout>
      </MSection>
      <MSection title="What's wrong?">
        <div className="space-y-2" role="radiogroup" aria-label="Report reason">
          {REPORT_REASONS.map((r) => <MOption key={r} label={r} selected={reason === r} onClick={() => setReason(r)}/>)}
        </div>
        {touched && errs.reason && <p className="mt-1.5 text-xs text-red-600" role="alert">{errs.reason}</p>}
      </MSection>
      <MSection>
        <MField label="Details" error={touched ? errs.details : ""} hint={`${details.length}/500 · at least 15 characters`}>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} placeholder="e.g. The listing showed available, but the seller said it sold out this morning." className={mTextarea(touched ? errs.details : "")}/>
        </MField>
        <label className="mt-3 flex items-start gap-2.5 text-[13px] text-stone-700"><input type="checkbox" checked={accurate} onChange={(e) => setAccurate(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"/>This report is accurate to the best of my knowledge.</label>
        {touched && errs.accurate && <p className="mt-1 text-xs text-red-600" role="alert">{errs.accurate}</p>}
      </MSection>
      <MActions><Button block size="lg" variant="danger" icon={Flag} loading={busy} onClick={submit}>Submit report</Button></MActions>
    </div>);
}
/* ---------------- Help, privacy, states ---------------- */
const BUYER_FAQ = [
    { q: "Do I need an account to buy?", a: "No. Anyone can browse growers, compare prices and contact sellers. Accounts are only for growers and evaluators approved by the administrator." },
    { q: "How do I buy sprouts?", a: "Open a grower's page, check stock and the next harvest date, then call or message them. You arrange pickup and pay the grower directly." },
    { q: "Can I pay in the app?", a: FAQ.find((f) => f.q.startsWith("Can buyers pay"))?.a ?? "No. There is no cart, checkout or payment." },
    { q: "What do the sprout ratings mean?", a: "Each rating is the average of quality checks by approved evaluators. They aren't customer reviews and don't certify food safety." },
    { q: "Are prices and stock always accurate?", a: "Growers update their own listings, so confirm the price and stock before pickup. Report listings that are often wrong." },
    { q: "What happens after I report a listing?", a: "The administrator reviews it and may dismiss it, warn the grower, hide the listing for 7 days or suspend the account." },
];
function BHelp() {
    return (<div>
      <MTop back title="Help & safety"/>
      <MSection title="Frequently asked"><MAccordion items={BUYER_FAQ}/></MSection>
      <MSection title="Buying safely">
        <ul className="space-y-2.5 rounded-2xl border border-line bg-white p-4 text-[13px] leading-snug text-stone-600">
          {["Use only the contact details shown on the grower's page.", "Inspect the sprouts at pickup: crisp, white stems and a fresh smell.", "Keep sprouts refrigerated and use them within 2–3 days.", "Never pay in advance to unverified accounts."].map((t) => <li key={t} className="flex gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/>{t}</li>)}
        </ul>
      </MSection>
      <MSection title="Contact SproutSync">
        <MRows rows={[["Email", "Use the published grower contact"], ["Response", "Confirm directly with the grower"]]}/>
      </MSection>
    </div>);
}
function BPrivacy() {
    const m = useMobile();
    const clear = async () => {
        if (await m.ask({ title: "Clear saved growers?", body: "This removes every saved grower from this phone.", tone: "danger", confirmLabel: "Clear all", icon: Trash2 }))
            m.clearSaved();
    };
    return (<div>
      <MTop back title="Privacy & data"/>
      <MSection title="Kept on this phone">
        <MRows rows={[["Saved growers", `${m.saved.length} saved`], ["Account", "None (guest)"], ["Location", "Not requested"]]}/>
        <Button block variant="outline" className="mt-3" icon={Trash2} disabled={!m.saved.length} onClick={clear}>Clear saved growers</Button>
      </MSection>
      <MSection title="Never collected">
        <ul className="space-y-2.5 rounded-2xl border border-line bg-white p-4 text-[13px] leading-snug text-stone-600">
          {["Payment or bank details. There is no checkout.", "Your contacts, calls or messages with growers.", "Precise location. City filters work without it."].map((t) => <li key={t} className="flex gap-2.5"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/>{t}</li>)}
        </ul>
      </MSection>
      <MSection title="When you report a listing">
        <p className="text-[13px] leading-relaxed text-stone-600">The reason and details you write go to the administrator with the time and source (mobile). No account or device identity is attached.</p>
      </MSection>
      <MSection><Callout tone="blue">Saved growers stay on this device. Staff records are saved to the protected workspace.</Callout></MSection>
    </div>);
}
type StateId = "loading" | "empty" | "offline" | "soldout" | "nocontact" | "location";
const STATES: {
    id: StateId;
    label: string;
    when: string;
}[] = [
    { id: "loading", label: "Loading", when: "Shown while growers load or filters change. The layout stays steady." },
    { id: "empty", label: "No results", when: "Shown when filters or a search match nothing, with a one-tap way out." },
    { id: "offline", label: "Offline", when: "Shown when the phone loses connection. Saved data stays readable." },
    { id: "soldout", label: "Sold out", when: "Listings stay visible when stock runs out, with the next harvest date." },
    { id: "nocontact", label: "Contact unavailable", when: "Shown when a grower hasn't shared contact details yet." },
    { id: "location", label: "Location denied", when: "If location is refused, results fall back to city sorting." },
];
function BStates() {
    const m = useMobile();
    const all = useListings();
    const [s, setS] = useState<StateId>("loading");
    const [retrying, setRetrying] = useState(false);
    const sample = all.find((l) => l.availability === "sold_out") ?? all[0];
    const retry = async () => { setRetrying(true); await wait(1200); setRetrying(false); m.toast("Still offline. Try again when you're connected."); };
    const meta = STATES.find((x) => x.id === s)!;
    return (<div>
      <MTop back title="App states" sub="How the app behaves when things go wrong"/>
      <div className="flex gap-2 overflow-x-auto px-4 pb-1 pt-3">
        {STATES.map((x) => <button key={x.id} onClick={() => setS(x.id)} aria-pressed={s === x.id} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", s === x.id ? "border-forest-900 bg-forest-900 text-white" : "border-line bg-white text-stone-600")}>{x.label}</button>)}
      </div>
      <MSection>
        <div className="min-h-[300px] rounded-3xl border border-line bg-white p-4">
          {s === "loading" && (<div aria-busy="true">
              <p className="flex items-center gap-1.5 text-xs text-stone-500"><Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600"/>Loading growers…</p>
              <div className="mt-3 space-y-2.5">{[0, 1, 2].map((i) => <div key={i} className="flex gap-3"><Skeleton className="h-16 w-16 shrink-0"/><div className="flex-1 space-y-2 pt-1"><Skeleton className="h-3.5 w-2/3"/><Skeleton className="h-3 w-1/2"/><Skeleton className="h-3 w-1/3"/></div></div>)}</div>
            </div>)}
          {s === "empty" && <EmptyState icon={PackageSearch} title="No growers match" description="Try another city, clear the availability filter or check the spelling." action={<Button size="sm" variant="outline" onClick={() => m.toast("Filters cleared")}>Clear filters</Button>}/>}
          {s === "offline" && (<div className="flex flex-col items-center py-6 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-600"><WifiOff className="h-7 w-7"/></span>
              <p className="mt-3 text-base font-bold text-forest-900">You're offline</p>
              <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-stone-500">Showing growers saved on this phone. Calling a grower still works.</p>
              <Button className="mt-5" size="sm" icon={RefreshCw} loading={retrying} onClick={retry}>Try again</Button>
            </div>)}
          {s === "soldout" && sample && (<div>
              <div className="flex gap-3">
                <img src={PHOTOS[sample.photo]} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover grayscale-[35%]"/>
                <div className="min-w-0"><p className="truncate text-sm font-bold text-forest-900">{sample.storeName}</p><p className="text-xs text-stone-500">{sample.city}</p><Badge tone="red" dot className="mt-1.5">Sold out</Badge></div>
              </div>
              <Callout tone="amber" className="mt-4" title={`Next harvest ${fmtDate(sample.nextHarvest)}`}>The listing stays visible so you can plan ahead or ask the grower about reserving.</Callout>
            </div>)}
          {s === "nocontact" && (<div className="flex flex-col items-center py-6 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-stone-100 text-stone-500"><PhoneOff className="h-7 w-7"/></span>
              <p className="mt-3 text-base font-bold text-forest-900">Contact unavailable</p>
              <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-stone-500">This grower hasn't shared contact details yet. Save them and check back later.</p>
              <div className="mt-5 grid w-full grid-cols-2 gap-2"><Button variant="outline" icon={Phone} disabled>Call</Button><Button variant="outline" icon={MessageCircle} disabled>Message</Button></div>
            </div>)}
          {s === "location" && (<div className="flex flex-col items-center py-6 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-blue-50 text-blue-600"><MapPinOff className="h-7 w-7"/></span>
              <p className="mt-3 text-base font-bold text-forest-900">Location access is off</p>
              <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-stone-500">Results are sorted by city instead of distance. You can allow location in your phone settings anytime.</p>
              <div className="mt-5 grid w-full grid-cols-2 gap-2"><Button variant="ghost" onClick={() => m.toast("Keeping city sorting")}>Not now</Button><Button onClick={() => m.toast("Open your browser or phone settings to allow location")}>Open settings</Button></div>
            </div>)}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-stone-500">{meta.when}</p>
      </MSection>
    </div>);
}

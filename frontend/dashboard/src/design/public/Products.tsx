import { useEffect, useState } from "react";
import { BadgeCheck, CalendarClock, Flag, MapPin, PackageSearch, Phone, Search, Store, Wallet } from "lucide-react";
import { useStore, publicListings, type PublicListing } from "../lib/store";
import { REPORT_REASONS, fmtShort, v } from "../lib/core";
import { navigate } from "../lib/hooks";
import { Badge, Button, Callout, Chips, EmptyState, Field, Modal, PHOTOS, SearchInput, Select, Skeleton, SproutRating, Textarea, useToast, cn } from "../components/kit";
import { PublicLayout } from "./PublicChrome";
import marketImg from "../../assets/prototype/market-handoff.jpg";
export const AVAIL: Record<PublicListing["availability"], {
    label: string;
    tone: "green" | "amber" | "red";
}> = {
    available: { label: "In stock", tone: "green" },
    limited: { label: "Limited stock", tone: "amber" },
    sold_out: { label: "Sold out", tone: "red" },
};
export function ProducerCard({ l, onOpen }: {
    l: PublicListing;
    onOpen: () => void;
}) {
    return (<button onClick={onOpen} className="group flex flex-col overflow-hidden rounded-[26px] border border-line bg-white text-left transition hover:-translate-y-1 hover:shadow-[0_24px_50px_-30px_rgba(8,27,20,0.5)]">
      <div className="relative aspect-[4/3] overflow-hidden bg-stone-100">
        <img src={PHOTOS[l.photo]} alt={`Fresh mung bean sprouts from ${l.storeName}`} className={cn("h-full w-full object-cover transition duration-500 group-hover:scale-105", l.availability === "sold_out" && "grayscale-[35%]")} loading="lazy"/>
        <div className="absolute inset-x-3 top-3 flex justify-between gap-1.5"><Badge tone={AVAIL[l.availability].tone} dot className="bg-white/95">{AVAIL[l.availability].label}</Badge>{l.moderation === "warned" && <Badge tone="amber" className="bg-white/95">Under review</Badge>}</div>
        <div className="absolute bottom-3 right-3 rounded-full bg-forest-900/90 px-3 py-1.5 text-sm font-bold text-white backdrop-blur">₱{l.pricePerKg}<span className="text-[11px] font-medium text-forest-200"> / kg</span></div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700"><BadgeCheck className="h-3.5 w-3.5"/>Verified grower</p>
        <h3 className="mt-1 text-lg font-bold text-forest-900">{l.storeName}</h3>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500"><MapPin className="h-3.5 w-3.5 shrink-0"/>{l.city} · {l.pickup}</p>
        <div className="mt-auto flex items-end justify-between gap-2 border-t border-line pt-3.5 mt-5">
          <SproutRating value={l.rating.avg} count={l.rating.count} size={14}/>
          <span className="text-right text-[11px] text-stone-500"><span className="block font-semibold text-forest-900">Next harvest</span>{fmtShort(l.nextHarvest)}</span>
        </div>
      </div>
    </button>);
}
export function ReportListingModal({ open, onClose, listing, source = "web" }: {
    open: boolean;
    onClose: () => void;
    listing: PublicListing | null;
    source?: "web" | "mobile";
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [reason, setReason] = useState(REPORT_REASONS[0]);
    const [details, setDetails] = useState("");
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const err = v.minLen(details, 15, "Details");
    useEffect(() => { if (open) {
        setDetails("");
        setTouched(false);
        setReason(REPORT_REASONS[0]);
    } }, [open]);
    const submit = async () => {
        setTouched(true);
        if (err || !listing)
            return;
        setBusy(true);
        await new Promise((r) => setTimeout(r, 650));
        const r = await actions.submitReport({ operatorId: listing.operatorId, reason, details, source });
        setBusy(false);
        if (r.ok) {
            toast({ title: "Report sent", description: r.message });
            onClose();
        }
    };
    return (<Modal open={open} onClose={onClose} icon={Flag} iconTone="red" title={`Report ${listing?.storeName ?? "listing"}`} description="Reports go to the SproutSync administrator. Please don't include payment or personal ID details." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button variant="danger" size="sm" loading={busy} onClick={submit}>Send report</Button></>}>
      <div className="space-y-4">
        <Field label="What's wrong?" htmlFor="rep-reason" required><Select id="rep-reason" value={reason} onChange={(e) => setReason(e.target.value)}>{REPORT_REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="What happened?" htmlFor="rep-details" required error={touched ? err : ""} hint="At least 15 characters. Describe the listing problem only."><Textarea id="rep-details" value={details} maxLength={500} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. The listing said in stock but the grower said it sold out this morning."/></Field>
      </div>
    </Modal>);
}
type Sort = "rating" | "price" | "harvest";
let directoryCounted = false;
export function ProductsPage() {
    const { db, actions, directory } = useStore();
    const [q, setQ] = useState("");
    const [city, setCity] = useState("All");
    const [avail, setAvail] = useState<"all" | "available" | "limited" | "sold_out">("all");
    const [sort, setSort] = useState<Sort>("rating");
    const loading = directory.loading;
    const all = publicListings(db);
    const cities = ["All", ...Array.from(new Set(all.map((l) => l.city)))];
    // One directory visit per page load feeds the buyer-traffic trend (no personal data).
    useEffect(() => { if (!directoryCounted) {
        directoryCounted = true;
        actions.recordVisit();
    } }, [actions]);
    const list = all
        .filter((l) => `${l.storeName} ${l.city} ${l.operator.serialId} ${l.pickup}`.toLowerCase().includes(q.toLowerCase()))
        .filter((l) => city === "All" || l.city === city)
        .filter((l) => avail === "all" || l.availability === avail)
        .sort((a, b) => (sort === "price" ? a.pricePerKg - b.pricePerKg : sort === "harvest" ? a.nextHarvest.localeCompare(b.nextHarvest) : (b.rating.avg ?? 0) - (a.rating.avg ?? 0)));
    return (<PublicLayout>
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:py-16">
          <div>
            <Badge tone="lime" icon={Store}>Fresh sprouts directory</Badge>
            <h1 className="mt-4 font-display text-[40px] font-semibold leading-[1.05] tracking-tight text-forest-900 sm:text-[52px]">Fresh togue from <em className="font-medium text-emerald-700">verified</em> local growers</h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-stone-600">Compare stock, price and quality rating, then contact the grower yourself. No account, cart or online payment — you pay at pickup.</p>
            <ol className="mt-6 grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-4">
              {[[Search, "Find a grower"], [CalendarClock, "Check stock"], [Phone, "Contact them"], [Wallet, "Pay at pickup"]].map(([Icon, s], i) => { const I = Icon as typeof Search; return <li key={i} className="rounded-2xl border border-line bg-white p-3"><I className="h-4 w-4 text-emerald-700"/><p className="mt-2 text-xs font-bold text-forest-900">{s as string}</p></li>; })}
            </ol>
          </div>
          <img src={marketImg} alt="A local grower handing a bag of fresh sprouts to a buyer at a neighbourhood market" className="aspect-[3/2] w-full rounded-[32px] object-cover shadow-[0_40px_80px_-40px_rgba(8,27,20,0.55)]"/>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="flex flex-col gap-3 rounded-[24px] border border-line bg-white p-3 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Search grower, city or pickup point…" className="lg:w-80"/>
          <Select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="h-10 rounded-full lg:w-44">{cities.map((c) => <option key={c} value={c}>{c === "All" ? "All cities" : c}</option>)}</Select>
          <Chips value={avail} onChange={setAvail} options={[{ id: "all", label: "All" }, { id: "available", label: "In stock" }, { id: "limited", label: "Limited" }, { id: "sold_out", label: "Sold out" }]}/>
          <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-10 rounded-full lg:ml-auto lg:w-48"><option value="rating">Best rated first</option><option value="price">Lowest price first</option><option value="harvest">Harvesting soonest</option></Select>
        </div>
        <p className="mt-4 text-xs text-stone-500" aria-live="polite">{loading ? "Finding growers…" : `${list.length} grower${list.length === 1 ? "" : "s"} found`} · stock and ratings update straight from growers and evaluators</p>
        <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {loading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-[380px] rounded-[26px]"/>) : list.map((l) => <ProducerCard key={l.operatorId} l={l} onOpen={() => navigate(`/products/${l.operator.serialId}`)}/>)}
        </div>
        {!loading && !directory.error && !list.length && <EmptyState icon={PackageSearch} title={all.length ? "No growers match your filters" : "No stores published yet"} description={all.length ? "Try another city or show all stock levels." : "Verified growers will appear here after they publish their store."} action={<Button variant="outline" size="sm" onClick={() => { setQ(""); setCity("All"); setAvail("all"); }}>Clear filters</Button>}/>}
        {directory.hasMore && <Button className="mt-5" variant="outline" loading={directory.loading} onClick={directory.loadMore}>Load more growers</Button>}
        <Callout tone="gray" className="mt-8" title="About this directory">Only administrator-verified growers with active accounts appear here. Stock and prices are set by growers and may change — always confirm before pickup. Each grower has their own page you can bookmark or share, and you can report a misleading listing from it.</Callout>
      </section>
    </PublicLayout>);
}

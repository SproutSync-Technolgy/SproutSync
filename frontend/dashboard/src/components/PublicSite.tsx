import { useState, type ReactNode } from "react";
import { ArrowRight, ClipboardCheck, Droplets, Leaf, MapPin, Menu, Search, ShieldCheck, ShoppingBasket, Smartphone, Sprout, Store, Thermometer, X } from "lucide-react";
import { motion } from "motion/react";
import { Btn, Logo } from "./ProtoPrimitives";
import { useDirectory, type PublicStore } from "../data/directory";
import chamber from "../assets/prototype/chamber.png";
import harvest from "../assets/prototype/sprouts-harvest-bowl.jpg";
import growing from "../assets/prototype/sprouts-growing-day3.jpg";
import early from "../assets/prototype/sprouts-early-day1.jpg";
import packed from "../assets/prototype/product-packed-sprouts.jpg";
import market from "../assets/prototype/market-handoff.jpg";

export const storePhotos = { harvest, growing, early, packed, market };
const availability = { available: "In stock", limited: "Limited stock", sold_out: "Sold out" };
const money = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 2 }).format(value);
const date = (value: string | null) => value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : "Ask the grower";

export function PublicLayout({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const path = window.location.pathname;
  const links = [["Home", "/"], ["How it works", "/#how"], ["Fresh sprouts", "/products"], ["Our system", "/system"]];
  return <div className="public-site">
    <a className="skip-link" href="#public-main">Skip to content</a>
    <header className="public-header"><div className="public-header-inner">
      <a className="public-brand" href="/" aria-label="SproutSync home"><Logo className="h-10 w-10" /><strong>SproutSync</strong></a>
      <nav className="public-desktop-nav" aria-label="Public navigation">{links.map(([label, href]) => <a key={label} href={href} aria-current={path === href ? "page" : undefined}>{label}</a>)}</nav>
      <div className="public-header-actions"><a className="public-sign-in" href="/login">Sign in</a><a className="public-button" href="/register">Get started <ArrowRight size={15} /></a><button className="icon-button public-menu-toggle" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} aria-controls="public-mobile-nav" onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button></div>
    </div>{menu && <nav id="public-mobile-nav" className="public-mobile-nav" aria-label="Public mobile navigation">{links.map(([label, href]) => <a key={label} href={href}>{label}</a>)}<a href="/login">Sign in</a></nav>}</header>
    <main id="public-main">{children}</main>
    <footer className="public-footer"><div className="public-container public-footer-grid"><div><a className="public-brand" href="/"><Logo className="h-10 w-10" /><strong>SproutSync</strong></a><p>Smart sprout growing. One place for growers, quality checkers and local buyers.</p><small>Chamber images illustrate the system. Public pages do not expose private operational readings.</small></div><div><h2>Explore</h2><a href="/#how">How it works</a><a href="/products">Fresh sprouts</a><a href="/system">Our system</a><a href="/download">Mobile app</a></div><div><h2>Join</h2><a href="/login">Sign in</a><a href="/register?role=operator">Join as a grower</a><a href="/register?role=evaluator">Join as an evaluator</a><a href="/admin">Administrator console</a></div></div><p className="public-copyright">© 2026 SproutSync · Contact and pay the grower directly. No online payments.</p></footer>
  </div>;
}

const journey = [
  { icon: Leaf, title: "Load the seeds", text: "Prepare mung beans and record a batch in your grower workspace.", who: "Grower" },
  { icon: Droplets, title: "Follow the watering plan", text: "Review the chamber schedule and recorded rinses. Check the machine when it needs attention.", who: "Chamber" },
  { icon: Thermometer, title: "Keep watch", text: "Monitor recorded conditions and respond to alerts in your own workspace.", who: "Grower" },
  { icon: Sprout, title: "Harvest & record", text: "Track the batch through harvest and retain its production history.", who: "Grower" },
  { icon: ClipboardCheck, title: "Quality check", text: "Share evidence with an evaluator for an independent 1–5 assessment.", who: "Evaluator" },
  { icon: ShoppingBasket, title: "Sell locally", text: "Publish a store so buyers can find and contact you directly.", who: "Buyer" },
];
const paths = [
  { icon: Sprout, title: "I grow sprouts", text: "Track your batches, monitor your chamber and connect with local buyers.", cta: "Join as a grower", to: "/register?role=operator", note: "Administrator approval required" },
  { icon: ClipboardCheck, title: "I check quality", text: "Review shared growing evidence and submit an independent quality assessment.", cta: "Join as an evaluator", to: "/register?role=evaluator", note: "Access is granted by the grower or administrator" },
  { icon: ShoppingBasket, title: "I want to buy", text: "Find fresh sprouts, compare published information and contact the grower.", cta: "Browse fresh sprouts", to: "/products", note: "No account needed" },
];

export function PublicHome() {
  return <PublicLayout>
    <section className="public-container public-hero"><motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><span className="public-eyebrow"><span>GROW</span> Smart mung bean sprout chamber</span><h1>Fresh sprouts, grown <em>on schedule.</em></h1><p>SproutSync brings growing records, chamber monitoring, independent quality checks and local buyers together — from the first seed to the next harvest.</p><div className="public-cta-row"><a className="public-button" href="/register">Get started <ArrowRight size={18} /></a><a className="public-button public-button-outline" href="/products"><Store size={18} /> Browse fresh sprouts</a></div><dl className="public-hero-facts">{[["3 trays", "one batch at a time"], ["Your chamber", "conditions & watering"], ["1–5 rating", "independent assessments"]].map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl></motion.div><motion.figure initial={{ opacity: 0, scale: .98 }} animate={{ opacity: 1, scale: 1 }} className="public-chamber"><img src={chamber} alt="SproutSync concept chamber with a clean-water tank, three sprout trays and a used-water tank" /><figcaption>Concept model · Measurements appear only in authorized workspaces</figcaption></motion.figure></section>
    <section id="how" className="public-section public-section-soft"><div className="public-container"><SectionTitle eyebrow="How SproutSync works" title="One shared record. Four connected roles." text="Each person gets a focused view of the work they can do." /><div className="public-role-map">{paths.map((p) => <a href={p.to} key={p.title}><p.icon size={28} /><h3>{p.title}</h3><p>{p.text}</p><span>{p.cta} <ArrowRight size={15} /></span></a>)}<a href="/admin"><ShieldCheck size={28} /><h3>I manage the system</h3><p>Manage staff access, oversee equipment and moderate published stores.</p><span>Administrator console <ArrowRight size={15} /></span></a></div></div></section>
    <section className="public-container public-section"><SectionTitle eyebrow="From seed to sale" title="Six steps, start to finish" text="Keep every handoff clear, from growing and quality review to contacting a local seller." /><ol className="public-journey">{journey.map((s, i) => <li key={s.title}><span className="public-step-icon"><s.icon /></span><div><small>0{i + 1} · {s.who}</small><h3>{s.title}</h3><p>{s.text}</p></div></li>)}</ol></section>
    <section className="public-feature-dark"><div className="public-container public-feature-grid"><div><span className="public-kicker">Your growing day, together</span><h2>Your chamber, <em>in your pocket.</em></h2><p>Review conditions, batches, watering records and alerts wherever you work. Fresh readings show their time and source; disconnected equipment stays clearly marked.</p><div className="public-cta-row"><a className="public-button public-button-lime" href="/operator">Open grower workspace <ArrowRight size={17} /></a><a href="/download?start=1" className="public-text-link"><Smartphone size={18} /> Get the mobile app</a></div></div><img src={growing} alt="Mung bean sprouts growing in a production tray" loading="lazy" /></div></section>
    <section className="public-container public-section"><div className="public-section-header"><SectionTitle eyebrow="Fresh from local growers" title="Buy sprouts near you" text="Browse published stores, then confirm price, stock and pickup directly with the grower." /><a className="public-button public-button-outline" href="/products">See all growers <ArrowRight size={17} /></a></div><div className="public-photo-strip"><img src={harvest} alt="Freshly harvested mung bean sprouts" loading="lazy" /><img src={packed} alt="Sprouts packed for local pickup" loading="lazy" /><img src={market} alt="Local produce handoff" loading="lazy" /></div></section>
    <section className="public-section public-section-soft"><div className="public-container"><SectionTitle eyebrow="Pick your path" title="Where do you fit in?" /><div className="public-paths">{paths.map((p) => <article key={p.title}><p.icon size={28} /><h3>{p.title}</h3><p>{p.text}</p><small>{p.note}</small><a className="public-button public-button-outline" href={p.to}>{p.cta} <ArrowRight size={16} /></a></article>)}</div></div></section>
    <section className="public-container public-section public-faq"><SectionTitle eyebrow="A few helpful answers" title="Before you start" />{[["Do buyers need an account?", "No. Buyers can browse published stores and contact growers without signing in."], ["Can anyone open a grower's records?", "No. Growers see their own workspace, evaluators need explicit access, and administrators oversee the system. Buyers see only published store information."], ["Does SproutSync take payments?", "No. Confirm availability, pickup and payment arrangements directly with the grower."], ["Are quality scores a safety certificate?", "No. Scores are independent assessments of shared batches. They are not food-safety certification."]].map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
  </PublicLayout>;
}

function SectionTitle({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return <div className="public-section-title"><span className="public-kicker">{eyebrow}</span><h2>{title}</h2>{text && <p>{text}</p>}</div>;
}
function QualityRating({ store }: { store: PublicStore }) {
  return <span className="public-quality"><Sprout size={17} aria-hidden="true" />{store.rating_average === null ? "Not yet rated" : `${store.rating_average.toFixed(1)} / 5 · ${store.rating_count} assessments`}</span>;
}
function StoreCard({ store }: { store: PublicStore }) {
  return <a className="public-store-card" href={`/products/${encodeURIComponent(store.id)}`}><div className="public-store-photo"><img src={storePhotos[store.photo_key]} alt={`Sprout illustration for ${store.store_name}`} loading="lazy" /><span className={`public-stock ${store.availability}`}>{availability[store.availability]}</span><strong>{money(store.price_per_kg)} <small>/ kg</small></strong></div><div className="public-store-copy"><span className="public-kicker">Grower store</span><h2>{store.store_name}</h2><p><MapPin size={14} /> {store.city} · {store.pickup}</p><QualityRating store={store} /><p>Next harvest: {date(store.next_harvest_at)}</p></div></a>;
}
export function Products({ storeId }: { storeId?: string }) {
  const { stores, loading, error, retry } = useDirectory();
  const [query, setQuery] = useState("");
  const [stock, setStock] = useState("all");
  const [sort, setSort] = useState("name");
  const store = stores.find((s) => s.id === storeId);
  const visible = stores.filter((s) => `${s.store_name} ${s.city}`.toLowerCase().includes(query.trim().toLowerCase()) && (stock === "all" || s.availability === stock)).sort((a, b) => sort === "price" ? a.price_per_kg - b.price_per_kg : sort === "rating" ? (b.rating_average ?? -1) - (a.rating_average ?? -1) : a.store_name.localeCompare(b.store_name));
  return <PublicLayout><section className="public-container public-section">
    <a className="public-back" href={storeId ? "/products" : "/"}>← {storeId ? "All growers" : "Home"}</a>
    {loading ? <div role="status" className="public-state">Loading published stores…</div> : error ? <div className="public-state" role="alert"><h1>We couldn’t load the stores</h1><p>{error}</p><Btn onClick={retry}>Try again</Btn></div> : storeId ? store ? <><div className="public-store-detail"><img src={storePhotos[store.photo_key]} alt={`Sprout illustration for ${store.store_name}`} /><div><span className="public-kicker">Grower store</span><h1>{store.store_name}</h1><p><MapPin size={16} /> {store.city}</p><QualityRating store={store} /><h2>{money(store.price_per_kg)} / kg</h2><p>{availability[store.availability]} · Minimum {store.min_order_kg} kg</p><p>{store.description}</p><dl className="public-store-facts"><div><dt>Pickup</dt><dd>{store.pickup}</dd></div><div><dt>Hours</dt><dd>{store.hours || "Confirm with grower"}</dd></div><div><dt>Next harvest</dt><dd>{date(store.next_harvest_at)}</dd></div></dl><div className="public-cta-row">{store.contact_phone && <a className="public-button" href={`tel:${store.contact_phone.replace(/[^+\d]/g, "")}`}>Call the grower</a>}{store.contact_email && <a className="public-button public-button-outline" href={`mailto:${store.contact_email}`}>Email the grower</a>}</div><p className="public-note">Confirm stock, price and pickup before travelling. Payments happen directly with the grower. Images are illustrations, not photographs of this grower’s current stock.</p><small>Listing updated {new Date(store.updated_at).toLocaleString()}</small></div></div></> : <div className="public-state"><h1>This store isn’t available</h1><p>It may be unpublished or under review.</p><a className="public-button" href="/products">Browse growers</a></div> : <><SectionTitle eyebrow="Fresh from local growers" title="Find your next fresh harvest" text="Compare published stores and independent quality scores. No account, cart or online payment." /><div className="public-directory-tools"><label><span>Search growers or city</span><div className="public-search"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Store name or city" /></div></label><label><span>Availability</span><select value={stock} onChange={(e) => setStock(e.target.value)}><option value="all">All stock</option>{Object.entries(availability).map(([key, value]) => <option value={key} key={key}>{value}</option>)}</select></label><label><span>Sort by</span><select value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">Store name</option><option value="price">Lowest price</option><option value="rating">Highest rating</option></select></label></div><p className="public-note" role="status">{visible.length} {visible.length === 1 ? "store" : "stores"}</p>{visible.length ? <div className="public-store-grid">{visible.map((s) => <StoreCard key={s.id} store={s} />)}</div> : <div className="public-state"><Store size={35} /><h2>{stores.length ? "No stores match your search" : "No stores published yet"}</h2><p>{stores.length ? "Try another city or choose all stock." : "Growers will appear here when they publish their store information."}</p>{stores.length > 0 && <Btn variant="outline" onClick={() => { setQuery(""); setStock("all"); }}>Clear filters</Btn>}</div>}</>}
  </section></PublicLayout>;
}

export function SystemPage() {
  return <PublicLayout><section className="public-container public-section"><SectionTitle eyebrow="The SproutSync system" title="A clear role for every person" text="Growing, independent quality review and local discovery share one process with controlled access." /><div className="public-paths">{paths.map((p) => <article key={p.title}><p.icon /><h2>{p.title}</h2><p>{p.text}</p><small>{p.note}</small></article>)}</div><div className="public-state"><ShieldCheck size={32} /><h2>Access follows your approved role</h2><p>Administrators manage accounts and equipment. Growers manage their own production. Evaluators review explicitly shared evidence. Buyers see only published stores and aggregate ratings.</p><a className="public-button" href="/login">Sign in to your workspace</a></div><div className="public-feature-grid"><img src={chamber} alt="Concept illustration of the SproutSync three-tray chamber" /><div><h2>The machine and the workspace</h2><p>The controller provides sensor measurements and handles local equipment behavior. The application keeps role-scoped records and makes freshness, disconnection and faults visible.</p><p>Chamber wiring, safe limits and energized behavior require separate hardware validation. An app screen does not establish a working or safe physical process.</p></div></div></section></PublicLayout>;
}

export function RoleEntry() {
  return <PublicLayout><section className="public-container public-section"><SectionTitle eyebrow="Welcome to SproutSync" title="Choose your workspace" text="Sign in with your approved account. Choosing a workspace does not change your role or grant access." /><div className="public-paths">{[
    { icon: Sprout, title: "Grower", text: "Track your own batches, chamber and store.", href: "/login?role=operator" },
    { icon: ClipboardCheck, title: "Quality evaluator", text: "Review explicitly shared records and submit independent assessments.", href: "/login?role=evaluator" },
    { icon: ShieldCheck, title: "Administrator", text: "Manage staff, equipment, publication and system oversight.", href: "/admin" },
  ].map((role) => <article key={role.title}><role.icon /><h2 className="text-2xl">{role.title}</h2><p>{role.text}</p><a className="public-button public-button-outline" href={role.href}>Sign in as {role.title.toLowerCase()} <ArrowRight size={16} /></a></article>)}</div><div className="public-state"><ShoppingBasket /><h2>Just looking for fresh sprouts?</h2><p>Buyers can browse without an account.</p><a className="public-button" href="/products">Continue as a guest buyer</a></div></section></PublicLayout>;
}

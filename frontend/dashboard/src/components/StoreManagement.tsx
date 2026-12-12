import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck, Store } from "lucide-react";
import { directoryRequest, PHOTO_KEYS, type StoreInput, type StoreListing } from "../data/directory";
import { Btn } from "./ProtoPrimitives";
import { storePhotos } from "./PublicSite";

const initial: StoreInput = { store_name: "", city: "", pickup: "", hours: "", price_per_kg: 60, min_order_kg: 1, availability: "sold_out", next_harvest_at: null, contact_phone: "", contact_email: "", description: "", photo_key: "harvest", published: false };

export function StoreEditor() {
  const [listing, setListing] = useState<StoreListing | null>(null);
  const [form, setForm] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setLoadFailed(false);
    directoryRequest<StoreListing | null>("own_store_listing").then((data) => {
      if (!active) return;
      setListing(data);
      if (data) setForm(Object.fromEntries(Object.keys(initial).map((key) => [key, data[key as keyof StoreListing]])) as StoreInput);
    }).catch((failure: Error) => { if (active) { setError(failure.message); setLoadFailed(true); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);
  const change = <K extends keyof StoreInput>(key: K, value: StoreInput[K]) => { setForm((current) => ({ ...current, [key]: value })); setSaved(""); };
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setSaved("");
    if (form.published && !form.contact_phone.trim() && !form.contact_email.trim()) { setError("Add a public phone number or email before publishing."); setBusy(false); return; }
    try {
      const data = await directoryRequest<StoreListing>("save_store_listing", { listing: form });
      setListing(data);
      setSaved(data.moderation === "hidden" ? "Store saved. It remains hidden pending administrator review." : data.published ? "Store saved and published to the buyer directory." : "Draft saved. Buyers cannot see this store.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Your store could not be saved."); }
    finally { setBusy(false); }
  }
  if (loading) return <section className="surface" role="status">Loading your store…</section>;
  if (loadFailed) return <section className="surface"><h2>We couldn’t open your store</h2><p role="alert">{error}</p><Btn variant="outline" onClick={() => setAttempt((n) => n + 1)}>Try again</Btn></section>;
  return <section className="surface">
    <div className="public-section-header"><div><h2 className="text-xl font-bold">Your public store</h2><p className="public-note">Only information you enter here is shared with buyers. Keep private profile details separate.</p></div>{listing?.published && listing.moderation === "visible" && <a href={`/products/${listing.id}`} target="_blank" rel="noreferrer" className="public-button public-button-outline">Open store <ExternalLink size={15} /></a>}</div>
    {listing?.moderation === "hidden" && <p className="sample-data-banner" role="status">An administrator has hidden this store. You can edit it, but only an administrator can restore its directory eligibility.</p>}
    <form onSubmit={save} className="mt-6">
      <fieldset disabled={busy} className="store-editor-grid">
        <label className="field">Store name<input required minLength={2} maxLength={120} value={form.store_name} onChange={(e) => change("store_name", e.target.value)} /></label>
        <label className="field">City or municipality<input required minLength={2} maxLength={120} value={form.city} onChange={(e) => change("city", e.target.value)} /></label>
        <label className="field">Pickup instructions<input required minLength={2} maxLength={240} value={form.pickup} onChange={(e) => change("pickup", e.target.value)} /></label>
        <label className="field">Opening hours<input maxLength={120} value={form.hours} onChange={(e) => change("hours", e.target.value)} /></label>
        <label className="field">Price (PHP per kg)<input required type="number" min="0.01" max="1000000" step="0.01" value={form.price_per_kg} onChange={(e) => change("price_per_kg", Number(e.target.value))} /></label>
        <label className="field">Minimum order (kg)<input required type="number" min="0.01" max="10000" step="0.01" value={form.min_order_kg} onChange={(e) => change("min_order_kg", Number(e.target.value))} /></label>
        <label className="field">Availability<select value={form.availability} onChange={(e) => change("availability", e.target.value as StoreInput["availability"])}><option value="available">In stock</option><option value="limited">Limited stock</option><option value="sold_out">Sold out</option></select></label>
        <label className="field">Next harvest (optional)<input type="date" value={form.next_harvest_at?.slice(0, 10) ?? ""} onChange={(e) => change("next_harvest_at", e.target.value ? new Date(`${e.target.value}T12:00:00`).toISOString() : null)} /><small>Displayed as a date in the buyer’s local time.</small></label>
        <label className="field">Public phone number<input type="tel" maxLength={40} value={form.contact_phone} onChange={(e) => change("contact_phone", e.target.value)} autoComplete="off" /><small>Use a business contact you agree to publish.</small></label>
        <label className="field">Public email<input type="email" maxLength={320} value={form.contact_email} onChange={(e) => change("contact_email", e.target.value)} autoComplete="off" /></label>
        <label className="field full">About your store<textarea rows={4} maxLength={2000} value={form.description} onChange={(e) => change("description", e.target.value)} /></label>
        <label className="field">Store illustration<select value={form.photo_key} onChange={(e) => change("photo_key", e.target.value as StoreInput["photo_key"])}>{PHOTO_KEYS.map((key) => <option value={key} key={key}>{key[0].toUpperCase() + key.slice(1)}</option>)}</select><small>Illustration only; it does not represent your current stock.</small></label>
        <img className="store-editor-photo" src={storePhotos[form.photo_key]} alt="Selected store illustration" />
        <label className="full flex items-start gap-3 text-sm"><input type="checkbox" checked={form.published} onChange={(e) => change("published", e.target.checked)} /><span>Publish this store and its contact details to anyone browsing SproutSync. Uncheck to save privately or remove it from the directory.</span></label>
      </fieldset>
      {error && <p className="mt-4 text-red-700" role="alert">{error}</p>}
      {saved && <p className="mt-4 flex items-center gap-2 text-emerald-700" role="status"><CheckCircle2 size={17} />{saved}</p>}
      <div className="store-editor-actions"><Btn type="submit" loading={busy} loadingLabel="Saving store…"><Store size={17} />Save store</Btn><p className="public-note">{listing ? `Last saved ${new Date(listing.updated_at).toLocaleString()}` : "Your store starts as a private draft."}</p></div>
    </form>
  </section>;
}

export function StoreModeration() {
  const [stores, setStores] = useState<StoreListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<StoreListing | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [more, setMore] = useState(false);
  async function load(offset: number) {
    setLoading(true); setError("");
    try {
      const next = await directoryRequest<StoreListing[]>("admin_store_listings", { page_limit: 100, page_offset: offset });
      setStores((current) => offset ? [...current, ...next] : next); setMore(next.length === 100);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Stores could not be loaded."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(0); }, [attempt]);
  async function moderate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      const next = await directoryRequest<StoreListing>("moderate_store_listing", { store_id: selected.id, new_moderation: selected.moderation === "visible" ? "hidden" : "visible", decision_reason: reason.trim() });
      setStores((current) => current.map((store) => store.id === next.id ? next : store));
      setNotice(`Moderation saved for ${next.store_name}. ${next.moderation === "hidden" ? "Buyers can no longer see it." : "It is eligible for publication if the grower has published it."}`);
      setSelected(null); setReason("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Moderation was not saved."); }
    finally { setBusy(false); }
  }
  return <section className="surface"><div className="public-section-header"><div><h2 className="text-xl font-bold">Published stores & moderation</h2><p className="public-note">Hiding removes a store from buyer pages. Restoring eligibility keeps the grower’s publication preference.</p></div><Btn variant="outline" disabled={loading || busy} onClick={() => setAttempt((n) => n + 1)}><RefreshCw size={15} />Refresh stores</Btn></div>
    {error && <p role="alert" className="my-4 text-red-700">{error} <button className="table-link" onClick={() => setAttempt((n) => n + 1)}>Try again</button></p>}
    {notice && <p role="status" className="my-4 text-emerald-700">{notice}</p>}
    {selected && <form onSubmit={moderate} className="my-6 rounded-2xl border border-border p-5"><h3 className="font-bold">{selected.moderation === "visible" ? "Hide" : "Restore eligibility for"} {selected.store_name}</h3><label className="field mt-4">Decision reason<textarea required minLength={10} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} disabled={busy} /><small>Retained in private moderation history. At least 10 characters.</small></label><div className="store-editor-actions"><Btn type="submit" loading={busy}>Save moderation decision</Btn><Btn variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Btn></div></form>}
    {loading && <p role="status" className="py-6">Loading stores…</p>}
    {!loading && !error && !stores.length && <div className="public-state"><Store /><h3>No grower stores yet</h3><p>Drafts and published stores appear here after a grower saves a listing.</p></div>}
    <div className="mt-5 space-y-4">{stores.map((store) => <article className="rounded-2xl border border-border p-5" key={store.id}><div className="public-section-header"><div><h3 className="font-bold">{store.store_name}</h3><p className="public-note">{store.city} · Operator #{store.owner_id} · {store.published ? "Published" : "Private draft"} · {store.moderation === "hidden" ? "Hidden by administrator" : "Eligible for publication"}</p></div><Btn variant="outline" disabled={busy} onClick={() => { setSelected(store); setReason(""); setNotice(""); }}>{store.moderation === "visible" ? "Hide store" : "Restore eligibility"}</Btn></div></article>)}</div>
    {more && <div className="mt-5"><Btn variant="outline" disabled={loading} onClick={() => void load(stores.length)}>Load more stores</Btn></div>}
  </section>;
}

export function RoleAccessGuide() {
  const rows = [
    ["Published stores and public contacts", "Read", "Read", "Read", "Read"],
    ["Accounts and staff roles", "Manage", "—", "—", "—"],
    ["Production records", "Fleet read", "Own workspace", "Explicitly shared", "—"],
    ["Batch changes and irrigation controls", "—", "Own records/device", "—", "—"],
    ["Independent quality assessments", "Audit", "Read", "Submit for shared batches", "Aggregate only"],
    ["Store information", "Moderate publication", "Manage own store", "—", "Read published"],
  ];
  return <section className="surface"><ShieldCheck size={30} className="text-emerald-700" /><h2 className="mt-4 text-xl font-bold">Four roles, clear access</h2><p className="public-note mt-2">Roles determine available actions. Ownership, explicit evaluator grants and active-account checks also apply at the API and database.</p><div className="mt-5 overflow-x-auto"><table className="permission-matrix"><thead><tr>{["Capability", "Administrator", "Grower", "Evaluator", "Guest buyer"].map((title) => <th scope="col" key={title}>{title}</th>)}</tr></thead><tbody>{rows.map(([title, ...values]) => <tr key={title}><th scope="row">{title}</th>{values.map((value, i) => <td key={i}>{value}</td>)}</tr>)}</tbody></table></div><p className="public-note mt-5">Legacy “superadmin” accounts are administrators. Pending accounts have no operational access. Choosing a role while signing in never grants permissions.</p></section>;
}

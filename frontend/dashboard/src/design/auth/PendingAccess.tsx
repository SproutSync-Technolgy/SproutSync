import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { fetchAdminBootstrap } from "../../data/workspace";
import { useStore } from "../lib/store";
import { DEFAULT_CITY, citiesForProvince, enabledProvinces, isSinglePilotLocation, provinceForCity } from "../lib/phLocations";
import { navigate } from "../lib/hooks";
import { Badge, Button, Callout, Field, Input, Logo, Select } from "../components/kit";
export function PendingAccess(){
  const {db,actions,session,workflowReady,workflowError,refresh}=useStore();const metadata=session?.user.user_metadata??{};const latest=db.applications[0];const submitted=useRef(false);
  const [isAdminAccount, setIsAdminAccount] = useState(false);
  const adminUrl = (import.meta.env.VITE_ADMIN_WEB_URL ?? (import.meta.env.PROD ? "https://admin-sprout-sync.vercel.app" : "http://localhost:5174")).trim();
  const savedRole = typeof window !== 'undefined' ? sessionStorage.getItem('sproutsync:pending_role') : null;
  const initialRole = metadata.requested_role === 'evaluator' || savedRole === 'evaluator' ? 'evaluator' : 'operator';
  const initialCity = typeof metadata.city==='string' && metadata.city.trim() ? metadata.city.trim() : DEFAULT_CITY;
  const [requested,setRequested]=useState(initialRole);const [proof,setProof]=useState(typeof metadata.role_proof==='string'?metadata.role_proof:'');const [province,setProvince]=useState(typeof metadata.province==='string' && metadata.province.trim() ? metadata.province.trim() : provinceForCity(initialCity));const [city,setCity]=useState(citiesForProvince(province).includes(initialCity)?initialCity:DEFAULT_CITY);const [busy,setBusy]=useState(false);
  const provinces = enabledProvinces();
  const provinceCities = citiesForProvince(province);
  const locationLocked = isSinglePilotLocation();
  useEffect(() => {
    if (!session?.access_token) return;
    let active = true;
    fetchAdminBootstrap()
      .then((adm) => { if (active && adm?.is_active) setIsAdminAccount(true); })
      .catch(() => { /* ordinary pending user */ });
    return () => { active = false; };
  }, [session?.access_token]);
  function changeProvince(next:string){const list=citiesForProvince(next);setProvince(next);setCity(list.includes(city)?city:list[0]??DEFAULT_CITY);}
  async function save(e?:FormEvent){e?.preventDefault();setBusy(true);await actions.applyForRole(requested,proof,city);setBusy(false);}
  async function handleSignOut(){await actions.signOut('user');navigate('/login');}
  useEffect(()=>{if(workflowReady&&!latest&&!submitted.current&&!isAdminAccount&&proof&&city&&['operator','evaluator'].includes(metadata.requested_role)){submitted.current=true;void save();}},[workflowReady,latest?.id,isAdminAccount]);
  if (isAdminAccount) {
    return (
      <main className="grid min-h-dvh place-items-center bg-canvas p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
        <section className="w-full max-w-lg rounded-[28px] border border-line bg-white p-6 sm:p-8">
          <Logo />
          <ShieldCheck className="mt-6 h-10 w-10 text-emerald-700" />
          <h1 className="mt-4 font-display text-3xl font-semibold text-forest-900">Use the Admin Console</h1>
          <p className="mt-3 text-sm leading-relaxed text-stone-500">
            This email is registered as a SproutSync administrator. Administrator sign-in and two-factor verification live on the separate Admin Console.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <a href={adminUrl} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800">
              Open Admin Console<ArrowRight className="h-4 w-4" />
            </a>
            <Button variant="outline" onClick={handleSignOut}>Sign out</Button>
          </div>
        </section>
      </main>
    );
  }
  return <main className="grid min-h-dvh place-items-center bg-canvas p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6"><section className="w-full max-w-lg rounded-[28px] border border-line bg-white p-6 sm:p-8"><Logo/><ShieldCheck className="mt-6 h-10 w-10 text-emerald-700"/><h1 className="mt-4 font-display text-3xl font-semibold text-forest-900">{latest?.status==='pending'?'Your application is with the administrator':latest?.status==='rejected'?'Your application needs another look':'Apply for staff access'}</h1><p className="mt-3 text-sm leading-relaxed text-stone-500">Your verified account needs an approved role before you can open the protected workspace.</p>{latest&&<div className="mt-5"><Badge tone={latest.status==='rejected'?'red':'amber'}>{latest.status}</Badge>{latest.reason&&<p className="mt-3 text-sm text-stone-600">{latest.reason}</p>}</div>}{workflowError&&<Callout className="mt-4" tone="amber">{workflowError}</Callout>}{latest?.status!=='pending'&&<form onSubmit={save} className="mt-6 space-y-4"><Field htmlFor="application-role" label="Requested role"><Select id="application-role" value={requested} onChange={e=>setRequested(e.target.value)}><option value="operator">Grower · Operator</option><option value="evaluator">Quality checker · Evaluator</option></Select></Field><Field htmlFor="application-proof" label={requested==='operator'?'Controller serial':'Accreditation or faculty ID'}><Input id="application-proof" value={proof} minLength={4} maxLength={240} required onChange={e=>setProof(e.target.value)}/></Field><div className="grid gap-4 sm:grid-cols-2"><Field htmlFor="application-province" label="Province"><Select id="application-province" value={province} disabled={locationLocked} onChange={e=>changeProvince(e.target.value)}>{provinces.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field><Field htmlFor="application-city" label="City / Area"><Select id="application-city" value={city} disabled={locationLocked} onChange={e=>setCity(e.target.value)}>{provinceCities.map(c=><option key={c} value={c}>{c}</option>)}</Select></Field></div><Button type="submit" block loading={busy}>Submit application</Button></form>}<Button className="mt-5 mr-2" variant="outline" onClick={refresh}>Check application status</Button><Button className="mt-5" variant="outline" onClick={handleSignOut}>Sign out</Button></section></main>;
}

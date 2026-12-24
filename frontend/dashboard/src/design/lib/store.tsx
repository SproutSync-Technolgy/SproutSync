import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { apiFetch, supabase } from "../../supabase";
import { directoryRequest, useDirectory, type PublicStore, type StoreListing } from "../../data/directory";
import { emptyWorkspace, errorMessage, fetchAccounts, fetchAdminBootstrap, fetchAdminRoster, loadWorkspace, saveProfile, type AdminProfile, type Profile, type WorkspaceData } from "../../data/workspace";
import { useLiveTelemetry } from "../../data/liveTelemetry";
import type { DB, Listing, Role, User, Stage, Tray } from "./core";
import { useRoute } from "./hooks";
export * from "./selectors";

export type Result = { ok: true; message?: string; id?: string } | { ok: false; error: string };
type Actions = Record<string, (...args: any[]) => Promise<Result>>;
type BatchDetails = { batchId: string; tray?: Tray; chamberId?: string; seedLot?: string; seedKg?: number; profileId?: string; harvest?: DB["batches"][number]["harvest"]; sanitation?: DB["batches"][number]["sanitation"]; operatorNotes?: DB["batches"][number]["operatorNotes"]; readyAt?: string; stopped?: boolean; closedReason?: string };
type Workflows = Pick<DB, "evaluations" | "applications" | "nameRequests" | "tickets" | "reports" | "maintenance" | "profiles"> & { nextCursor?:string|null; notices?:DB["notices"]; readAlerts?:string[]; batchDetails: BatchDetails[]; people: Pick<User,"id"|"name"|"org"|"role"|"status">[];accountStates?:{userId:string;status:User["status"];statusNote:string}[];alertResponses?:({alertId:string}&Partial<DB["alerts"][number]>)[] };
const emptyWorkflows: Workflows = { evaluations: [], applications: [], nameRequests: [], tickets: [], reports: [], maintenance: [], profiles: [], batchDetails: [], people: [],accountStates:[] };
function alertResponses(alert:DB["alerts"][number],responses:Workflows["alertResponses"]):DB["alerts"][number]{
  const matching=responses?.filter(r=>r.alertId===alert.id)??[];const ack=matching.find(r=>r.ackAt);const fixed=matching.find(r=>r.resolvedAt);
  return {...alert,ackBy:ack?.ackBy,ackAt:ack?.ackAt,ackNote:ack?.ackNote,resolvedAt:fixed?.resolvedAt,resolution:fixed?.resolution};
}
export const notifyFailure = (error: string) => window.dispatchEvent(new CustomEvent("sproutsync:failure", { detail: error }));

export async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await apiFetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const value = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof value?.detail === "string" ? value.detail : "The service could not complete this request. Try again.");
  return value as T;
}

const roleOf = (role: string): Role => role === "superadmin" || role === "admin" ? "admin" : role === "evaluator" ? "evaluator" : "operator";
const userOf = (profile: Profile, providers?: string[], passwordSetFlag?: boolean): User => {
  const hasGoogle = providers ? providers.includes("google") : profile.registration_provider === "google";
  const hasPassword = Boolean(passwordSetFlag) || (providers ? providers.includes("email") : profile.registration_provider !== "google");
  return {
    id: String(profile.id), serialId: `SS-${profile.id}`, role: roleOf(profile.role), name: profile.display_name || `${profile.first_name} ${profile.last_name}`.trim(),
    email: profile.email, phone: profile.phone, org: profile.organization, organization: profile.organization, city: "", status: "active", passwordHash: "",
    joinedAt: "", emailVerified: Boolean(profile.onboarding_email_verified_at), phoneVerified: Boolean(profile.phone_verified_at), googleLinked: hasGoogle, hasPassword, prefs: { inApp: true, harvest: true, email: false },
  };
};
const listingOf = (s: PublicStore | StoreListing, owner: string): Listing => ({
  operatorId: owner, storeName: s.store_name, city: s.city, pickup: s.pickup, hours: s.hours, pricePerKg: s.price_per_kg, minOrderKg: s.min_order_kg,
  availability: s.availability, nextHarvest: s.next_harvest_at ?? "", phone: s.contact_phone, channel: "SMS / Call", email: s.contact_email,
  visible: "published" in s ? s.published : true, moderation: "moderation" in s && s.moderation === "hidden" ? "hidden" : s.under_review ? "warned" : "ok", photo: s.photo_key,
  description: s.description, updatedAt: s.updated_at, publicId: s.id, ratingAverage: "rating_average" in s ? s.rating_average : undefined, ratingCount: "rating_count" in s ? s.rating_count : undefined,
});
export function decodeSegment(value: string) { try { return decodeURIComponent(value); } catch { return value; } }

async function loadAdminStores(signal:AbortSignal) {
  const stores: StoreListing[] = [];
  for (;;) {
    const page = await directoryRequest<StoreListing[]>("admin_store_listings",
      {page_limit:100,page_offset:stores.length},AbortSignal.any([signal, AbortSignal.timeout(10000)]));
    stores.push(...page);
    if (page.length < 100) return stores;
  }
}

async function workflowSnapshot(signal: AbortSignal) {
  const fields = ["evaluations","applications","nameRequests","tickets","reports","maintenance","profiles","batchDetails","alertResponses","accountStates"] as const;
  let cursor: string | undefined;
  const cursors = new Set<string>();
  let result: Workflows | undefined;
  do {
    const url = "/api/v1/workflow/state" + (cursor ? "?before=" + encodeURIComponent(cursor) : "");
    const page: Workflows = await request<Workflows>(url);
    signal.throwIfAborted();
    if (!page || !Array.isArray(page.people) || fields.some(key =>
      !Array.isArray(page[key]) && key !== "alertResponses" && key !== "accountStates")) {
      throw new Error("The workflow service returned an invalid response.");
    }
    if (!result) result = page;
    else for (const key of fields) {
      const rows = result[key] as unknown[] | undefined;
      if (rows) rows.push(...(page[key] ?? []));
    }
    cursor = page.nextCursor ?? undefined;
    if (cursor && cursors.has(cursor)) throw new Error("Unable to load older records. Refresh to try again.");
    if (cursor) cursors.add(cursor);
  } while (cursor);
  return result;
}

function useStoreValue(adminMode = false) {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  // A new token must finish verification before any private request starts.
  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);
  const mfaChecking = Boolean(session && verifiedToken !== session.access_token);
  const [mfaRequired,setMfaRequired] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [adminBootstrap, setAdminBootstrap] = useState<AdminProfile | null>(null);
  const [adminDenied, setAdminDenied] = useState(false);
  const [adminRoster, setAdminRoster] = useState<AdminProfile[]>([]);
  const [raw, setRaw] = useState<WorkspaceData>(emptyWorkspace);
  const [accounts, setAccounts] = useState<User[]>([]);
  const [privateStores, setPrivateStores] = useState<StoreListing[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [accountsLoading,setAccountsLoading]=useState(false);
  const [privateLoading,setPrivateLoading]=useState(false);
  const sessionIdentity = useRef<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [prefs, setPrefs] = useState({ inApp: true, harvest: true, email: false });
  const [workflows,setWorkflows] = useState<Workflows>(emptyWorkflows);
  const [workflowError,setWorkflowError] = useState("");
  const [workflowReady,setWorkflowReady] = useState(false);
  const path = useRoute();
  const directId = path.startsWith("/products/") ? decodeSegment(path.split("/")[2] ?? "") : undefined;
  const directory = useDirectory(directId);
  const live = useLiveTelemetry(profile?.id ?? 0, setRaw);
  const current = useRef({ profile, raw, privateStores, workflows });
  current.current = { profile, raw, privateStores, workflows };
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error: failure }) => { if (active) { sessionIdentity.current=data.session?.user.id;setSession(data.session); setChecking(false); if (failure) setError(failure.message); } });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next); setChecking(false);
      if (!next || next.user.id !== sessionIdentity.current) { setProfile(null); setAdminBootstrap(null); setAdminDenied(false); setAdminRoster([]); setPrefs({inApp:true,harvest:true,email:false});setRaw(emptyWorkspace); setAccounts([]); setPrivateStores([]); setWorkflows(emptyWorkflows);setWorkflowReady(false);setVerifiedToken(null);setMfaRequired(false);setError(""); }
      sessionIdentity.current=next?.user.id;
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    const token = session?.access_token;
    if (!token) return;
    // Authenticator MFA applies exclusively to Administrators (adminMode).
    // Growers and Evaluators never use TOTP authenticator apps.
    if (!adminMode) {
      setMfaRequired(false);
      setVerifiedToken(token);
      return;
    }
    let active = true;
    async function checkAssurance(bearer: string) {
      try {
        const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(bearer);
        if (!active) return;
        if (error || !data) throw new Error();
        setMfaRequired(data.nextLevel === "aal2" && data.currentLevel !== "aal2");
      } catch {
        if (!active) return;
        setError("Cannot verify your sign-in. Try again.");
        setMfaRequired(true);
      } finally {
        if (active) setVerifiedToken(bearer);
      }
    }
    void checkAssurance(token);
    return () => { active = false; };
  }, [adminMode, session?.access_token]);
  useEffect(() => {
    if (!session || mfaChecking) return;
    if (!adminMode && mfaRequired) return;
    let active = true;
    setLoading(true); setError("");
    if (adminMode) {
      setAdminDenied(false);
      fetchAdminBootstrap()
        .then((adm) => {
          if (!active) return;
          setAdminBootstrap(adm);
          if (adm.mfa_enrolled && adm.aal === "aal2") {
            setProfile({
              id: adm.id,
              email: adm.email,
              role: adm.admin_level,
              display_name: adm.display_name || adm.email,
              first_name: adm.first_name,
              last_name: adm.last_name,
              organization: adm.organization,
              phone: adm.phone,
              profile_complete: true,
              avatar_url: adm.avatar_url,
              registration_provider: "email",
              onboarding_email_verified_at: adm.created_at,
            });
          } else {
            setProfile(null);
          }
          setLoading(false);
        })
        .catch((failure: Error & { status?: number }) => {
          if (!active) return;
          setAdminBootstrap(null);
          setProfile(null);
          if (failure.status === 403) setAdminDenied(true);
          else setError(failure.message);
          setLoading(false);
        });
      return () => { active = false; };
    }
    supabase.rpc("ensure_profile").then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) {setProfile(null);setError(failure.message);} else setProfile(data as Profile);
      setLoading(false);
    });
    return () => { active = false; };
  }, [adminMode, session?.access_token, attempt, mfaRequired, mfaChecking]);
  useEffect(() => {
    if (!profile || mfaRequired || mfaChecking) return;
    const controller = new AbortController();
    setLoading(true);
    setWorkflowError("");
    let running = false;
    const reload = async (initial: boolean) => {
      if (running || controller.signal.aborted || (!initial && document.hidden)) return;
      running = true;
      try {
        if (!initial && !adminMode) {
          const {data, error: failure} = await supabase.rpc("ensure_profile");
          if (controller.signal.aborted) return;
          if (failure || data?.is_active === false) {
            if (!failure || failure.message.includes("inactive")) {
              setProfile(null); setWorkflows(emptyWorkflows); setRaw(emptyWorkspace);
              setError("This account no longer has access."); return;
            }
            throw new Error("Cannot refresh access. Check your connection.");
          }
          if (data.role !== profile.role) {
            setRaw(emptyWorkspace); setWorkflows(emptyWorkflows); setAccounts([]); setPrivateStores([]);
            setWorkflowReady(false); setProfile(data); return;
          }
        }
        const [state, workspace] = await Promise.allSettled([
          workflowSnapshot(controller.signal), loadWorkspace(controller.signal)
        ]);
        if (controller.signal.aborted) return;
        if (state.status === "fulfilled") {
          setWorkflows(state.value); setWorkflowReady(true); setWorkflowError("");
        } else setWorkflowError(errorMessage(state.reason));
        if (workspace.status === "fulfilled") { setRaw(workspace.value); if(!initial)setError(""); }
        else setError(errorMessage(workspace.reason));
      } catch(e) {
        if (!controller.signal.aborted) setWorkflowError(errorMessage(e));
      } finally {
        running = false;
        if (initial && !controller.signal.aborted) setLoading(false);
      }
    };
    void reload(true);
    const sync = () => void reload(false);
    const poll = window.setInterval(sync, 30000);
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("online",sync);
    if (["admin", "superadmin"].includes(profile.role)) {
      setAccountsLoading(true);setPrivateLoading(true);
      fetchAccounts().then((rows) => { if (!controller.signal.aborted) setAccounts(rows.map((row) => ({ ...userOf({ ...row, profile_complete: true, registration_provider: "", onboarding_email_verified_at: row.email_verified ? "verified" : null, phone_verified_at: row.phone_verified ? "verified" : null }), status: row.role==='pending'?'pending':row.is_active&&['operator','evaluator','admin','superadmin'].includes(row.role)?'active':'deactivated', joinedAt: row.created_at ?? "" }))); }).catch((failure) => { if (!controller.signal.aborted) setError(errorMessage(failure)); }).finally(()=>{if(!controller.signal.aborted)setAccountsLoading(false);});
      fetchAdminRoster().then((rows) => { if (!controller.signal.aborted) setAdminRoster(rows); }).catch(() => {});
      loadAdminStores(controller.signal).then((rows) => { if (!controller.signal.aborted) setPrivateStores(rows); }).catch((failure) => { if (!controller.signal.aborted) setError(errorMessage(failure)); }).finally(()=>{if(!controller.signal.aborted)setPrivateLoading(false);});
    } else if (profile.role === "operator") {
      setPrivateLoading(true);setAccountsLoading(false);
      directoryRequest<StoreListing | null>("own_store_listing").then((row) => { if (!controller.signal.aborted) setPrivateStores(row ? [row] : []); }).catch((failure) => { if (!controller.signal.aborted) setError(errorMessage(failure)); }).finally(()=>{if(!controller.signal.aborted)setPrivateLoading(false);});
    } else {
      setAccountsLoading(false);setPrivateLoading(false);
    }
    if (adminMode) {
      try {
        const stored = localStorage.getItem(`sproutsync:admin-prefs:${profile.id}`);
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<typeof prefs>;
          setPrefs({ inApp: parsed.inApp ?? true, harvest: parsed.harvest ?? true, email: false });
        }
      } catch { /* ignore storage errors */ }
    } else {
      supabase.from("notification_preferences").select("alerts_enabled,harvest_enabled").eq("user_id", profile.id).maybeSingle().then(({ data }) => { if (data && !controller.signal.aborted) setPrefs({ inApp: data.alerts_enabled, harvest: data.harvest_enabled, email: false }); });
    }
    return () => {
      controller.abort(); window.clearInterval(poll);
      document.removeEventListener("visibilitychange",sync);
      window.removeEventListener("online",sync);
    };
  }, [profile?.id, profile?.role, attempt,mfaRequired,mfaChecking]);

  const refresh = useCallback(() => { setAttempt((x) => x + 1); directory.retry(); }, [directory.retry]);
  const updateDevice = useCallback((device: WorkspaceData["devices"][number]) => setRaw(current => ({...current, devices: [...current.devices.filter(d => d.id !== device.id), device]})), []);
  const db = useMemo<DB>(() => {
    const actual=Object.fromEntries(Object.entries(raw).map(([key,rows])=>[key,rows.filter(row=>!(row as {is_demo?:boolean}).is_demo)])) as WorkspaceData;
    const users = [...accounts];
    const authProviders = Array.isArray(session?.user?.app_metadata?.providers) ? (session.user.app_metadata.providers as string[]) : undefined;
    const passwordSetFlag = Boolean(session?.user?.user_metadata?.password_set);
    if (profile) { const index = users.findIndex((u) => u.id === String(profile.id)); const me = { ...userOf(profile, authProviders, passwordSetFlag), prefs }; if (index >= 0) users[index] = { ...users[index], ...me }; else users.push(me); }
    for(const account of users){const app=workflows.applications.find(a=>a.userId===account.id);if(account.status==='pending'&&app){account.role=app.role;if(app.status==='rejected')account.status='rejected';}const state=workflows.accountStates?.find(s=>s.userId===account.id);if(state&&account.status==='deactivated'&&['suspended','archived','deactivated'].includes(state.status)){account.status=state.status;account.statusNote=state.statusNote;}}
    // Public contacts remain separate from real staff accounts and the admin account list.
    const publicDirectory = directory.stores.map((store) => ({ ...listingOf(store, `store:${store.id}`), operator: { id: `store:${store.id}`, serialId: store.id, name: store.store_name, org: store.store_name, email: store.contact_email, phone: store.contact_phone, city: store.city, role: "operator" as const, status: "active" as const, passwordHash: "", emailVerified: false, joinedAt: "", prefs: { inApp: false, harvest: false, email: false } }, rating: { avg: store.rating_average, count: store.rating_count } }));
    for(const person of workflows.people) if(!users.some(u=>u.id===person.id))users.push({...person,serialId:`SS-${person.id}`,email:"",phone:"",city:"",passwordHash:"",emailVerified:false,joinedAt:"",prefs:{inApp:true,harvest:true,email:false}});
    for (const owner of new Set(actual.batches.map((b) => b.owner_id))) if (!users.some((u) => u.id === String(owner))) users.push({ id: String(owner), serialId: `SS-${owner}`, name: `Grower ${owner}`, org: `Grower ${owner}`, email: "", phone: "", city: "", role: "operator", status: "active", passwordHash: "", emailVerified: false, joinedAt: "", prefs: { inApp: true, harvest: true, email: false } });
    const primary = actual.devices[0];
    return {
      version: 1, seededAt: "", users, publicDirectory, applications: workflows.applications, reports: workflows.reports, notices: [...(workflows.notices??[]).filter(n => (n.kind==="evaluation" && profile?.role==="evaluator" || n.kind==="account" && ["admin","superadmin"].includes(profile?.role??"")) ? prefs.harvest : prefs.inApp), ...actual.alerts.filter(a=>a.category==="harvest"?prefs.harvest:prefs.inApp).map<DB["notices"][number]>(a=>({id:`alert:${a.id}`,to:profile&&['admin','superadmin'].includes(profile.role)?'role:admin':String(profile?.id??''),kind:'alert',title:a.title,body:a.message,at:a.created_at,readBy:workflows.readAlerts?.includes(`alert:${a.id}`)?[String(profile?.id)]:[],page:profile?.role==='evaluator'?'readings':'alerts'}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)), profiles: workflows.profiles, nameRequests: workflows.nameRequests, tickets: workflows.tickets, traffic: [],
      chambers: actual.devices.map((d) => ({ id: String(d.id), operatorId: String(d.owner_id), name: d.name, esp32Serial: d.serial_number, firmware: "Not reported", gateway: "Not reported", paired: true, lastSeenAt: d.last_seen_at ?? "", location: "" })),
      components: [],
      batches: actual.batches.map((b) => {const detail = workflows.batchDetails.find(d=>d.batchId === String(b.id));const tray=actual.trays.find(t=>t.id===b.tray_id);const quality=workflows.evaluations.find(e=>e.batchId===String(b.id));return { id: String(b.id), code: b.code, chamberId: detail?.chamberId ?? (tray ? String(tray.device_id):String(actual.devices.find((d) => d.owner_id === b.owner_id)?.id ?? "")), operatorId: String(b.owner_id), tray: (detail?.tray ?? tray?.position ?? 0) as Tray, seedLot: detail?.seedLot ?? "Not recorded", seedKg: b.seed_weight_grams != null ? b.seed_weight_grams/1000 : detail?.seedKg ?? null, profileId: detail?.profileId ?? "", stage: (detail?.stopped ? "cancelled" : b.status === "archived" ? "closed" : b.stage === "rinsing" ? "growing" : b.stage) as Stage, startAt: b.started_at, notes: b.notes ?? "", photo: b.stage === "harvested" ? "harvest" : b.stage === "soaking" ? "early" : "growing", harvest:detail?.harvest,sanitation:detail?.sanitation,operatorNotes:detail?.operatorNotes,readyAt:detail?.readyAt,closedReason:detail?.closedReason,evaluation:quality?.status === "pending" ? "requested" : quality?.status };}),
      alerts: actual.alerts.map((a) => alertResponses({ id: String(a.id), key: String(a.id), chamberId: String(a.device_id ?? actual.devices.find((d) => d.owner_id === a.owner_id)?.id ?? ""), severity: a.severity === "critical" ? "critical" : a.severity === "info" ? "info" : "warning", title: a.title, source: a.category, reading: a.message, threshold: "See recorded alert", recommendation: a.recommended_action, firstAt: a.created_at, lastAt: a.created_at, state: a.status === "resolved" ? "resolved" : a.status === "acknowledged" ? "acknowledged" : "active" },workflows.alertResponses)),
      evaluations: [...workflows.evaluations,...actual.evaluations.filter(e=>!workflows.evaluations.some(w=>w.batchId===String(e.batch_id)&&w.status==="completed"&&w.rating===e.rating)).map((e) => ({ id: String(e.id), batchId: String(e.batch_id), operatorId: String(actual.batches.find((b) => b.id === e.batch_id)?.owner_id ?? ""), requestedBy: "", requestedAt: e.created_at, notes: e.comments, status: "completed" as const, rating: e.rating, observations: e.comments, completedAt: e.created_at }))],
      listings: privateStores.length ? privateStores.map((s) => ({...listingOf(s, String(s.owner_id)), ...workflows.reports.some(r=>r.operatorId===String(s.owner_id)&&r.action==='Warning issued to operator'&&!r.reinstated) ? {moderation:'warned' as const}: {}})) : profile?.role === "operator" ? [{operatorId: String(profile.id),storeName: profile.organization || "",city:"Caloocan City North",pickup:"",hours:"",pricePerKg:0,minOrderKg:0.5,availability:"sold_out",nextHarvest:"",phone:profile.phone,channel:"Phone",email:"",visible:false,moderation:"ok",photo:"harvest",description:"",updatedAt:""}] : [],
      cycles: actual.watering.map((w) => ({ id: String(w.id), chamberId: String(w.device_id), at: w.occurred_at, source: "schedule", state: "completed", trays: [{ tray: 0 as Tray, batchId: w.batch_id ? String(w.batch_id) : undefined, deliveredL: w.volume_ml / 1000, durationS: w.duration_seconds, drainage: "skipped" }] })),
      maintenance: [...workflows.maintenance,...actual.maintenance.map((m) => ({ id: String(m.id), chamberId: String(m.device_id), componentId: "", kind: "record" as const, issue: m.notes, priority: "medium" as const, status: "closed" as const, by: "Recorded operator", at: m.performed_at }))],
      logs: actual.activity.map((a) => ({ id: String(a.id), at: a.created_at, kind: profile && ["admin", "superadmin"].includes(profile.role) ? "audit" : "operational", actor: users.find(u=>u.id===String(a.actor_id))?.name ?? "Recorded actor", role: users.find(u=>u.id===String(a.actor_id))?.role ?? "", action: a.action, target: a.resource, outcome: "info", chamberId: primary ? String(primary.id) : undefined })),
      settings: { sessionTimeoutMin: 30, timezone: "Asia/Manila" }, session: profile ? { userId: String(profile.id), role: roleOf(profile.role), startedAt: session?.user.last_sign_in_at??"", method: profile.registration_provider === "google" ? "google" : "password" } : null,
    };
  }, [profile, prefs, raw, accounts, directory.stores, privateStores,workflows,session?.user.last_sign_in_at,session?.user?.app_metadata,session?.user?.user_metadata]);

  const actions = useMemo(() => {
    const run = async (name: string, args: any[]): Promise<Result> => {
      const key = JSON.stringify([name, args]);
      if (inFlight.current.has(key)) return { ok: false, error: "This request is already being saved." };
      inFlight.current.add(key);
      try {
        const p = current.current.profile;
        
        switch (name) {
          case "signOut": {
            const globalSignOut = await supabase.auth.signOut();
            if (globalSignOut.error) {
              await supabase.auth.signOut({ scope: "local" }).catch(() => null);
            }
            sessionIdentity.current = undefined;
            setSession(null);
            setProfile(null);
            setAdminBootstrap(null);
            setAdminDenied(false);
            setAdminRoster([]);
            setRaw(emptyWorkspace);
            setAccounts([]);
            setPrivateStores([]);
            setWorkflows(emptyWorkflows);
            setWorkflowReady(false);
            setVerifiedToken(null);
            setMfaRequired(false);
            setError("");
            setWorkflowError("");
            return { ok: true };
          }
          case "markNotice": case "markAllNotices": {
            if (!p) throw new Error("Sign in first.");
            const {raw,workflows} = current.current;
            const ids = name === "markNotice" ? [String(args[0])] : [
              ...(workflows.notices ?? []).map(n => n.id),
              ...raw.alerts.map(a => "alert:"+a.id)
            ];
            for (let i=0; i<ids.length; i+=500) {
              await request<Result>("/api/v1/workflow/actions/markNotices","POST",{args:[ids.slice(i,i+500)]});
            }
            if(current.current.profile?.id === p.id) setWorkflows(w => ({...w,
              notices:w.notices?.map(n => ids.includes(n.id) ? {...n, readBy:[String(p.id)]} : n),
              readAlerts:[...new Set([...(w.readAlerts??[]),...ids.filter(id => id.startsWith("alert:"))])]
            }));
            return {ok:true};
          }
          case "updateMe": {
            if (!p) throw new Error("Sign in to save your profile.");
            const patch = args[0];
            if (patch.prefs) {
              if (patch.prefs.email) throw new Error("Email notifications are not configured. In-app alerts remain available.");
              if (adminMode) {
                try {
                  localStorage.setItem(`sproutsync:admin-prefs:${p.id}`, JSON.stringify(patch.prefs));
                } catch { /* ignore storage errors */ }
                setPrefs(patch.prefs);
              } else {
                const { error } = await supabase.from("notification_preferences").upsert({ user_id: p.id, alerts_enabled: patch.prefs.inApp, harvest_enabled: patch.prefs.harvest });
                if (error) throw error;
                setPrefs(patch.prefs);
              }
            } else {
              const saved = await saveProfile({ first_name: p.first_name, last_name: p.last_name, organization: patch.organization ?? p.organization, phone: patch.phone ?? p.phone });
              setProfile(saved);
            }
            break;
          }
          case "changeEmail": { const { error } = await supabase.auth.updateUser({ email: args[0] }, { emailRedirectTo: `${location.origin}${adminMode ? "/admin/profile" : "/workspace/profile"}` }); if (error) throw error; return { ok: true, message: "Check the confirmation link sent by Supabase. Your current email stays active until verification completes." }; }
          case "setPassword": {
            if (!p) throw new Error("Sign in first.");
            const { data: updated, error } = await supabase.auth.updateUser({ password: args[0], data: { password_set: true } });
            if (error) throw error;
            const refreshed = await supabase.auth.refreshSession().catch(() => null);
            if (refreshed?.data?.session) setSession(refreshed.data.session);
            else if (updated.user) setSession((prev) => (prev ? { ...prev, user: updated.user } : prev));
            return { ok: true, message: "Password set. You can now sign in with either email & password or Google." };
          }
          case "changePassword": {
            if (!p) throw new Error("Sign in first.");
            if (!adminMode) {
              const check = await supabase.auth.signInWithPassword({ email: p.email, password: args[0] });
              if (check.error) throw check.error;
            }
            const { error } = await supabase.auth.updateUser({ password: args[1], data: { password_set: true } });
            if (error) throw error;
            return { ok: true, message: "Password updated." };
          }
          case "updateListing": {
            const f = args[0];
            await directoryRequest("save_store_listing", { listing: { store_name: f.storeName, city: f.city, pickup: f.pickup, hours: f.hours, price_per_kg: f.pricePerKg, min_order_kg: f.minOrderKg, availability: f.availability, next_harvest_at: f.nextHarvest ? new Date(f.nextHarvest).toISOString() : null, contact_phone: f.phone, contact_email: f.email, description: f.description, photo_key: f.photo, published: f.visible } }); break;
          }
          case "submitReport": {const f=args[0];const report=await request<Result>("/api/v1/workflow/public-report","POST",{storeId:String(f.operatorId).replace(/^store:/,""),reason:f.reason,details:f.details,source:f.source});return report;}
          case "pairChamber": throw new Error("Open Machine & repairs to connect the real device by its serial number. A connected controller must report before readings appear.");
          default: {const result=await request<Result>(`/api/v1/workflow/actions/${name}`,"POST",{args}); if(!result.ok)throw new Error(result.error);setAttempt(n=>n+1);return result;}
        }
        setAttempt((n) => n + 1);
        return { ok: true, message: "Saved successfully." };
      } catch (failure) { const message = errorMessage(failure); notifyFailure(message); return { ok: false, error: message }; }
      finally { inFlight.current.delete(key); }
    };
    return new Proxy({} as Actions, { get: (_, name: string) => (...args: any[]) => run(name, args) });
  }, []);
  const me = profile ? db.users.find((u) => u.id === String(profile.id)) ?? null : null;
  return { db, me, role: me?.role, actions, session, profile, adminBootstrap, adminDenied, adminRoster, checking:checking||mfaChecking, mfaRequired,loading:loading||accountsLoading||privateLoading||(!workflowReady&&!workflowError&&Boolean(profile)), error, workflowError,workflowReady,refresh,updateDevice, raw, live, directory, setProfile };
}

const StoreCtx = createContext<ReturnType<typeof useStoreValue> | null>(null);
export function StoreProvider({ children, adminMode = false }: { children: ReactNode; adminMode?: boolean }) { const value = useStoreValue(adminMode); return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>; }
export function useStore() { const value = useContext(StoreCtx); if (!value) throw new Error("StoreProvider is required"); return value; }

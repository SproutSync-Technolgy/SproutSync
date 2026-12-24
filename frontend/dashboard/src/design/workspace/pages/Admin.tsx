import { Fragment, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Archive, ArrowRight, Ban, BadgeCheck, Bell, BookOpen, Check, CheckCircle2, ChevronRight, ClipboardCheck, Cloud, Cpu, Database, DatabaseBackup, Download, Droplets, EyeOff, Flag, HardDrive, KeyRound, LifeBuoy, Mail, MessageSquareReply, Microscope, Minus, MonitorSmartphone, Network, RefreshCw, RotateCcw, Server, ShieldCheck, SlidersHorizontal, Sprout, Store, Thermometer, Timer, UserPlus, Users, X, XCircle, type LucideIcon, } from "lucide-react";
import { NAV, PERMISSION_MATRIX, PLAIN, READING_KEYS, ROLE_INFO, ROLE_LABEL, ROLE_TONE, SENSOR_META, can, fmtDate, fmtDateTime, plainStatus, timeAgo, v, type AccountStatus, type Application, type BuyerReport, type Component, type DB, type Listing, type LogEvent, type OperatingProfile, type Role, type SensorKey, type StaffRole, } from "../../lib/core";
import { navigate, useNow, useSearchParam } from "../../lib/hooks";
import { approvedProfile, chamberFor, operatorRating, publicListings, useStore, userById } from "../../lib/store";
import { useTelemetry } from "../../lib/telemetry";
import { Avatar, Badge, Button, Callout, Card, CardHeader, Chips, Disclosure, Drawer, EmptyState, Field, InfoTip, Input, KV, ListRow, Metric, Modal, PHOTOS, PageHeader, Pipeline, Rows, SearchInput, SectionTitle, Select, SproutRating, StatusDot, Table, Tabs, Textarea, ToneIcon, cn, levelTone, toneDot, useConfirm, useToast, type Tone, } from "../../components/kit";
import { inviteAdministrator } from "../../../data/workspace";
import { Ecosystem } from "../../public/Ecosystem";
import { useWorkspace } from "../Workspace";
import { TICKET_STATE } from "../parts";
/* ---------------- Shared helpers ---------------- */
const STATUS_LABEL: Record<AccountStatus, string> = { active: "Active", pending: "Waiting approval", suspended: "Suspended", deactivated: "Deactivated", rejected: "Rejected", archived: "Archived" };
const statusTone = (s: AccountStatus): Tone => (s === "active" ? "green" : s === "pending" ? "amber" : s === "archived" ? "gray" : "red");
const ROLE_ICON: Record<Role, LucideIcon> = { admin: ShieldCheck, operator: Sprout, evaluator: ClipboardCheck };
const ROLE_PLURAL: Record<Role, string> = { operator: "Growers", evaluator: "Evaluators", admin: "Administrators" };
const AVAIL: Record<Listing["availability"], string> = { available: "In stock", limited: "Limited stock", sold_out: "Sold out" };
const MOD: Record<Listing["moderation"], string> = { ok: "No issues", warned: "Warned", hidden: "Hidden" };
const COMP_ICON: Record<Component["kind"], LucideIcon> = { controller: Cpu, gateway: Server, pump: Droplets, valve: SlidersHorizontal, sensor: Thermometer, storage: HardDrive };
const COMP_STATUS: Record<Component["status"], [
    string,
    Tone
]> = { ok: ["Working", "green"], fault: ["Fault", "red"], maintenance: ["Being serviced", "amber"], offline: ["Offline", "gray"] };
const OUTCOME_TONE: Record<LogEvent["outcome"], Tone> = { ok: "green", blocked: "amber", failed: "red", info: "gray" };
const firstName = (name: string) => name.replace(/^(Dr\.|Engr\.)\s+/i, "").split(" ")[0];
const fmtReading = (k: SensorKey, val: number | null | undefined) => (val === null || val === undefined || Number.isNaN(val) ? "—" : val.toFixed(SENSOR_META[k].decimals));
const connWord = (state: "live" | "stale" | "offline", paired: boolean) => (!paired ? "Not paired" : state === "live" ? "Sending readings" : state === "stale" ? "Readings delayed" : "Offline");
const connTone = (state: "live" | "stale" | "offline", paired: boolean): Tone => (!paired || state === "offline" ? "gray" : state === "live" ? "green" : "amber");
function Section({ title, info, action, children }: {
    title: string;
    info?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
}) {
    return (<section>
      <div className="mb-2 flex items-center justify-between gap-2"><p className="flex items-center gap-1.5 text-sm font-bold text-forest-900">{title}{info && <InfoTip>{info}</InfoTip>}</p>{action}</div>
      {children}
    </section>);
}
function Timeline({ items, empty = "Nothing recorded yet." }: {
    items: {
        id: string;
        at: string;
        text: string;
        tone?: Tone;
    }[];
    empty?: string;
}) {
    if (!items.length)
        return <p className="text-xs text-stone-500">{empty}</p>;
    return (<ol className="space-y-3 border-l-2 border-line pl-4">
      {items.map((h) => (<li key={h.id} className="relative">
          <span className={cn("absolute -left-[23px] top-1 h-3 w-3 rounded-full ring-4 ring-canvas", toneDot(h.tone ?? "green"))}/>
          <p className="text-[13px] leading-snug text-forest-900">{h.text}</p>
          <p className="text-[11px] text-stone-500">{fmtDateTime(h.at)}</p>
        </li>))}
    </ol>);
}
/* ================================================================== */
/* Approvals                                                            */
/* ================================================================== */
interface CheckItem {
    label: string;
    ok: boolean;
    detail: string;
    help: string;
}
function checksFor(db: DB, a: Application): CheckItem[] {
    const u = userById(db, a.userId);
    if (!u)
        return [];
    const op = a.role === "operator";
    const formatOk = op ? !v.esp32(a.proof) : !v.credential(a.proof);
    const unique = op ? db.users.filter((x) => x.esp32Serial?.toUpperCase() === a.proof.toUpperCase()).length <= 1 : true;
    const domain = u.email.split("@")[1] ?? "";
    const institutional = /\.(edu|gov)(\.ph)?$/i.test(domain);
    return [
        op
            ? { label: "Mobile verified (SMS)", ok: Boolean(u.phoneVerified), detail: u.phoneVerified ? "SMS OTP confirmed" : "Not yet", help: "Growers confirm their Philippine mobile number with a 6-digit TextBee SMS code." }
            : { label: "Email confirmed (OTP)", ok: u.emailVerified, detail: u.emailVerified ? "Code entered" : "Not yet", help: "Evaluators confirm their institutional email with a 6-digit email verification code." },
        { label: op ? "Serial looks right" : "ID looks right", ok: formatOk, detail: a.proof, help: op ? "Matches the pattern printed on the chamber's controller board." : "Matches the pattern used for accreditation and faculty IDs." },
        op
            ? { label: "Serial not taken", ok: unique, detail: unique ? "No duplicates" : "Already registered", help: "One chamber can belong to one grower only." }
            : { label: "School or agency email", ok: institutional, detail: institutional ? domain : "Personal email", help: "Evaluators usually apply with a .edu or .gov address. A personal address isn't a reason to reject — just check their ID more carefully." },
    ];
}
const APPROVAL_COPY: Record<StaffRole, {
    title: string;
    description: string;
    proof: string;
    proofHint: string;
    empty: string;
    other: {
        page: string;
        label: string;
        icon: LucideIcon;
    };
}> = {
    operator: {
        title: "Grower approvals", proof: "Serial checked", proofHint: "Right format, not taken", empty: "New grower sign-ups will appear here.",
        description: "New growers prove they own a SproutSync chamber with the serial printed on its controller. Approve to issue an OP- ID, a chamber record and a hidden store page — or reject with a reason they'll see.",
        other: { page: "accreditation", label: "Evaluator approvals", icon: Microscope },
    },
    evaluator: {
        title: "Evaluator approvals", proof: "Credential checked", proofHint: "ID format and email", empty: "New evaluator sign-ups will appear here.",
        description: "Quality evaluators prove their accreditation or faculty ID. Approve to issue an EV- ID and open the quality-check board for them — or reject with a reason they'll see.",
        other: { page: "verification", label: "Grower approvals", icon: Sprout },
    },
};
export const VerificationPage = () => <ApprovalsPage role="operator"/>;
export const AccreditationPage = () => <ApprovalsPage role="evaluator"/>;
/** Growers and evaluators are approved on separate pages: each has its own proof and its own next step. */
function ApprovalsPage({ role }: {
    role: StaffRole;
}) {
    const { guide, go } = useWorkspace();
    const { db, actions } = useStore();
    const toast = useToast();
    const confirm = useConfirm();
    const [tab, setTab] = useState<Application["status"]>("pending");
    const [openId, setOpenId] = useState<string | null>(null);
    const [reject, setReject] = useState<Application | null>(null);
    const copy = APPROVAL_COPY[role];
    const apps = db.applications.filter((a) => a.role === role);
    const count = (s: Application["status"]) => apps.filter((a) => a.status === s).length;
    const list = apps.filter((a) => a.status === tab).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    const openApp = apps.find((a) => a.id === openId) ?? null;
    const verified = apps.filter((a) => {
        const u = userById(db, a.userId);
        return role === "operator" ? Boolean(u?.phoneVerified) : Boolean(u?.emailVerified);
    }).length;
    const checked = apps.filter((a) => checksFor(db, a).every((c) => c.ok)).length;
    const approvedIds = apps.filter((a) => a.status === "approved").map((a) => a.userId);
    const last = role === "operator"
        ? { label: "Chamber paired", value: db.chambers.filter((c) => approvedIds.includes(c.operatorId) && c.paired).length, hint: "Readings arriving", icon: Cpu }
        : { label: "Taking requests", value: approvedIds.filter((id) => db.evaluations.some((e) => e.evaluatorId === id)).length, hint: "Has claimed a check", icon: ClipboardCheck };
    const otherPending = db.applications.filter((a) => a.role !== role && a.status === "pending").length;
    const approve = async (a: Application) => {
        const u = userById(db, a.userId);
        if (!u)
            return;
        const op = a.role === "operator";
        if (!(await confirm({ title: `Approve ${u.name}?`, description: op ? `${firstName(u.name)} gets a grower ID, controller ${a.proof} is linked to a new chamber record, and a hidden store page is created for them. The decision is recorded in their workspace.` : `${firstName(u.name)} gets an evaluator ID and can start taking quality-check requests. The decision is recorded in their workspace.`, confirmLabel: "Approve & issue ID", icon: BadgeCheck })))
            return;
        const r = await actions.reviewApplication(a.id, "approved");
        toast(r.ok ? { title: `${firstName(u.name)} is approved`, description: r.message } : { title: "Not approved", description: r.error, tone: "error" });
        if (r.ok)
            setOpenId(null);
    };
    const startReject = (a: Application) => { setOpenId(null); setReject(a); };
    return (<div className="space-y-6">
      <PageHeader guide={guide} title={copy.title} description={copy.description} actions={<Button variant="outline" icon={copy.other.icon} onClick={() => go(copy.other.page)}>{copy.other.label}{otherPending ? ` (${otherPending})` : ""}</Button>}/>
      <Pipeline steps={[
            { label: "Applied", value: apps.length, hint: "Sent the sign-up form", icon: UserPlus, tone: "gray" },
            { label: role === "operator" ? "SMS verified" : "Email confirmed", value: verified, hint: role === "operator" ? "Confirmed PH mobile" : "Typed the emailed code", icon: Mail, tone: "blue" },
            { label: copy.proof, value: checked, hint: copy.proofHint, icon: ShieldCheck, tone: "amber", onClick: () => setTab("pending") },
            { label: "Approved", value: count("approved"), hint: "ID issued · can sign in", icon: BadgeCheck, tone: "green", onClick: () => setTab("approved") },
            { label: last.label, value: last.value, hint: last.hint, icon: last.icon, tone: "violet" },
        ]}/>
      <Tabs value={tab} onChange={setTab} items={[{ id: "pending", label: "Waiting for you", count: count("pending") }, { id: "approved", label: "Approved", count: count("approved") }, { id: "rejected", label: "Rejected", count: count("rejected") }]}/>
      {list.length ? (<div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{list.map((a) => <ApplicationCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} onApprove={() => approve(a)} onReject={() => startReject(a)}/>)}</div>) : (<Card><EmptyState icon={BadgeCheck} title={tab === "pending" ? "You're all caught up" : `No ${tab} applications`} description={tab === "pending" ? copy.empty : "Applications you review stay here for the record."}/></Card>)}
      <ApplicationDrawer app={openApp} onClose={() => setOpenId(null)} onApprove={approve} onReject={startReject}/>
      <RejectModal app={reject} onClose={() => setReject(null)} onSubmit={async (reason) => {
            if (!reject)
                return;
            const r = await actions.reviewApplication(reject.id, "rejected", reason);
            toast(r.ok ? { title: "Application rejected", description: r.message, tone: "warning" } : { title: "Something went wrong", description: r.error, tone: "error" });
            setReject(null);
        }}/>
    </div>);
}
function ApplicationCard({ a, onOpen, onApprove, onReject }: {
    a: Application;
    onOpen: () => void;
    onApprove: () => void;
    onReject: () => void;
}) {
    const { db } = useStore();
    const u = userById(db, a.userId);
    if (!u)
        return null;
    const checks = checksFor(db, a);
    const passed = checks.filter((c) => c.ok).length;
    const allOk = passed === checks.length;
    const op = a.role === "operator";
    return (<Card onClick={onOpen} label={`Open application from ${u.name}`} className="flex flex-col">
      <div className="flex items-start gap-3">
        <Avatar name={u.name} size={44}/>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-forest-900">{u.name}</p>
          <p className="truncate text-xs text-stone-500">{a.org} · {a.city}</p>
          <p className="text-[11px] text-stone-500">Applied {timeAgo(a.submittedAt)}</p>
        </div>
        <Badge tone={ROLE_TONE[a.role]} icon={ROLE_ICON[a.role]}>{op ? "Grower" : "Evaluator"}</Badge>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-canvas px-3.5 py-3">
        <div className="min-w-0"><p className="text-[11px] font-medium text-stone-500">{op ? "Controller serial" : "Accreditation ID"}</p><p className="truncate font-mono text-sm font-bold text-forest-900">{a.proof}</p></div>
        <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", allOk ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>
          {allOk ? <CheckCircle2 className="h-3.5 w-3.5"/> : <AlertTriangle className="h-3.5 w-3.5"/>}{passed}/{checks.length} checks
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {checks.map((c) => <span key={c.label} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", c.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>{c.ok ? <Check className="h-3 w-3"/> : <AlertTriangle className="h-3 w-3"/>}{c.label}</span>)}
      </div>
      <div className="mt-auto pt-4">
        {a.status === "pending" ? (<div className="flex gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Button variant="outline" size="sm" icon={X} onClick={onReject} className="flex-1">Reject</Button>
            <Button size="sm" icon={Check} onClick={onApprove} className="flex-1">Approve</Button>
          </div>) : (<p className="flex items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-stone-500">
            <span className="truncate">{a.status === "approved" ? `Approved · ID ${u.serialId}` : `Rejected${a.reason ? ` · ${a.reason}` : ""}`}</span>
            <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-emerald-700">Details<ChevronRight className="h-3.5 w-3.5"/></span>
          </p>)}
      </div>
    </Card>);
}
function ApplicationDrawer({ app, onClose, onApprove, onReject }: {
    app: Application | null;
    onClose: () => void;
    onApprove: (a: Application) => void;
    onReject: (a: Application) => void;
}) {
    const { db } = useStore();
    const u = app ? userById(db, app.userId) : undefined;
    const op = app?.role === "operator";
    const checks = app ? checksFor(db, app) : [];
    const steps = !u || !app ? [] : op
        ? [`${firstName(u.name)} gets a grower ID and can sign in`, `Controller ${app.proof} is linked to a new chamber record`, "A store page is created — hidden until they publish it", "The decision is saved; welcome email delivery is not configured"]
        : [`${firstName(u.name)} gets an evaluator ID and can sign in`, "The quality-check board opens for them", "They can look up batches and conditions — view only", "The decision is saved; welcome email delivery is not configured"];
    return (<Drawer open={!!app && !!u} onClose={onClose} title={u?.name ?? ""} subtitle={app && `${op ? "Wants to join as a grower" : "Wants to join as an evaluator"} · applied ${timeAgo(app.submittedAt)}`} footer={app?.status === "pending" ? <><Button variant="outline" size="sm" icon={X} onClick={() => onReject(app)}>Reject</Button><Button size="sm" icon={Check} onClick={() => onApprove(app)}>Approve &amp; issue ID</Button></> : undefined}>
      {app && u && (<div className="space-y-6">
          <div className="flex items-center gap-4 rounded-3xl bg-white p-4 ring-1 ring-line">
            <Avatar name={u.name} size={56}/>
            <div className="min-w-0">
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={ROLE_TONE[app.role]} icon={ROLE_ICON[app.role]}>{op ? "Grower · operator" : "Evaluator"}</Badge>
                <Badge tone={app.status === "pending" ? "amber" : app.status === "approved" ? "green" : "red"} dot>{app.status === "pending" ? "Waiting for you" : app.status === "approved" ? "Approved" : "Rejected"}</Badge>
              </div>
              <p className="mt-1.5 truncate text-sm text-stone-600">{app.org} · {app.city}</p>
            </div>
          </div>
          <Section title="Checks" info="SproutSync runs these automatically. You still decide — a warning just means look a little closer.">
            <ul className="space-y-2">
              {checks.map((c) => (<li key={c.label} className="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-line">
                  <ToneIcon icon={c.ok ? CheckCircle2 : AlertTriangle} tone={c.ok ? "green" : "amber"} size="sm"/>
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-forest-900">{c.label}</p><p className="text-xs leading-relaxed text-stone-500">{c.help}</p></div>
                  <span className="max-w-[38%] truncate text-right text-xs font-semibold text-stone-600">{c.detail}</span>
                </li>))}
            </ul>
          </Section>
          <Section title="Contact">
            <Rows rows={[["Email", <span className="inline-flex items-center gap-1">{u.email}{u.emailVerified && <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" aria-label="Confirmed"/>}</span>], ["Phone", u.phone || "—"], ["Organization", app.org], ["City", app.city]]}/>
          </Section>
          {app.status === "pending" ? (<section className="rounded-3xl bg-forest-900 p-5 text-white ss-grain">
              <p className="text-xs font-semibold text-sprout-300">When you approve</p>
              <ol className="mt-3 space-y-2.5">{steps.map((t, i) => <li key={t} className="flex gap-3 text-sm text-forest-50"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/10 text-[10px] font-bold text-sprout-300">{i + 1}</span>{t}</li>)}</ol>
            </section>) : (<Callout tone={app.status === "approved" ? "green" : "red"} title={app.status === "approved" ? `Approved — ID ${u.serialId}` : "Rejected"}>
              Reviewed by {app.reviewedBy ?? "an administrator"}{app.reviewedAt ? ` on ${fmtDateTime(app.reviewedAt)}` : ""}.{app.reason ? ` Reason given: ${app.reason}` : ""}
            </Callout>)}
          <Disclosure title="Technical details">
            <KV items={[["Application", <span className="font-mono text-xs">{app.id}</span>], ["Account", <span className="font-mono text-xs">{u.id}</span>], ["Submitted", fmtDateTime(app.submittedAt)], ["Came from", app.invited ? "Admin invitation" : "Public sign-up"]]}/>
          </Disclosure>
        </div>)}
    </Drawer>);
}
const REJECT_REASONS = ["Serial doesn't match a delivered chamber", "ID couldn't be verified", "Duplicate or incomplete application", "Other"];
function RejectModal({ app, onClose, onSubmit }: {
    app: Application | null;
    onClose: () => void;
    onSubmit: (reason: string) => void;
}) {
    const [reason, setReason] = useState(REJECT_REASONS[0]);
    const [note, setNote] = useState("");
    useEffect(() => { setNote(""); setReason(app?.role === "evaluator" ? REJECT_REASONS[1] : REJECT_REASONS[0]); }, [app]);
    return (<Modal open={!!app} onClose={onClose} icon={XCircle} iconTone="red" title="Reject this application?" description="The applicant sees your reason in their application status and can apply again." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button variant="danger" size="sm" onClick={() => onSubmit(note.trim() ? `${reason} — ${note.trim()}` : reason)}>Reject application</Button></>}>
      <div className="space-y-4">
        <Field label="Main reason" htmlFor="rj-r" required><Select id="rj-r" value={reason} onChange={(e) => setReason(e.target.value)}>{REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="Message to the applicant" htmlFor="rj-n" optional hint="Tell them what to fix if they apply again."><Textarea id="rj-n" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)}/></Field>
      </div>
    </Modal>);
}
/* ================================================================== */
/* Accounts                                                             */
/* ================================================================== */
export function AccountsPage() {
    const { guide } = useWorkspace();
    const { db, me, actions, adminRoster, refresh } = useStore();
    const toast = useToast();
    const focus = useSearchParam("id");
    const [q, setQ] = useState("");
    const [role, setRole] = useState<"all" | Role>("all");
    const [status, setStatus] = useState<"all" | AccountStatus>("all");
    const [open, setOpen] = useState<string | null>(focus);
    const [inviteOpen, setInviteOpen] = useState(false);
    useEffect(() => {
        if (focus)
            setOpen(focus);
    }, [focus]);
    const list = db.users
        .filter((u) => u.role !== "admin")
        .filter((u) => role === "all" || u.role === role)
        .filter((u) => status === "all" || u.status === status)
        .filter((u) => `${u.name} ${u.email} ${u.serialId} ${u.org}`.toLowerCase().includes(q.toLowerCase()));
    const names = db.nameRequests.filter((n) => n.status === "pending");
    const ofRole = (r: Role) => r === "admin" ? [] : db.users.filter((u) => u.role === r);
    const activeAdmins = adminRoster.filter((a) => a.is_active).length;
    return (<div className="space-y-6">
      <PageHeader guide={guide} title="Accounts" description="Manage growers, quality evaluators, and invite-only administrators. Records are never deleted, only deactivated or archived." actions={<div className="flex flex-wrap gap-2"><Button size="sm" icon={ShieldCheck} onClick={() => setInviteOpen(true)}>Invite administrator</Button><Button size="sm" variant="outline" icon={UserPlus} onClick={async()=>{const base=(import.meta.env.VITE_PUBLIC_WEB_URL??"http://localhost:5173").replace(/\/$/,"");try{await navigator.clipboard.writeText(base+"/register");toast({title:"Registration link copied",description:"Applicants need administrator approval before they can access a workspace."});}catch{toast({title:"Could not copy link",description:base+"/register",tone:"error"});}}}>Copy staff sign-up link</Button></div>}/>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        {(["operator", "evaluator"] as Role[]).map((r) => {
            const all = ofRole(r);
            const active = all.filter((u) => u.status === "active").length;
            return <Metric key={r} label={ROLE_PLURAL[r]} value={active} hint={`active · ${all.length} total`} icon={ROLE_ICON[r]} tone={ROLE_TONE[r]} onClick={() => setRole(r)}/>;
        })}
        <Metric label="Administrators" value={activeAdmins} hint={`active · ${adminRoster.length} total`} icon={ShieldCheck} tone="amber"/>
        <Metric label="Name corrections" value={names.length} icon={KeyRound} tone="violet" hint={names.length ? "Waiting for your decision" : "Nothing waiting"}/>
      </div>
      {adminRoster.length > 0 && (<Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
            <div className="min-w-0"><p className="text-sm font-bold text-forest-900">Administrators</p><p className="text-xs text-stone-500">Invite-only accounts protected with two-factor authentication.</p></div>
            <Badge tone="amber" icon={ShieldCheck} className="shrink-0">{activeAdmins} active</Badge>
          </div>
          <ul className="divide-y divide-line md:hidden">
            {adminRoster.map((a) => (<li key={a.id} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={a.display_name || a.email} size={34}/>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-forest-900">{a.display_name || a.email}</p>
                    <p className="truncate text-[11px] text-stone-500">{a.email}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pl-[46px]">
                  <Badge tone="amber">{a.admin_level}</Badge>
                  <Badge tone={a.mfa_enrolled ? "green" : "amber"} dot>{a.mfa_enrolled ? "2FA enabled" : "Pending 2FA"}</Badge>
                  <Badge tone={a.is_active ? "green" : "red"} dot>{a.is_active ? "Active" : "Inactive"}</Badge>
                </div>
              </li>))}
          </ul>
          <div className="hidden md:block">
            <Table head={["Administrator", "Level", "2FA status", "Status"]} minWidth={640}>
              {adminRoster.map((a) => (<tr key={a.id}>
                  <td className="px-4 py-3"><span className="flex items-center gap-3"><Avatar name={a.display_name || a.email} size={32}/><span className="min-w-0"><span className="block text-[13px] font-semibold text-forest-900">{a.display_name || a.email}</span><span className="block text-[11px] text-stone-500">{a.email}</span></span></span></td>
                  <td className="px-4 py-3"><Badge tone="amber">{a.admin_level}</Badge></td>
                  <td className="px-4 py-3"><Badge tone={a.mfa_enrolled ? "green" : "amber"} dot>{a.mfa_enrolled ? "2FA enabled" : "Pending setup"}</Badge></td>
                  <td className="px-4 py-3"><Badge tone={a.is_active ? "green" : "red"} dot>{a.is_active ? "Active" : "Inactive"}</Badge></td>
                </tr>))}
            </Table>
          </div>
        </Card>)}
      {names.length > 0 && (<Card className="border-violet-200 bg-violet-50/40">
          <CardHeader icon={KeyRound} tone="violet" title="Name corrections waiting" description="Names are locked after sign-up so records stay trustworthy. Approve only when they've shown a matching ID or document."/>
          <ul className="space-y-2">
            {names.map((n) => (<li key={n.id} className="flex flex-col gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-line sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-forest-900"><span className="text-stone-500 line-through decoration-stone-300">{n.current}</span><ArrowRight className="h-3.5 w-3.5 text-violet-500"/><b className="font-semibold">{n.requested}</b></p>
                  <p className="mt-0.5 text-xs text-stone-500">{n.reason} · {timeAgo(n.at)}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="xs" variant="outline" onClick={async () => {
                    const r = await actions.reviewNameRequest(n.id, "rejected");
                    if (r.ok)
                        toast({ title: r.message ?? "Declined", tone: "warning" });
                }}>Decline</Button>
                  <Button size="xs" onClick={async () => {
                    const r = await actions.reviewNameRequest(n.id, "approved");
                    if (r.ok)
                        toast({ title: r.message ?? "Approved" });
                }}>Approve</Button>
                </div>
              </li>))}
          </ul>
        </Card>)}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-line p-4 xl:flex-row xl:items-center xl:justify-between">
          <Chips value={role} onChange={setRole} options={[{ id: "all", label: "Everyone", count: db.users.filter((u) => u.role !== "admin").length }, ...(["operator", "evaluator"] as Role[]).map((r) => ({ id: r, label: ROLE_PLURAL[r], count: ofRole(r).length }))]}/>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as AccountStatus | "all")} className="h-10 rounded-full text-xs sm:w-44">
              <option value="all">Any status</option>
              {(Object.keys(STATUS_LABEL) as AccountStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </Select>
            <SearchInput value={q} onChange={setQ} placeholder="Search name, email or ID" className="sm:w-64"/>
          </div>
        </div>
        {list.length ? (<Table head={["Person", "Role", "Organization", "Status", "Last active", ""]} minWidth={820}>
            {list.map((u) => (<tr key={u.id} onClick={() => setOpen(u.id)} className="cursor-pointer transition hover:bg-emerald-50/40">
                <td className="px-4 py-3">
                  <span className="flex items-center gap-3"><Avatar name={u.name} size={34}/>
                    <span className="min-w-0"><span className="block text-[13px] font-semibold text-forest-900">{u.name}{u.id === me?.id && <span className="ml-1.5 rounded-full bg-sprout-200 px-1.5 py-px text-[9px] font-bold text-forest-900">You</span>}</span><span className="block text-[11px] text-stone-500">{u.email}</span></span>
                  </span>
                </td>
                <td className="px-4 py-3"><Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge><span className="mt-1 block font-mono text-[10px] text-stone-500">{u.serialId}</span></td>
                <td className="px-4 py-3 text-forest-900">{u.org}<span className="block text-[11px] text-stone-500">{u.city}</span></td>
                <td className="px-4 py-3"><Badge tone={statusTone(u.status)} dot>{STATUS_LABEL[u.status]}</Badge></td>
                <td className="px-4 py-3">{u.lastActiveAt ? timeAgo(u.lastActiveAt) : "—"}</td>
                <td className="px-4 py-3 text-right">
                  <button type="button" aria-label={`View account for ${u.name}`} onClick={(event) => { event.stopPropagation(); setOpen(u.id); }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
                    View account <ChevronRight className="size-4" aria-hidden="true"/>
                  </button>
                </td>
              </tr>))}
          </Table>) : <EmptyState compact icon={Users} title="No accounts match" description="Try another role, status or search."/>}
      </Card>
      <AccountDrawer userId={open} onClose={() => setOpen(null)}/>
      <InviteAdminModal open={inviteOpen} onClose={() => setInviteOpen(false)} onInvited={() => { setInviteOpen(false); refresh(); }}/>
    </div>);
}
function InviteAdminModal({ open, onClose, onInvited }: { open: boolean; onClose: () => void; onInvited: () => void }) {
    const toast = useToast();
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [email, setEmail] = useState("");
    const [level, setLevel] = useState<"admin" | "superadmin">("admin");
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState("");
    useEffect(() => { if (open) { setFirstName(""); setLastName(""); setEmail(""); setLevel("admin"); setErr(""); } }, [open]);
    const submit = async () => {
        setErr("");
        if (v.minLen(firstName, 1, "First name")) return setErr("First name is required.");
        if (v.email(email)) return setErr(v.email(email));
        setBusy(true);
        try {
            const created = await inviteAdministrator({ email: email.trim(), first_name: firstName.trim(), last_name: lastName.trim(), admin_level: level });
            toast({ title: "Administrator invited", description: `Invite link sent to ${created.email}. They will set a password and link an authenticator app on first sign-in.` });
            onInvited();
        } catch (failure) {
            setErr(failure instanceof Error ? failure.message : "Could not send invite.");
        } finally {
            setBusy(false);
        }
    };
    return (<Modal open={open} onClose={onClose} icon={ShieldCheck} title="Invite a new administrator" description="Sends a single-use invite link to join the Admin Console. They'll set a password and link an authenticator app on first sign-in." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" loading={busy} onClick={submit}>Send invite</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="First name" htmlFor="inv-fn" required><Input id="inv-fn" value={firstName} onChange={(e) => setFirstName(e.target.value)}/></Field>
          <Field label="Last name" htmlFor="inv-ln"><Input id="inv-ln" value={lastName} onChange={(e) => setLastName(e.target.value)}/></Field>
        </div>
        <Field label="Email address" htmlFor="inv-em" required><Input id="inv-em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@sproutsync.ph"/></Field>
        <Field label="Admin level" htmlFor="inv-lv"><Select id="inv-lv" value={level} onChange={(e) => setLevel(e.target.value as "admin" | "superadmin")}><option value="admin">Administrator</option><option value="superadmin">Superadmin</option></Select></Field>
        {err && <Callout tone="red">{err}</Callout>}
      </div>
    </Modal>);
}
function AccountDrawer({ userId, onClose }: {
    userId: string | null;
    onClose: () => void;
}) {
    const { db, me, actions } = useStore();
    const toast = useToast();
    const confirm = useConfirm();
    const u = db.users.find((x) => x.id === userId);
    const [note, setNote] = useState("");
    useEffect(() => setNote(""), [userId]);
    const self = !!u && u.id === me?.id;
    const ch = u ? chamberFor(db, u.id) : undefined;
    const listing = u ? db.listings.find((l) => l.operatorId === u.id) : undefined;
    const rating = u ? operatorRating(db, u.id) : { avg: null, count: 0 };
    const history = u ? db.logs.filter((l) => l.target === u.id || l.target === u.serialId || l.actor === u.name).slice(0, 6) : [];
    const setAccess = async (s: AccountStatus, label: string, danger = false) => {
        if (!u)
            return;
        if (!(await confirm({ title: `${label} ${u.name}?`, description: s === "active" ? "They can sign in again straight away." : "They lose access immediately. Their records are kept — never deleted — and their store page is hidden from buyers.", confirmLabel: label, tone: danger ? "danger" : "primary" })))
            return;
        const r = await actions.setUserStatus(u.id, s, note);
        toast(r.ok ? { title: "Access updated", description: `${u.name} is now ${STATUS_LABEL[s].toLowerCase()}.` } : { title: "Not changed", description: r.error, tone: "error" });
    };
    const changeRole = async (r: Role) => {
        if (!u || r === u.role)
            return;
        if (!(await confirm({ title: `Make ${firstName(u.name)} ${r === "admin" ? "an" : "a"} ${ROLE_LABEL[r].toLowerCase()}?`, description: "They'll see the new role's pages the next time they sign in. The change is written to the audit trail.", confirmLabel: "Change role", tone: r === "admin" ? "danger" : "primary" })))
            return;
        const res = await actions.setUserRole(u.id, r);
        toast(res.ok ? { title: "Role changed", description: res.message } : { title: "Not changed", description: res.error, tone: "error" });
    };
    return (<Drawer open={!!u} onClose={onClose} title={u?.name ?? ""} subtitle={u && `${ROLE_LABEL[u.role]} · ${u.org}`}>
      {u && (<div className="space-y-6">
          <div className="flex items-center gap-4 rounded-3xl bg-white p-4 ring-1 ring-line">
            <Avatar name={u.name} size={56}/>
            <div className="min-w-0">
              <div className="flex flex-wrap gap-1.5"><Badge tone={ROLE_TONE[u.role]} icon={ROLE_ICON[u.role]}>{ROLE_LABEL[u.role]}</Badge><Badge tone={statusTone(u.status)} dot>{STATUS_LABEL[u.status]}</Badge></div>
              <p className="mt-1.5 text-xs text-stone-500">Joined {fmtDate(u.joinedAt)} · last active {u.lastActiveAt ? timeAgo(u.lastActiveAt) : "never"}</p>
              {u.statusNote && <p className="mt-1 text-xs text-stone-600">Note: {u.statusNote}</p>}
            </div>
          </div>
          <Section title="Contact">
            <Rows rows={[["Email", <span className="inline-flex items-center gap-1 break-all">{u.email}{u.emailVerified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Confirmed"/>}</span>], ["Phone", u.phone || "—"], ["Organization", u.org], ["City", u.city || "—"]]}/>
          </Section>
          {u.role === "operator" && (<Section title="Chamber & store">
              <Rows rows={[
                    ["Chamber", ch ? <span className="inline-flex items-center gap-1.5"><StatusDot tone={ch.paired ? "green" : "gray"}/>{ch.name}</span> : "—"],
                    ["Store page", listing ? `${listing.visible && listing.moderation !== "hidden" ? "Public" : "Hidden"}${listing.moderation === "warned" ? " · warned" : ""}` : "—"],
                    ["Quality rating", <SproutRating value={rating.avg} count={rating.count} size={12}/>],
                    ["Batches grown", db.batches.filter((b) => b.operatorId === u.id).length],
                ]}/>
            </Section>)}
          <section className="rounded-3xl bg-white p-4 ring-1 ring-line">
            <p className="flex items-center gap-1.5 text-sm font-bold text-forest-900">Role<InfoTip>Roles decide which pages someone sees. Only administrators change roles, and nobody can change their own.</InfoTip></p>
            <p className="mt-0.5 text-xs text-stone-500">{self ? "You can't change your own role." : "Takes effect the next time they sign in."}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(["operator", "evaluator"] as Role[]).map((r) => {
                const I = ROLE_ICON[r];
                const on = u.role === r;
                return (<button key={r} type="button" disabled={self} onClick={() => changeRole(r)} aria-pressed={on} className={cn("flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-xs font-semibold transition disabled:cursor-not-allowed", on ? "border-forest-900 bg-forest-900 text-white" : "border-line text-forest-800 hover:border-emerald-300 disabled:opacity-50")}>
                    <I className={cn("h-4 w-4", on && "text-sprout-300")}/>{ROLE_LABEL[r]}
                  </button>);
            })}
            </div>
          </section>
          {!self && (<section className="rounded-3xl bg-white p-4 ring-1 ring-line">
              <p className="text-sm font-bold text-forest-900">Access</p>
              <p className="mt-0.5 text-xs text-stone-500">Records are always kept. Their store page is hidden while they can't sign in.</p>
              <Field label="Reason" htmlFor="ac-note" optional className="mt-3"><Input id="ac-note" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Chamber sent back for repair"/></Field>
              <div className="mt-3 space-y-2">
                {u.status !== "active" && u.status !== "pending" && <ListRow icon={RotateCcw} tone="green" title="Give access back" sub="They can sign in again straight away." onClick={() => setAccess("active", "Reactivate")} chevron/>}
                {u.status === "active" && <ListRow icon={ShieldCheck} tone="amber" title="Suspend" sub="Temporary — e.g. while you look into a report." onClick={() => setAccess("suspended", "Suspend", true)} chevron/>}
                {u.status === "active" && <ListRow icon={Ban} tone="red" title="Deactivate" sub="They've left the program and shouldn't sign in." onClick={() => setAccess("deactivated", "Deactivate", true)} chevron/>}
                {u.status !== "archived" && <ListRow icon={Archive} tone="gray" title="Archive" sub="Keep their records, hide them from everyday lists." onClick={() => setAccess("archived", "Archive", true)} chevron/>}
              </div>
            </section>)}
          <Section title="Recent activity">
            <Timeline items={history.map((h) => ({ id: h.id, at: h.at, text: h.action, tone: OUTCOME_TONE[h.outcome] }))}/>
          </Section>
          <Disclosure title="Technical details">
            <KV items={[["Account", <span className="font-mono text-xs">{u.id}</span>], ["Staff ID", <span className="font-mono text-xs">{u.serialId}</span>], [u.role === "operator" ? "Controller serial" : "Credential", <span className="font-mono text-xs">{u.esp32Serial ?? u.credential ?? "—"}</span>], ["Google sign-in", u.googleLinked ? "Linked" : "Not linked"]]}/>
          </Disclosure>
        </div>)}
    </Drawer>);
}
export function RolesPage() {
    const { guide } = useWorkspace();
    const { db, adminRoster } = useStore();
    const roles: Role[] = ["operator", "evaluator", "admin"];
    const groups = Array.from(new Set(PERMISSION_MATRIX.map((p) => p.group)));
    return (<div className="space-y-6">
      <PageHeader guide={guide} title="Roles & access" description="Review grower and evaluator applications here. Buyers browse without an account. Only administrators can add another administrator."/>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {roles.map((r) => {
            const info = ROLE_INFO[r];
            const active = r === "admin"
                ? adminRoster.filter((a) => a.is_active).length
                : db.users.filter((u) => u.role === r && u.status === "active").length;
            return (<Card key={r} className="flex min-w-0 flex-col">
              <div className="flex items-center gap-3">
                <ToneIcon icon={ROLE_ICON[r]} tone={ROLE_TONE[r]} size="lg"/>
                <div className="min-w-0"><p className="text-base font-bold text-forest-900">{info.title}</p><p className="text-xs text-stone-500">{info.short} · {active} active</p></div>
              </div>
              <p className="mt-4 font-display text-[17px] leading-snug text-forest-800">“{info.tagline}”</p>
              <ul className="mt-3 space-y-1.5">{info.does.map((d) => <li key={d} className="flex gap-2 text-xs leading-relaxed text-stone-600"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"/>{d}</li>)}</ul>
              <p className="mt-4 text-[11px] font-semibold text-stone-500">Pages they see</p>
              <div className="mt-1.5 flex flex-wrap gap-1">{NAV[r].flatMap((g) => g.items).map((i) => <span key={i.key} className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-stone-600 ring-1 ring-line">{i.label}</span>)}</div>
              <p className="mt-auto border-t border-line pt-3 text-[11px] leading-relaxed text-stone-500">
                <b className="font-semibold text-forest-900">How they join: </b>
                {r === "admin" ? "A current administrator adds the account." : r === "operator" ? "Growers provide a controller serial, verify their phone by SMS and wait for approval." : "Evaluators provide an institutional ID, verify their email and wait for approval."}
              </p>
            </Card>);
        })}
      </div>
      <section>
        <SectionTitle title="How the roles connect" description="Tap a role to follow where its work goes."/>
        <Ecosystem you="admin" initial="admin" showCta={false} className="lg:grid-cols-1 2xl:grid-cols-[1.35fr_1fr]"/>
      </section>
      <Card className="overflow-hidden p-0">
        <div className="p-5 pb-4"><CardHeader className="mb-0" icon={KeyRound} title="Full permission list" description="One permission map controls the menus, the pages and every action button." info="If a role doesn't have a permission, the page is hidden from its menu and stays blocked even if someone types the web address."/></div>
        <Table head={["What they can do", ...roles.map((r) => ROLE_LABEL[r])]} minWidth={720}>
          {groups.map((g) => (<Fragment key={g}>
              <tr className="bg-canvas/60"><td colSpan={roles.length + 1} className="px-4 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-stone-500">{g}</td></tr>
              {PERMISSION_MATRIX.filter((p) => p.group === g).map((p) => (<tr key={p.perm}>
                  <td className="px-4 py-2.5"><span className="block text-[13px] font-medium text-forest-900">{p.label}</span>{p.note && <span className="block text-[11px] text-stone-500">{p.note}</span>}</td>
                  {roles.map((r) => (<td key={r} className="px-4 py-2.5">
                      {can(r, p.perm)
                        ? <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700" aria-label="Allowed"><Check className="h-3.5 w-3.5"/></span>
                        : <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-stone-100 text-stone-500" aria-label="Not allowed"><Minus className="h-3.5 w-3.5"/></span>}
                    </td>))}
                </tr>))}
            </Fragment>))}
        </Table>
      </Card>
    </div>);
}
/* ================================================================== */
/* Listings & reports                                                   */
/* ================================================================== */
type Outcome = "dismiss" | "warn" | "hide" | "suspend";
const OUTCOMES: {
    id: Outcome;
    label: string;
    text: string;
    icon: LucideIcon;
    tone: Tone;
}[] = [
    { id: "dismiss", label: "Dismiss", text: "Nothing wrong found. The store page stays as it is.", icon: CheckCircle2, tone: "gray" },
    { id: "warn", label: "Warn the grower", text: "Store stays public. The grower is asked to fix the problem.", icon: AlertTriangle, tone: "amber" },
    { id: "hide", label: "Hide listing", text: "Store leaves the directory and app until it's fixed or you reinstate it.", icon: EyeOff, tone: "red" },
    { id: "suspend", label: "Suspend the grower", text: "For serious cases. They can't sign in and their store is hidden.", icon: Ban, tone: "red" },
];
export function ModerationPage() {
    const { guide } = useWorkspace();
    const { db } = useStore();
    const [tab, setTab] = useState<"open" | "closed" | "listings">("open");
    const [openId, setOpenId] = useState<string | null>(null);
    const openCount = db.reports.filter((r) => r.status === "open").length;
    const reports = db.reports.filter((r) => (tab === "open" ? r.status === "open" : r.status !== "open")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const pub = publicListings(db);
    const warned = db.listings.filter((l) => l.moderation === "warned").length;
    const hidden = db.listings.filter((l) => l.moderation === "hidden").length;
    return (<div className="space-y-6">
      <PageHeader guide={guide} title="Listings & reports" description="Buyers can flag a store page that looks wrong. Read the report, then pick the lightest fix that solves it — every step can be undone."/>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <Metric label="Open reports" value={openCount} icon={Flag} tone={openCount ? "red" : "green"} hint={openCount ? "Waiting for a decision" : "Nothing to review"} onClick={() => setTab("open")}/>
        <Metric label="Public store pages" value={pub.length} icon={Store} hint={`of ${db.listings.length} stores`} onClick={() => setTab("listings")}/>
        <Metric label="Warned" value={warned} icon={AlertTriangle} tone="amber" hint="Still shown to buyers" onClick={() => setTab("listings")}/>
        <Metric label="Hidden" value={hidden} icon={EyeOff} tone="gray" hint="Not shown to buyers" onClick={() => setTab("listings")}/>
      </div>
      <Tabs value={tab} onChange={setTab} items={[{ id: "open", label: "Open reports", count: openCount }, { id: "closed", label: "Closed reports", count: db.reports.length - openCount }, { id: "listings", label: "All store pages", count: db.listings.length }]}/>
      {tab === "listings" ? <ListingsTable /> : reports.length ? (<div className="grid gap-4 lg:grid-cols-2">{reports.map((r) => <ReportCard key={r.id} r={r} onOpen={() => setOpenId(r.id)}/>)}</div>) : (<Card><EmptyState icon={Flag} title={tab === "open" ? "No open reports" : "No closed reports yet"} description="When a buyer flags a store page from the website or the app, it shows up here."/></Card>)}
      <ReportDrawer report={db.reports.find((r) => r.id === openId) ?? null} onClose={() => setOpenId(null)}/>
    </div>);
}
function ReportCard({ r, onOpen }: {
    r: BuyerReport;
    onOpen: () => void;
}) {
    const { db } = useStore();
    const l = db.listings.find((x) => x.operatorId === r.operatorId);
    const u = userById(db, r.operatorId);
    const open = r.status === "open";
    return (<Card onClick={onOpen} label={`Open report about ${l?.storeName ?? u?.org}`} className="flex flex-col">
      <div className="flex items-start gap-3">
        <ToneIcon icon={Flag} tone={open ? "red" : "gray"}/>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug text-forest-900">{r.reason}</p>
          <p className="truncate text-xs text-stone-500">About <b className="font-semibold text-forest-800">{l?.storeName ?? u?.org}</b> · from the {r.source === "mobile" ? "app" : "website"} · {timeAgo(r.createdAt)}</p>
        </div>
        <Badge tone={open ? "red" : r.status === "resolved" ? "green" : "gray"} dot>{open ? "Open" : r.status === "resolved" ? "Resolved" : "Dismissed"}</Badge>
      </div>
      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-stone-600">“{r.details}”</p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        {r.action ? <span className="truncate text-xs font-semibold text-emerald-700">Outcome: {r.action}</span> : <span className="text-xs text-stone-500">No decision yet</span>}
        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-emerald-700">{open ? "Decide" : "View"}<ChevronRight className="h-3.5 w-3.5"/></span>
      </div>
    </Card>);
}
function ReportDrawer({ report, onClose }: {
    report: BuyerReport | null;
    onClose: () => void;
}) {
    const { db, actions } = useStore();
    const toast = useToast();
    const confirm = useConfirm();
    const [pick, setPick] = useState<Outcome>("warn");
    useEffect(() => setPick("warn"), [report?.id]);
    const l = report ? db.listings.find((x) => x.operatorId === report.operatorId) : undefined;
    const u = report ? userById(db, report.operatorId) : undefined;
    const past = report ? db.reports.filter((x) => x.operatorId === report.operatorId && x.id !== report.id) : [];
    const appeals = report ? db.tickets.filter((t) => t.kind === "appeal" && t.reportId === report.id) : [];
    const rating = report ? operatorRating(db, report.operatorId) : { avg: null, count: 0 };
    const isPublic = !!report && publicListings(db).some((p) => p.operatorId === report.operatorId);
    const chosen = OUTCOMES.find((o) => o.id === pick)!;
    const strong = pick === "hide" || pick === "suspend";
    const decide = async () => {
        if (!report)
            return;
        if (!(await confirm({ title: `${chosen.label}?`, description: `${chosen.text} The decision is saved in the audit trail${pick !== "dismiss" ? " and the grower is told" : ""}.`, confirmLabel: chosen.label, tone: strong ? "danger" : "primary" })))
            return;
        const r = await actions.moderateReport(report.id, pick);
        toast(r.ok ? { title: "Decision saved", description: r.message } : { title: "Not saved", description: r.error, tone: "error" });
        if (r.ok)
            onClose();
    };
    return (<Drawer open={!!report} onClose={onClose} title={report?.reason ?? ""} subtitle={report && `Buyer report · ${fmtDateTime(report.createdAt)}`} footer={report?.status === "open" ? <><Button variant="outline" size="sm" onClick={onClose}>Decide later</Button><Button size="sm" variant={strong ? "danger" : "primary"} onClick={decide}>{chosen.label}</Button></> : undefined}>
      {report && (<div className="space-y-6">
          <section className="rounded-3xl bg-white p-4 ring-1 ring-line">
            <p className="text-[11px] font-semibold text-stone-500">What the buyer said · via the {report.source === "mobile" ? "mobile app" : "website"}</p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-forest-900">“{report.details}”</p>
          </section>
          {l && (<Section title="The store page">
              <div className="overflow-hidden rounded-3xl bg-white ring-1 ring-line">
                <div className="flex items-center gap-3 p-3">
                  <img src={PHOTOS[l.photo]} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover"/>
                  <div className="min-w-0"><p className="truncate font-bold text-forest-900">{l.storeName}</p><p className="truncate text-xs text-stone-500">{u?.name} · {l.city}</p><SproutRating value={rating.avg} count={rating.count} size={12}/></div>
                </div>
                <Rows className="rounded-none border-0 border-t" rows={[["Price", `₱${l.pricePerKg}/kg`], ["Stock", AVAIL[l.availability]], ["Shown to buyers", isPublic ? "Yes" : "No"], ["Moderation", MOD[l.moderation]], ["Last updated", timeAgo(l.updatedAt)]]}/>
              </div>
            </Section>)}
          <Section title="Earlier reports about this grower">
            {past.length ? (<ul className="space-y-2">{past.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-line"><span className="min-w-0 truncate text-forest-900">{p.reason}</span><span className="shrink-0 text-stone-500">{p.action ?? (p.status === "open" ? "Open" : p.status)} · {timeAgo(p.createdAt)}</span></li>)}</ul>) : <p className="text-xs text-stone-500">None. First-time issues usually only need a warning.</p>}
          </Section>
          {appeals.length > 0 && (<Section title="Grower's response" info="Growers can respond or appeal from their moderation notice. Decide appeals in the Support inbox.">
              <ul className="space-y-2">{appeals.map((t) => (<li key={t.id}>
                  <button onClick={() => navigate(`/admin/support?id=${t.id}`)} className="block w-full rounded-2xl bg-white p-3.5 text-left ring-1 ring-line transition hover:ring-emerald-200">
                    <span className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-xs font-semibold text-forest-900"><MessageSquareReply className="h-3.5 w-3.5 text-emerald-700"/>{t.id} · {t.appealType === "fixed" ? "Says it's fixed" : "Disagrees"}</span><Badge tone={t.status === "closed" ? (t.outcome === "reinstated" ? "green" : "gray") : TICKET_STATE[t.status].tone}>{t.status === "closed" ? (t.outcome === "reinstated" ? "Reinstated" : "Decision kept") : TICKET_STATE[t.status].admin}</Badge></span>
                    <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-stone-600">“{t.message}”</span>
                  </button>
                </li>))}</ul>
            </Section>)}
          {report.status === "open" ? (<Section title="Your decision" info="Options go from lightest to strongest. Hidden stores can be reinstated from the 'All store pages' tab; suspended growers from Accounts.">
              <div role="radiogroup" aria-label="Decision" className="space-y-2">
                {OUTCOMES.map((o, i) => {
                    const on = pick === o.id;
                    return (<button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => setPick(o.id)} className={cn("flex w-full items-start gap-3 rounded-2xl border bg-white p-3.5 text-left transition", on ? "border-forest-900 shadow-[0_12px_28px_-20px_rgba(8,27,20,0.7)]" : "border-line hover:border-emerald-200")}>
                      <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", on ? "border-forest-900" : "border-stone-300")}>{on && <span className="h-2.5 w-2.5 rounded-full bg-forest-900"/>}</span>
                      <span className="min-w-0 flex-1"><span className="flex items-center gap-2 text-sm font-semibold text-forest-900">{o.label}<span className="text-[10px] font-medium text-stone-500">Level {i + 1}</span></span><span className="block text-xs leading-relaxed text-stone-500">{o.text}</span></span>
                      <ToneIcon icon={o.icon} tone={o.tone} size="sm"/>
                    </button>);
                })}
              </div>
            </Section>) : (<Callout tone={report.status === "resolved" ? "green" : "gray"} title={report.status === "resolved" ? "Resolved" : "Dismissed"}>{report.action ?? "Closed without further action."}</Callout>)}
        </div>)}
    </Drawer>);
}
function ListingsTable() {
    const { db, actions } = useStore();
    const toast = useToast();
    const pub = publicListings(db);
    return (<Card className="overflow-hidden p-0">
      <Table head={["Store", "Grower", "Stock", "Price", "Quality", "Shown to buyers", "Moderation", ""]} minWidth={940}>
        {db.listings.map((l) => {
            const u = userById(db, l.operatorId);
            const isPublic = pub.some((p) => p.operatorId === l.operatorId);
            return (<tr key={l.operatorId}>
              <td className="px-4 py-3"><span className="flex items-center gap-3"><img src={PHOTOS[l.photo]} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover"/><span><span className="block text-[13px] font-semibold text-forest-900">{l.storeName}</span><span className="block text-[11px] text-stone-500">{l.city} · updated {timeAgo(l.updatedAt)}</span></span></span></td>
              <td className="px-4 py-3 text-forest-900">{u?.name}<span className="block font-mono text-[10px] text-stone-500">{u?.serialId}</span></td>
              <td className="px-4 py-3"><Badge tone={l.availability === "available" ? "green" : l.availability === "limited" ? "amber" : "gray"}>{AVAIL[l.availability]}</Badge></td>
              <td className="px-4 py-3 font-semibold text-forest-900">₱{l.pricePerKg}/kg</td>
              <td className="px-4 py-3"><SproutRating value={operatorRating(db, l.operatorId).avg} size={11}/></td>
              <td className="px-4 py-3"><Badge tone={isPublic ? "green" : "gray"} dot>{isPublic ? "Shown" : "Not shown"}</Badge></td>
              <td className="px-4 py-3"><Badge tone={l.moderation === "ok" ? "green" : l.moderation === "warned" ? "amber" : "red"}>{MOD[l.moderation]}</Badge></td>
              <td className="px-4 py-3 text-right">{l.moderation !== "ok" && <Button size="xs" variant="soft" icon={RotateCcw} onClick={async () => {
                        const r = await actions.reinstateListing(l.operatorId);
                        if (r.ok)
                            toast({ title: r.message ?? "Store reinstated" });
                    }}>Reinstate</Button>}</td>
            </tr>);
        })}
      </Table>
    </Card>);
}
/* ================================================================== */
/* Chambers & devices                                                   */
/* ================================================================== */
export function ChambersPage() {
    const { guide } = useWorkspace();
    const { db } = useStore();
    const tel = useTelemetry();
    useNow(5000);
    const [open, setOpen] = useState<string | null>(null);
    const [q, setQ] = useState("");
    const rows = db.chambers
        .map((c) => ({ c, snap: tel.snapshotFor(c.id), op: userById(db, c.operatorId), alerts: db.alerts.filter((a) => a.chamberId === c.id && a.state !== "resolved").length }))
        .filter(({ c, op }) => `${c.name} ${c.id} ${op?.name ?? ""} ${op?.org ?? ""} ${c.location}`.toLowerCase().includes(q.toLowerCase()));
    const live = db.chambers.filter((c) => tel.snapshotFor(c.id).state === "live").length;
    return (<div className="space-y-6">
      <PageHeader guide={guide} title="Chambers & devices" description="Every registered chamber, who runs it and whether its readings are arriving. A chamber is added automatically when you approve a grower." actions={<SearchInput value={q} onChange={setQ} placeholder="Search chamber or grower" className="w-full sm:w-64"/>}/>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <Metric label="Registered chambers" value={db.chambers.length} icon={Cpu}/>
        <Metric label="Paired" value={db.chambers.filter((c) => c.paired).length} icon={Network} tone="green" hint="Controller linked to its gateway" info="A paired chamber's controller (ESP32) is linked to its local gateway (Raspberry Pi), so readings can reach SproutSync."/>
        <Metric label="Sending readings now" value={live} icon={RefreshCw} tone="cyan" hint="In the last 15 minutes"/>
        <Metric label="Parts on record" value={db.components.length} icon={HardDrive} tone="gray" hint="Parts reported for the permitted chambers"/>
      </div>
      {rows.length ? (<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ c, snap, op, alerts }) => (<Card key={c.id} onClick={() => setOpen(c.id)} label={`Open ${c.name}`} className="overflow-hidden p-0">
              <div className="flex items-center justify-between gap-2 border-b border-line bg-canvas/60 px-4 py-2.5">
                <span className="flex items-center gap-2 text-xs font-semibold text-forest-900"><StatusDot tone={connTone(snap.state, c.paired)} pulse={c.paired && snap.state === "live"}/>{connWord(snap.state, c.paired)}</span>
                {alerts > 0 ? <Badge tone="red" icon={Bell}>{alerts} alert{alerts === 1 ? "" : "s"}</Badge> : <Badge tone="green">No alerts</Badge>}
              </div>
              <div className="p-4">
                <p className="text-[15px] font-bold text-forest-900">{c.name}</p>
                <p className="truncate text-xs text-stone-500">{[op?.org || op?.name, c.location].filter(Boolean).join(" · ") || "Unassigned"}</p>
                <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                  {(["airTemp", "humidity", "freshTank"] as SensorKey[]).map((k) => (<div key={k} className="rounded-xl bg-canvas py-2"><p className="tabular text-sm font-bold text-forest-900">{fmtReading(k, snap.reading[k])}<span className="text-[10px] font-medium text-stone-500">{snap.reading[k] === null ? "" : SENSOR_META[k].unit}</span></p><p className="text-[10px] text-stone-500">{PLAIN[k].name}</p></div>))}
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-stone-500"><span>Last reading {snap.lastAt ? timeAgo(new Date(snap.lastAt).toISOString()) : "—"}</span><span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">Details<ChevronRight className="h-3.5 w-3.5"/></span></div>
              </div>
            </Card>))}
        </div>) : <Card><EmptyState icon={Cpu} title="No chambers match" description="Try another name or place."/></Card>}
      <ChamberDrawer id={open} onClose={() => setOpen(null)}/>
    </div>);
}
function ChamberDrawer({ id, onClose }: {
    id: string | null;
    onClose: () => void;
}) {
    const { db } = useStore();
    const tel = useTelemetry();
    const ch = db.chambers.find((c) => c.id === id);
    const snap = ch ? tel.snapshotFor(ch.id) : null;
    const op = ch ? userById(db, ch.operatorId) : undefined;
    const comps = db.components.filter((c) => c.chamberId === id);
    const alerts = ch ? db.alerts.filter((a) => a.chamberId === ch.id && a.state !== "resolved") : [];
    const events = ch ? db.logs.filter((l) => l.chamberId === ch.id).slice(0, 6) : [];
    const profile = approvedProfile(db);
    return (<Drawer open={!!ch} onClose={onClose} title={ch?.name ?? ""} subtitle={ch && ([op?.org || op?.name, ch.location].filter(Boolean).join(" · ") || "Unassigned")}>
      {ch && snap && (<div className="space-y-6">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white p-3 ring-1 ring-line"><p className="text-[11px] text-stone-500">Connection</p><p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-forest-900"><StatusDot tone={connTone(snap.state, ch.paired)} pulse={ch.paired && snap.state === "live"}/>{!ch.paired ? "Not paired" : snap.state === "live" ? "Live" : snap.state === "stale" ? "Delayed" : "Offline"}</p></div>
            <div className="rounded-2xl bg-white p-3 ring-1 ring-line"><p className="text-[11px] text-stone-500">Open alerts</p><p className={cn("mt-1 text-sm font-bold", alerts.length ? "text-red-600" : "text-forest-900")}>{alerts.length}</p></div>
            <div className="rounded-2xl bg-white p-3 ring-1 ring-line"><p className="text-[11px] text-stone-500">Last reading</p><p className="mt-1 text-sm font-bold text-forest-900">{snap.lastAt ? timeAgo(new Date(snap.lastAt).toISOString()) : "—"}</p></div>
          </div>
          <Section title="Conditions right now" info="Compared with the approved growing recipe. A dash means no reading arrived — it's never shown as zero.">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {READING_KEYS.map((k) => {
                const val = snap.reading[k];
                const st = plainStatus(profile, k, val);
                return (<div key={k} className="rounded-2xl bg-white p-3 ring-1 ring-line">
                    <p className="text-[11px] text-stone-500">{PLAIN[k].name}</p>
                    <p className="tabular mt-0.5 text-lg font-bold text-forest-900">{fmtReading(k, val)}<span className="ml-0.5 text-[11px] font-medium text-stone-500">{val === null ? "" : SENSOR_META[k].unit}</span></p>
                    <Badge tone={levelTone(st.level)} dot>{st.word}</Badge>
                  </div>);
            })}
            </div>
          </Section>
          {alerts.length > 0 && (<Section title="Open alerts">
              <ul className="space-y-2">{alerts.map((a) => <ListRow key={a.id} icon={Bell} tone={a.severity === "critical" ? "red" : "amber"} title={a.title} sub={`${a.state === "acknowledged" ? "Being handled" : "Waiting"} · ${timeAgo(a.lastAt)}`}/>)}</ul>
            </Section>)}
          <Section title="Parts">
            {comps.length ? (<ul className="space-y-2">{comps.map((c) => { const [word, tone] = COMP_STATUS[c.status]; return <ListRow key={c.id} icon={COMP_ICON[c.kind]} tone={tone} title={c.name} sub={c.detail} right={<Badge tone={tone} dot>{word}</Badge>}/>; })}</ul>) : <Callout tone="gray">This chamber's parts list hasn't been recorded yet.</Callout>}
          </Section>
          <Section title="Recent events">
            <Timeline items={events.map((l) => ({ id: l.id, at: l.at, text: l.action, tone: OUTCOME_TONE[l.outcome] }))} empty="No events recorded for this chamber yet."/>
          </Section>
          <Disclosure title="Technical details">
            <KV items={[["Chamber", <span className="font-mono text-xs">{ch.id}</span>], ["Controller (ESP32)", <span className="font-mono text-xs">{ch.esp32Serial}</span>], ["Firmware", ch.firmware], ["Gateway (Raspberry Pi)", <span className="font-mono text-xs">{ch.gateway}</span>], ["Paired", ch.paired ? "Yes" : "No"], ["Last seen", fmtDateTime(ch.lastSeenAt)]]}/>
          </Disclosure>
        </div>)}
    </Drawer>);
}
/* ================================================================== */
/* Configuration                                                        */
/* ================================================================== */
const LIMITS = { airTemp: [15, 35], humidity: [60, 99], waterTemp: [10, 30], light: [0, 200] } as const;
const RANGE_LABEL = { airTemp: ["Air warmth", "°C"], humidity: ["Air moisture", "%RH"], waterTemp: ["Water coolness", "°C"] } as const;
const num = (val: string) => (val === "" ? NaN : Number(val));
const show = (n: number) => (Number.isFinite(n) ? n : "");
function Group({ title, icon, description, children }: {
    title: string;
    icon: LucideIcon;
    description?: string;
    children: ReactNode;
}) {
    return (<section className="rounded-3xl border border-line bg-canvas/40 p-4">
      <div className="mb-4 flex items-start gap-3"><ToneIcon icon={icon} size="sm"/><div className="min-w-0"><p className="text-sm font-bold text-forest-900">{title}</p>{description && <p className="text-xs leading-relaxed text-stone-500">{description}</p>}</div></div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>);
}
function NumField({ id, label, value, was, unit, error, hint, info, onChange }: {
    id: string;
    label: string;
    value: number;
    was: number;
    unit: string;
    error?: string;
    hint: string;
    info?: string;
    onChange: (n: number) => void;
}) {
    const changed = Number.isFinite(value) && value !== was;
    return (<Field label={label} htmlFor={id} error={error} info={info} hint={changed ? <span className="font-medium text-amber-700">Changed · in use now: {was} {unit}</span> : hint}>
      <div className="relative">
        <Input id={id} type="number" value={show(value)} onChange={(x) => onChange(num(x.target.value))} error={error} className={cn("pr-14", changed && !error && "border-amber-300 bg-amber-50/50")}/>
        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-stone-500">{unit}</span>
      </div>
    </Field>);
}

/* ================================================================== */
/* Backups & services                                                   */
/* ================================================================== */



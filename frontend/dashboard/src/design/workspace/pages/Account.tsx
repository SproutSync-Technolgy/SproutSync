import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, BadgeCheck, Bell, BookOpen, Check, ChevronDown, ClipboardCheck, Command, Droplets, Flag, Hand, House, KeyRound, Layers, LifeBuoy, ListChecks, Lock, LogOut, Mail, Network, ScrollText, Settings, ShieldCheck, Sprout, Store, Timer, UserRound, Users, type LucideIcon, } from "lucide-react";
import { FAQ, GLOSSARY, PAGE_GUIDES, PERMISSION_MATRIX, ROLE_INFO, ROLE_TONE, can, fmtDate, fmtDateTime, maskEmail, navItems, passwordStrength, timeAgo, v, type Role } from "../../lib/core";
import { navigate, useCountdown } from "../../lib/hooks";
import { ticketActivity, useStore } from "../../lib/store";
import { Avatar, Badge, Button, Callout, Card, CardHeader, Disclosure, EmptyState, Field, InfoTip, Input, Kbd, Modal, OtpInput, PageHeader, PasswordInput, Progress, Rows, SearchInput, SectionTitle, Select, Switch, Textarea, ToneIcon, cn, useConfirm, useToast, } from "../../components/kit";
import { Ecosystem } from "../../public/Ecosystem";
import { AuthenticatorSetup } from "../AuthenticatorSetup";
import { useWorkspace } from "../Workspace";
import { ReplyBox, TICKET_STATE, TicketThread } from "../parts";
const ROLE_ICON: Record<Role, LucideIcon> = { admin: ShieldCheck, operator: Sprout, evaluator: ClipboardCheck };
/* ================================================================== */
/* Profile & settings                                                   */
/* ================================================================== */
function DetailRow({ label, value, action, info, locked }: {
    label: string;
    value: ReactNode;
    action?: ReactNode;
    info?: ReactNode;
    locked?: boolean;
}) {
    return (<div className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">{locked && <Lock className="h-3 w-3"/>}{label}{info && <InfoTip>{info}</InfoTip>}</p>
        <div className="mt-0.5 break-all text-sm font-semibold text-forest-900">{value}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>);
}
export function ProfilePage() {
    const { role, go } = useWorkspace();
    const { db, me, actions } = useStore();
    const toast = useToast();
    const confirm = useConfirm();
    const [org, setOrg] = useState(me?.organization ?? "");
    const [phone, setPhone] = useState(me?.phone ?? "");
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [modal, setModal] = useState<null | "name" | "email" | "password" | "support">(null);
    useEffect(() => { setOrg(me?.organization ?? ""); setPhone(me?.phone ?? ""); }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!me)
        return null;
    const phoneErr = v.phone(phone, true);
    const orgErr = org.length > 80 ? "Keep this under 80 characters." : "";
    const dirty = org !== (me.organization ?? "") || phone !== me.phone;
    const pendingName = db.nameRequests.find((n) => n.userId === me.id && n.status === "pending");
    const session = db.session;
    const info = ROLE_INFO[role];
    const save = async () => {
        setTouched(true);
        if (phoneErr || orgErr)
            return;
        setBusy(true);
        const saved = await actions.updateMe({ organization: org.trim(), phone: phone.trim() });
        setBusy(false); if (!saved.ok) return;
        toast({ title: "Details saved", description: "Your profile now shows the new details." });
        setTouched(false);
    };
    const reset = () => { setOrg(me.organization ?? ""); setPhone(me.phone); setTouched(false); };
    const pref = async (k: "inApp" | "harvest" | "email", val: boolean) => { const saved = await actions.updateMe({ prefs: { ...me.prefs, [k]: val } }); if (!saved.ok) return; toast({ title: "Preference saved", tone: "info" }); };
    const signOut = async () => { if (await confirm({ title: "Sign out of SproutSync?", description: "You'll need to sign in again to get back to your workspace.", confirmLabel: "Sign out", tone: "danger", icon: LogOut })) {
        await actions.signOut("user");
        navigate(role === "admin" ? "/admin" : "/");
    } };
    const method = session?.method === "google" ? "Google" : session?.method === "admin-2fa" ? "Password + 6-digit code" : "Email & password";
    return (<div className="mx-auto w-full max-w-[1200px] space-y-6">
      <section className="relative overflow-hidden rounded-[28px] bg-forest-900 p-6 text-white ss-grain sm:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl"/>
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar name={me.name} size={72} className="ring-4 ring-white/10"/>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[26px] font-semibold leading-tight sm:text-[30px]">{me.name}</h1>
            <p className="mt-1 text-sm text-forest-100">{[info.title, me.organization || me.org, me.city].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-wrap gap-2 sm:flex-col sm:items-end">
            {me.emailVerified && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-forest-50 ring-1 ring-white/10"><BadgeCheck className="h-3.5 w-3.5 text-sprout-300"/>Email confirmed</span>}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-forest-50 ring-1 ring-white/10">Account {me.serialId}</span>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader icon={UserRound} title="Your details" description="Your name and email are protected — changing them needs a quick check."/>
            <div className="divide-y divide-line rounded-2xl border border-line">
              <DetailRow label="Full name" locked value={me.name} info={role === "admin" ? "Superadmins can update administrator names from Accounts." : "Names are locked after sign-up so records stay trustworthy. An administrator reviews corrections."} action={role === "admin" ? undefined : pendingName ? <Badge tone="amber">Correction pending: {pendingName.requested}</Badge> : <Button size="xs" variant="outline" onClick={() => setModal("name")}>Request a correction</Button>}/>
              <DetailRow label="Email" locked value={<span className="inline-flex items-center gap-1">{me.email}{me.emailVerified && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Confirmed"/>}</span>} info="Your authentication provider confirms the address before switching." action={<Button size="xs" variant="outline" icon={Mail} onClick={() => setModal("email")}>Change email</Button>}/>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Organization or farm" optional htmlFor="pr-org" error={touched ? orgErr : ""}><Input id="pr-org" value={org} onChange={(e) => setOrg(e.target.value)} placeholder={me.org} error={touched ? orgErr : ""}/></Field>
              <Field label="Mobile number" optional htmlFor="pr-phone" error={touched ? phoneErr : ""} hint="For example 0917 123 4567"><Input id="pr-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={touched ? phoneErr : ""}/></Field>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {dirty && <span className="mr-auto text-xs font-medium text-amber-700">You have unsaved changes</span>}
              {dirty && <Button variant="outline" size="sm" onClick={reset}>Cancel</Button>}
              <Button size="sm" loading={busy} disabled={!dirty} onClick={save}>Save details</Button>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Bell} title="Notifications" description="Choose what SproutSync tells you about. Your alert history is always kept."/>
            <div className="space-y-5">
              <Switch checked={me.prefs.inApp} onChange={(val) => pref("inApp", val)} label="Alerts in the app" description={role === "operator" ? "Low water, a warm chamber or a watering problem." : role === "evaluator" ? "Changes to requests you've taken." : "Network alerts and new buyer reports."}/>
              <Switch checked={me.prefs.harvest} onChange={(val) => pref("harvest", val)} label={role === "evaluator" ? "New quality-check requests" : role === "admin" ? "New applications" : "Harvest reminders"} description={role === "evaluator" ? "When a grower asks for a rating." : role === "admin" ? "When someone applies to join." : "When a tray is ready to harvest."}/>
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader icon={ShieldCheck} title="Sign-in & security"/>
            {role === "admin" && <AuthenticatorSetup/>}
            <Rows rows={[["Signed in with", method], ["Since", session ? fmtDateTime(session.startedAt) : "—"], ["Auto sign-out", `After ${db.settings.sessionTimeoutMin} min of no activity`], ["Google sign-in", me.googleLinked ? "Linked" : "Not linked"], ["Email & password", me.hasPassword ? "Enabled" : "Not set yet"]]}/>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" icon={KeyRound} onClick={() => setModal("password")}>{me.hasPassword ? "Change password" : "Set password for email sign-in"}</Button>
            </div>
          </Card>
          <Card>
            <CardHeader icon={ROLE_ICON[role]} tone={ROLE_TONE[role]} title={`Your role: ${info.title}`} description="Set by an administrator. Nobody can change their own role."/>
            <ul className="space-y-2">{info.does.map((d) => <li key={d} className="flex gap-2 text-sm text-stone-600"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/>{d}</li>)}</ul>
            <Disclosure title="Everything you're allowed to do" className="mt-4">
              <ul className="grid gap-1.5">{PERMISSION_MATRIX.filter((p) => can(role, p.perm)).map((p) => <li key={p.perm} className="flex items-start gap-1.5 text-xs text-stone-600"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"/>{p.label}</li>)}</ul>
            </Disclosure>
          </Card>
          <Card>
            <CardHeader icon={LifeBuoy} title="Help & support" description={role === "admin" ? "Review grower and evaluator support messages or open the admin guide." : "Stuck? Say which screen you were on and what you were trying to do."}/>
            <div className="flex flex-wrap gap-2">
              {role === "admin" ? (
                <Button variant="outline" size="sm" icon={LifeBuoy} onClick={() => go("support")}>Open support inbox</Button>
              ) : (
                <Button variant="outline" size="sm" icon={LifeBuoy} onClick={() => setModal("support")}>Ask for help</Button>
              )}
              <Button variant="ghost" size="sm" icon={BookOpen} onClick={() => go("help")}>Open the guide</Button>
            </div>
          </Card>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-line bg-white p-4">
            <p className="min-w-0 flex-1 truncate text-sm text-stone-500">Signed in as <b className="font-semibold text-forest-900">{me.email}</b></p>
            <Button variant="outline" size="sm" className="shrink-0" icon={LogOut} onClick={signOut}>Sign out</Button>
          </div>
        </div>
      </div>

      <NameModal open={modal === "name"} onClose={() => setModal(null)}/>
      <EmailModal open={modal === "email"} onClose={() => setModal(null)}/>
      <PasswordModal open={modal === "password"} onClose={() => setModal(null)}/>
      <SupportModal open={modal === "support"} onClose={() => setModal(null)}/>
    </div>);
}
function NameModal({ open, onClose }: {
    open: boolean;
    onClose: () => void;
}) {
    const { me, actions } = useStore();
    const toast = useToast();
    const [name, setName] = useState("");
    const [reason, setReason] = useState("");
    const [touched, setTouched] = useState(false);
    useEffect(() => { if (open) {
        setName(me?.name ?? "");
        setReason("");
        setTouched(false);
    } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const e = { name: v.minLen(name, 3, "Corrected name") || (name.trim() === me?.name ? "Type the corrected name." : ""), reason: v.minLen(reason, 8, "Reason") };
    const submit = async () => { setTouched(true); if (e.name || e.reason)
        return; const r = await actions.requestNameChange(name, reason); toast(r.ok ? { title: "Correction requested", description: r.message } : { title: "Not sent", description: r.error, tone: "error" }); if (r.ok)
        onClose(); };
    return (<Modal open={open} onClose={onClose} icon={UserRound} title="Request a name correction" description="Names are locked so records stay trustworthy. An administrator checks each request." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Send request</Button></>}>
      <div className="space-y-4">
        <Field label="Corrected full name" htmlFor="nm-n" required error={touched ? e.name : ""}><Input id="nm-n" value={name} maxLength={60} onChange={(x) => setName(x.target.value)} error={touched ? e.name : ""}/></Field>
        <Field label="Why it needs correcting" htmlFor="nm-r" required error={touched ? e.reason : ""}><Input id="nm-r" value={reason} maxLength={120} onChange={(x) => setReason(x.target.value)} placeholder="e.g. To match my government ID" error={touched ? e.reason : ""}/></Field>
      </div>
    </Modal>);
}
function EmailModal({open,onClose}:{open:boolean;onClose:()=>void}){const {actions}=useStore();const toast=useToast();const [email,setEmail]=useState("");const [busy,setBusy]=useState(false);return <Modal open={open} onClose={onClose} title="Change your email" icon={Mail} footer={<Button loading={busy} onClick={async()=>{if(v.email(email))return;setBusy(true);const r=await actions.changeEmail(email);setBusy(false);if(r.ok){toast({title:"Confirmation requested",description:r.message});onClose();}}}>Send confirmation link</Button>}><p className="mb-4 text-sm text-stone-500">Your authentication provider verifies the new address before your email changes.</p><Field htmlFor="new-email" label="New email"><Input id="new-email" type="email" value={email} onChange={e=>setEmail(e.target.value)}/></Field></Modal>}
function PasswordModal({ open, onClose }: {
    open: boolean;
    onClose: () => void;
}) {
    const { me, actions } = useStore();
    const toast = useToast();
    const confirm = useConfirm();
    const hasPassword = Boolean(me?.hasPassword);
    const [f, setF] = useState({ current: "", next: "", again: "" });
    const [touched, setTouched] = useState(false);
    const [err, setErr] = useState("");
    useEffect(() => { if (open) {
        setF({ current: "", next: "", again: "" });
        setTouched(false);
        setErr("");
    } }, [open]);
    const e = { current: !hasPassword || f.current ? "" : "Type your current password.", next: v.password(f.next), again: f.again === f.next && f.again ? "" : "The two passwords don't match." };
    const s = passwordStrength(f.next);
    const submit = async () => {
        setTouched(true);
        setErr("");
        if (Object.values(e).some(Boolean))
            return;
        if (!(await confirm({
            title: hasPassword ? "Change your password?" : "Set a password for this account?",
            description: hasPassword ? "Use the new password next time you sign in." : "You'll be able to sign in with either your email & password or Google.",
            confirmLabel: hasPassword ? "Change password" : "Set password",
        })))
            return;
        const r = hasPassword ? await actions.changePassword(f.current, f.next) : await actions.setPassword(f.next);
        if (!r.ok)
            return setErr(r.error);
        toast({ title: hasPassword ? "Password changed" : "Password set", description: r.message });
        onClose();
    };
    return (<Modal open={open} onClose={onClose} icon={KeyRound} title={hasPassword ? "Change password" : "Set password for email sign-in"} footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{hasPassword ? "Change password" : "Set password"}</Button></>}>
      <div className="space-y-4">
        {!hasPassword && <Callout tone="blue">Your account currently signs in with Google. Setting a password lets you sign in with your email and password after signing out.</Callout>}
        {hasPassword && <Field label="Current password" htmlFor="pw-c" required error={touched ? e.current : ""}><PasswordInput id="pw-c" value={f.current} onChange={(x) => setF({ ...f, current: x.target.value })} autoComplete="current-password" error={touched ? e.current : ""}/></Field>}
        <Field label="New password" htmlFor="pw-n" required error={touched ? e.next : ""} hint="8+ characters with upper and lower case letters and a number.">
          <PasswordInput id="pw-n" value={f.next} onChange={(x) => setF({ ...f, next: x.target.value })} autoComplete="new-password" error={touched ? e.next : ""}/>
        </Field>
        {f.next && <div className="flex items-center gap-3"><Progress value={(s.score / 4) * 100} size="sm" tone={s.score >= 3 ? "green" : s.score === 2 ? "amber" : "red"}/><span className="shrink-0 text-xs font-semibold text-stone-600">{s.label}</span></div>}
        <Field label="Type it again" htmlFor="pw-a" required error={touched ? e.again : ""}><PasswordInput id="pw-a" value={f.again} onChange={(x) => setF({ ...f, again: x.target.value })} autoComplete="new-password" error={touched ? e.again : ""}/></Field>
        {err && <Callout tone="red">{err}</Callout>}
        <p className="text-[11px] text-stone-500">Use a unique password for your SproutSync account.</p>
      </div>
    </Modal>);
}
const TOPICS = ["Something on screen isn't working", "A question about my chamber", "Account or access", "Numbers look wrong", "Something else"];
function SupportModal({ open, onClose }: {
    open: boolean;
    onClose: () => void;
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [subject, setSubject] = useState(TOPICS[0]);
    const [msg, setMsg] = useState("");
    const [touched, setTouched] = useState(false);
    useEffect(() => { if (open) {
        setMsg("");
        setTouched(false);
    } }, [open]);
    const err = v.minLen(msg, 15, "Description");
    return (<Modal open={open} onClose={onClose} icon={LifeBuoy} title="Ask for help" description="Your message goes to the administrator." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={async () => { setTouched(true); if (err)
        return; const r = await actions.createTicket(subject, msg); if (r.ok)
        toast({ title: "Message sent", description: r.message }); onClose(); }}>Send message</Button></>}>
      <div className="space-y-4">
        <Field label="What's it about?" htmlFor="sp-s"><Select id="sp-s" value={subject} onChange={(e) => setSubject(e.target.value)}>{TOPICS.map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label="What happened?" htmlFor="sp-m" required error={touched ? err : ""} hint="Include the page name and what you were trying to do."><Textarea id="sp-m" value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} error={touched ? err : ""}/></Field>
      </div>
    </Modal>);
}
/* ================================================================== */
/* Help & guide                                                         */
/* ================================================================== */
const FIRST_STEPS: Record<Role, {
    title: string;
    text: string;
    page: string;
    icon: LucideIcon;
}[]> = {
    operator: [
        { title: "Check your home screen", text: "Water left, each tray's day and today's to-dos.", page: "overview", icon: House },
        { title: "Start a batch", text: "Pick an empty tray, enter the seed pack and amount.", page: "batches", icon: Layers },
        { title: "Keep the water topped up", text: "Refill clean water and empty used water when asked.", page: "irrigation", icon: Droplets },
        { title: "Handle alerts", text: "Press 'I'm on it', fix the problem, then mark it fixed.", page: "alerts", icon: Bell },
        { title: "Harvest & get rated", text: "Weigh the good sprouts, then ask for a quality check.", page: "batches", icon: ClipboardCheck },
        { title: "Update your store", text: "Price, stock and pickup details buyers see.", page: "listing", icon: Store },
    ],
    evaluator: [
        { title: "Open your check requests", text: "Requests from growers wait here, oldest first.", page: "evaluations", icon: ClipboardCheck },
        { title: "Take a request", text: "So other evaluators know it's yours.", page: "evaluations", icon: Hand },
        { title: "Score the sample", text: "Four qualities from 1 to 5, plus short notes.", page: "evaluations", icon: ListChecks },
        { title: "Publish the rating", text: "It appears on the grower's store page for buyers.", page: "evaluations", icon: BadgeCheck },
        { title: "Look up a grower", text: "Their batches, chamber status and past ratings.", page: "producers", icon: Users },
    ],
    admin: [
        { title: "Review approvals", text: "Check proof and issue IDs to new people.", page: "verification", icon: ShieldCheck },
        { title: "Handle buyer reports", text: "Pick the lightest fix that solves the problem.", page: "moderation", icon: Flag },
        { title: "Answer support & appeals", text: "Reply to questions and decide store appeals.", page: "support", icon: LifeBuoy },
        { title: "Watch chamber health", text: "Spot chambers that stop sending readings.", page: "chambers", icon: Network },
        { title: "Keep the recipe right", text: "Edit a draft, then approve the new version.", page: "config", icon: Settings },
        { title: "Check the audit trail", text: "Every important action, permanently recorded.", page: "audit", icon: ScrollText },
    ],
};
export function HelpPage() {
    const { role, go } = useWorkspace();
    const [open, setOpen] = useState<number | null>(0);
    const [q, setQ] = useState("");
    const [support, setSupport] = useState(false);
    const info = ROLE_INFO[role];
    const term = q.trim().toLowerCase();
    const faq = FAQ.map((f, i) => ({ ...f, i })).filter((f) => !term || `${f.q} ${f.a}`.toLowerCase().includes(term));
    const glossary = GLOSSARY.filter(([t, d]) => !term || `${t} ${d}`.toLowerCase().includes(term));
    const pages = navItems(role).map((i) => ({ ...i, guide: PAGE_GUIDES[role]?.[i.key] })).filter((p) => !term || `${p.label} ${p.guide?.intro ?? ""}`.toLowerCase().includes(term));
    return (<div className="mx-auto w-full max-w-[1200px] space-y-8">
      <PageHeader display title="Help & guide" description={`Plain answers about SproutSync and your part in it as ${role === "admin" ? "an" : "a"} ${info.short.toLowerCase()}.`} actions={<SearchInput value={q} onChange={setQ} placeholder="Search help" className="w-full sm:w-72"/>}/>

      {!term && (<>
          <section>
            <SectionTitle title="Where you fit in" description="You're marked on the map. Tap any role to see what it does and how its work reaches you."/>
            <Ecosystem you={role} showCta={false} className="lg:grid-cols-1 2xl:grid-cols-[1.35fr_1fr]"/>
          </section>
          <section>
            <SectionTitle title="Your first steps" description="The usual order of things. Tap a step to go straight there."/>
            <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {FIRST_STEPS[role].map((s, i) => (<li key={s.title}>
                  <Card onClick={() => go(s.page)} label={s.title} className="flex h-full items-start gap-3 p-4">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-forest-900 text-xs font-bold text-sprout-300">{i + 1}</span>
                    <div className="min-w-0 flex-1"><p className="flex items-center gap-1.5 text-sm font-bold text-forest-900"><s.icon className="h-4 w-4 text-emerald-600"/>{s.title}</p><p className="mt-0.5 text-xs leading-relaxed text-stone-500">{s.text}</p></div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-stone-300"/>
                  </Card>
                </li>))}
            </ol>
          </section>
        </>)}

      <section>
        <SectionTitle title="Every page in your menu" description="What each page is for, in one line."/>
        {pages.length ? (<div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {pages.map((p) => (<button key={p.key} type="button" onClick={() => go(p.key)} className="group flex items-start gap-3 rounded-2xl border border-line bg-white p-3.5 text-left transition hover:border-emerald-200 hover:bg-emerald-50/30">
                <ToneIcon icon={p.icon} size="sm"/>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-forest-900">{p.label}</span><span className="line-clamp-2 block text-xs leading-relaxed text-stone-500">{p.guide?.intro ?? "Open the page to see more."}</span></span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"/>
              </button>))}
          </div>) : <p className="text-sm text-stone-500">No pages match “{q}”.</p>}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="overflow-hidden p-0">
          <div className="p-5 pb-3"><CardHeader className="mb-0" icon={LifeBuoy} title="Common questions"/></div>
          {faq.length ? (<div className="divide-y divide-line border-t border-line">
              {faq.map((f) => {
                const isOpen = open === f.i || !!term;
                return (<div key={f.q}>
                    <button onClick={() => setOpen(open === f.i ? null : f.i)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-forest-900 hover:bg-canvas/60">
                      {f.q}<ChevronDown className={cn("h-4 w-4 shrink-0 text-stone-500 transition", isOpen && "rotate-180")}/>
                    </button>
                    {isOpen && <p className="px-5 pb-4 text-sm leading-relaxed text-stone-600">{f.a}</p>}
                  </div>);
            })}
            </div>) : <EmptyState compact icon={LifeBuoy} title="No questions match" description="Try a different word, or ask for help below."/>}
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader icon={BookOpen} title="Words we use"/>
            {glossary.length ? (<dl className="space-y-3.5">{glossary.map(([t, d]) => <div key={t}><dt className="text-sm font-semibold text-forest-900">{t}</dt><dd className="mt-0.5 text-xs leading-relaxed text-stone-600">{d}</dd></div>)}</dl>) : <p className="text-xs text-stone-500">No terms match.</p>}
          </Card>
          <Card>
            <CardHeader icon={Command} title="Keyboard shortcuts"/>
            <ul className="space-y-2.5 text-sm text-stone-600">
              <li className="flex items-center justify-between">Search your workspace <Kbd>Ctrl K</Kbd></li>
              <li className="flex items-center justify-between">Close a panel or dialog <Kbd>Esc</Kbd></li>
              <li className="flex items-center justify-between">Move between fields <Kbd>Tab</Kbd></li>
            </ul>
          </Card>
        </div>
      </div>

      {role === "admin" ? (<Callout tone="green" icon={LifeBuoy} title="Support requests from users" action={<Button size="sm" variant="outline" onClick={() => go("support")}>Open support inbox</Button>}>Messages from anyone's “Ask for help” button, and growers' appeals against moderation decisions, land in the Support inbox. Reply there or close them.</Callout>) : (<>
          <Callout tone="green" icon={LifeBuoy} title="Still stuck?" action={<Button size="sm" variant="outline" onClick={() => setSupport(true)}>Ask for help</Button>}>Send a message to the administrator. Mention the page name and what you were trying to do.</Callout>
          <MyRequests />
        </>)}
      <SupportModal open={support} onClose={() => setSupport(false)}/>
    </div>);
}
/** The user's own support requests and appeals, with the administrator's replies. */
function MyRequests() {
    const { db, me, actions } = useStore();
    const toast = useToast();
    const mine = db.tickets.filter((t) => t.userId === me?.id).sort((a, b) => ticketActivity(b).localeCompare(ticketActivity(a)));
    const [open, setOpen] = useState<string | null>(() => mine.find((t) => t.status === "answered")?.id ?? null);
    if (!mine.length)
        return null;
    return (<Card>
      <CardHeader icon={LifeBuoy} title="Your requests" description="Messages you sent to the administrator and their replies"/>
      <ul className="space-y-2">
        {mine.map((t) => {
            const st = TICKET_STATE[t.status];
            const expanded = open === t.id;
            return (<li key={t.id} className="overflow-hidden rounded-2xl border border-line bg-white">
              <button onClick={() => setOpen(expanded ? null : t.id)} aria-expanded={expanded} className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-canvas/60">
                <ToneIcon icon={t.kind === "appeal" ? Flag : LifeBuoy} tone={st.tone} size="sm"/>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-forest-900">{t.subject}</span><span className="block truncate text-xs text-stone-500">{t.id} · {timeAgo(ticketActivity(t))}{t.replies.length ? ` · ${t.replies.length} repl${t.replies.length === 1 ? "y" : "ies"}` : ""}</span></span>
                <Badge tone={st.tone} dot className="hidden sm:inline-flex">{st.user}</Badge>
                <ChevronDown className={cn("h-4 w-4 shrink-0 text-stone-500 transition", expanded && "rotate-180")}/>
              </button>
              {expanded && (<div className="border-t border-line bg-canvas/40 p-3.5">
                  <TicketThread t={t} viewer="user"/>
                  {t.status === "closed"
                        ? <Callout tone="green" className="mt-3" title="Closed">{t.resolution ?? "The administrator marked this as resolved."}</Callout>
                        : <div className="mt-3"><ReplyBox placeholder={t.status === "answered" ? "Answer the administrator…" : "Add more details…"} onSend={async (text) => { const r = await actions.replyTicket(t.id, text); toast(r.ok ? { title: "Reply sent", description: r.message } : { title: "Not sent", description: r.error, tone: "error" }); return r.ok; }}/></div>}
                </div>)}
            </li>);
        })}
      </ul>
    </Card>);
}

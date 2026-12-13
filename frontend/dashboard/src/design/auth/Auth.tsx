import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ClipboardCheck, Lock, Mail, ShieldCheck, Sprout } from "lucide-react";
import { supabase } from "../../supabase";
import { saveProfile } from "../../data/workspace";
import { useStore } from "../lib/store";
import { navigate, useSearchParam } from "../lib/hooks";
import { v, type Role, type StaffRole } from "../lib/core";
import { Badge, Button, Callout, Checkbox, Field, GoogleIcon, Input, PasswordInput, Select, Stepper } from "../components/kit";
import { AuthLayout, JoinAside, RolePicker, SignInAside, SignInRoleStep, StrengthMeter } from "./Layout";

export function SignInPage({ admin = false }: { admin?: boolean }) {
  const hint = useSearchParam("role");
  const { session, profile,mfaRequired } = useStore();
  const role: Role = admin ? "admin" : hint === "evaluator" ? "evaluator" : "operator";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const [otp, setOtp] = useState("");
  const [factorId, setFactorId] = useState("");
  useEffect(()=>{if(!mfaRequired)return;let active=true;supabase.auth.mfa.listFactors().then(({data,error})=>{if(!active)return;const factor=data?.totp.find(f=>f.status==='verified');if(factor)setFactorId(factor.id);else setError(error?.message??'Use your configured authentication factor or contact the administrator for account recovery.');});return()=>{active=false;};},[mfaRequired]);
  const errors = { email: v.email(email), password: password ? "" : "Enter your password." };
  async function submit(e: FormEvent) {
    e.preventDefault(); setTouched(true); setError("");
    if (!factorId && (errors.email || errors.password)) return;
    setBusy(true);
    try {
      if (factorId) {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: otp }); if (error) throw error;
        navigate(admin ? "/admin/overview" : "/workspace/overview"); return;
      }
      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password }); if (result.error) throw result.error;
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.data?.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") {
        const factors = await supabase.auth.mfa.listFactors(); const factor = factors.data?.totp.find((f) => f.status === "verified");
        if (factor) { setFactorId(factor.id); return; }
      }
      navigate(admin ? "/admin/overview" : "/workspace/overview");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not sign in. Try again."); }
    finally { setBusy(false); }
  }
  async function google() {
    setBusy(true); setError("");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/workspace/overview` } });
    if (error) { setError(error.message); setBusy(false); }
  }
  async function changeAccount() {
    if (busy) return;
    if (mfaRequired || factorId) {
      setBusy(true);
      try {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
        setFactorId("");
        setOtp("");
      } catch {
        setError("Could not sign out. Check your connection and retry.");
        return;
      } finally {
        setBusy(false);
      }
    }
    navigate("/login");
  }
  if (!admin && !hint&&!mfaRequired) return <SignInRoleStep />;
  const Icon = admin ? ShieldCheck : role === "evaluator" ? ClipboardCheck : Sprout;
  return <AuthLayout aside={<SignInAside role={role} />}>
    <button type="button" disabled={busy} onClick={changeAccount} className="inline-flex items-center gap-1 text-sm font-medium text-stone-500 hover:text-forest-900"><ArrowLeft className="h-4 w-4" />{mfaRequired || factorId ? "Use another account" : "Choose a different role"}</button>
    <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">{admin ? "Secure console" : "Step 2 of 2 · Sign in"}</p>
    <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-tight text-forest-900">{factorId ? "Verify it’s you" : admin ? "Administrator sign-in" : "Welcome back"}</h1>
    <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-900 text-sprout-300"><Icon className="h-5 w-5" /></span><p className="min-w-0 flex-1 text-sm text-stone-600">Signing in as <b className="font-semibold text-forest-900">{admin ? "an administrator" : role === "evaluator" ? "a quality checker" : "a grower"}</b></p><button onClick={() => navigate("/login")} className="text-xs font-semibold text-emerald-700">Change</button></div>
    <form onSubmit={submit} noValidate className="mt-6 space-y-4">
      {factorId ? <Field htmlFor="mfa-code" label="Authenticator code"><Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} required /></Field> : <>
        <Field htmlFor="si-email" label="Email address" error={touched ? errors.email : ""}><Input id="si-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" /></Field>
        <Field htmlFor="si-password" label="Password" error={touched ? errors.password : ""}><PasswordInput id="si-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end"><button type="button" onClick={() => navigate("/forgot")} className="text-xs font-semibold text-emerald-700 hover:underline">Forgot password?</button></div>
      </>}
      {error && <Callout tone="red" title="Could not sign in"><span role="alert">{error}</span></Callout>}
      {session && profile && admin && !["admin", "superadmin"].includes(profile.role) && <Callout tone="amber">This account does not have administrator access. Choosing a role never changes your permissions.</Callout>}
      <Button type="submit" block loading={busy} disabled={factorId ? otp.length !== 6 : mfaRequired} iconRight={factorId ? Lock : ArrowRight}>{factorId ? "Verify and continue" : admin ? "Open admin console" : "Sign in"}</Button>
    </form>
    {!admin && !factorId && <><div className="my-5 flex items-center gap-3 text-[11px] text-stone-500"><span className="h-px flex-1 bg-line" />or continue with<span className="h-px flex-1 bg-line" /></div><Button variant="outline" block disabled={busy} onClick={google}><GoogleIcon />Google</Button><p className="mt-6 text-center text-sm text-stone-500">New to SproutSync? <button onClick={() => navigate(`/register?role=${role}`)} className="font-semibold text-emerald-700 hover:underline">Create an account</button></p></>}
  </AuthLayout>;
}

export function RegisterPage() {
  const hint = useSearchParam("role");
  const [role, setRole] = useState<StaffRole>(hint === "evaluator" ? "evaluator" : "operator");
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "", org: "", phone: "", city: "", proof: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const field = (key: keyof typeof f) => ({ value: f[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [key]: e.target.value }) });
  async function submit(e: FormEvent) {
    e.preventDefault(); setError("");
    if (!step) {
      const errors = [v.minLen(f.name, 3, "Full name"), v.email(f.email), v.password(f.password), f.password !== f.confirm ? "The passwords don’t match." : ""];
      if (errors.some(Boolean)) return setError(errors.find(Boolean) ?? "");
      setStep(1); return;
    }
    if (!f.org.trim() || !f.city.trim() || !f.proof.trim()) return setError("Enter your organization, city and role proof before continuing.");
    if (v.phone(f.phone)) return setError(v.phone(f.phone));
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email: f.email.trim(), password: f.password, options: { emailRedirectTo: `${location.origin}/workspace/overview`, data: { full_name: f.name.trim(), requested_role: role, organization: f.org.trim(), phone: f.phone.trim(), city: f.city.trim(), role_proof: f.proof.trim() } } });
    setBusy(false);
    if (error) setError(error.message); else { setSent(true); if (data.session) navigate("/workspace/overview"); }
  }
  return <AuthLayout aside={<JoinAside />} wide>
    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">Join SproutSync</p><h1 className="mt-1 font-display text-[34px] font-semibold tracking-tight text-forest-900">{sent ? "Check your inbox" : "Create your account"}</h1>
    <p className="mt-1 text-sm text-stone-500">{sent ? `Open the verification link sent to ${f.email}. Administrator approval is required for staff access.` : "A few details, then we’ll help you get growing."}</p>
    <div className="mt-6"><Stepper steps={["Your account", "Your role", "Verify email"]} current={sent ? 2 : step} /></div>
    {!sent && <form onSubmit={submit} className="mt-6 space-y-4">
      {!step ? <><RolePicker value={role} onChange={(r) => setRole(r as StaffRole)} /><Field label="Full name" htmlFor="reg-name"><Input id="reg-name" autoComplete="name" {...field("name")} required /></Field><Field label="Email address" htmlFor="reg-email"><Input id="reg-email" type="email" autoComplete="email" {...field("email")} required /></Field><Field label="Password" htmlFor="reg-password"><PasswordInput id="reg-password" autoComplete="new-password" {...field("password")} /><StrengthMeter value={f.password} /></Field><Field label="Confirm password" htmlFor="reg-confirm"><PasswordInput id="reg-confirm" autoComplete="new-password" {...field("confirm")} /></Field></> : <>
        <Badge tone={role === "operator" ? "green" : "blue"}>{role === "operator" ? "Grower · Operator" : "Quality checker · Evaluator"}</Badge>
        <Field label="Organization or farm" htmlFor="reg-org"><Input id="reg-org" autoComplete="organization" {...field("org")} required /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="City" htmlFor="reg-city"><Input id="reg-city" {...field("city")} required /></Field><Field label="Mobile number" htmlFor="reg-phone"><Input id="reg-phone" type="tel" autoComplete="tel" {...field("phone")} required /></Field></div><Field label={role === "operator" ? "Controller serial number" : "Accreditation or faculty ID"} htmlFor="reg-proof" hint="Your requested role does not grant access until an administrator approves it."><Input id="reg-proof" {...field("proof")} required /></Field>
      </>}
      {error && <Callout tone="red"><span role="alert">{error}</span></Callout>}
      <div className="flex gap-2">{step > 0 && <Button variant="outline" onClick={() => setStep(0)}>Back</Button>}<Button type="submit" block iconRight={ArrowRight} loading={busy}>{step ? "Create account & verify email" : "Continue"}</Button></div>
    </form>}
    {sent && <Button className="mt-6" block onClick={() => navigate("/login")}>Back to sign in</Button>}
    <p className="mt-6 text-center text-sm text-stone-500">Already have an account? <button onClick={() => navigate("/login")} className="font-semibold text-emerald-700 hover:underline">Sign in</button></p>
  </AuthLayout>;
}

export function ForgotPage({ recovery = false }: { recovery?: boolean }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [sent, setSent] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setError("");
    if (recovery && (v.password(password) || password !== confirm)) return setError(v.password(password) || "Passwords do not match.");
    setBusy(true);
    const { error } = recovery ? await supabase.auth.updateUser({ password }) : await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/reset-password` });
    setBusy(false); if (error) setError(error.message); else setSent(true);
  }
  return <AuthLayout aside={<SignInAside role="operator" />}><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Account recovery</p><h1 className="mt-2 font-display text-[34px] font-semibold text-forest-900">{sent ? recovery ? "Password updated" : "Check your email" : recovery ? "Choose a new password" : "Forgot your password?"}</h1><p className="mt-2 text-sm text-stone-500">{sent ? recovery ? "Your new password is ready to use." : "If this address has an account, you’ll receive a secure reset link." : "We’ll help you get back to your workspace."}</p>{!sent ? <form onSubmit={submit} className="mt-6 space-y-4">{recovery ? <><Field label="New password" htmlFor="reset-pass"><PasswordInput id="reset-pass" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field><Field label="Confirm password" htmlFor="reset-confirm"><PasswordInput id="reset-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></Field></> : <Field label="Email address" htmlFor="reset-email"><Input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>}{error && <Callout tone="red"><span role="alert">{error}</span></Callout>}<Button type="submit" loading={busy} block>{recovery ? "Update password" : "Send reset link"}</Button></form> : <Button className="mt-6" onClick={() => navigate("/login")}>Back to sign in</Button>}</AuthLayout>;
}

export function CompleteProfile() {
  const { profile, setProfile, refresh, actions,session } = useStore();
  const metadata=session?.user.user_metadata??{};const names=(profile?.display_name||metadata.full_name||metadata.name||'').trim().split(/\s+/);
  const [first, setFirst] = useState(profile?.first_name || metadata.given_name || names[0] || ""); const [last, setLast] = useState(profile?.last_name || metadata.family_name || names.slice(1).join(' ') || ""); const [org, setOrg] = useState(profile?.organization || metadata.organization || ""); const [phone, setPhone] = useState(profile?.phone || metadata.phone || ""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function save(e: FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { setProfile(await saveProfile({ first_name: first, last_name: last, organization: org, phone })); refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Could not save profile."); } finally { setBusy(false); } }
  return <AuthLayout aside={<JoinAside />}><h1 className="font-display text-[34px] font-semibold text-forest-900">Complete your profile</h1><p className="mt-2 text-sm text-stone-500">These details identify your work and reports.</p><form onSubmit={save} className="mt-6 space-y-4"><Field htmlFor="profile-first" label="First name"><Input id="profile-first" value={first} onChange={(e) => setFirst(e.target.value)} required /></Field><Field htmlFor="profile-last" label="Last name"><Input id="profile-last" value={last} onChange={(e) => setLast(e.target.value)} /></Field><Field htmlFor="profile-org" label="Organization"><Input id="profile-org" value={org} onChange={(e) => setOrg(e.target.value)} /></Field><Field htmlFor="profile-phone" label="Phone"><Input id="profile-phone" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>{error && <Callout tone="red">{error}</Callout>}<Button type="submit" loading={busy} block>Save profile</Button></form><Button variant="ghost" className="mt-4" onClick={() => actions.signOut("user")}>Sign out</Button></AuthLayout>;
}

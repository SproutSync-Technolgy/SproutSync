import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, Lock, Mail, RefreshCw, ShieldCheck, Smartphone, Sprout } from "lucide-react";
import { apiFetch, supabase } from "../../supabase";
import { saveProfile } from "../../data/workspace";
import { useStore } from "../lib/store";
import { navigate, useCountdown, useSearchParam } from "../lib/hooks";
import { v, type Role, type StaffRole } from "../lib/core";
import { DEFAULT_CITY, DEFAULT_PROVINCE, citiesForProvince, enabledProvinces, isSinglePilotLocation } from "../lib/phLocations";
import { Badge, Button, Callout, Field, GoogleIcon, Input, OtpInput, PasswordInput, Select, Stepper } from "../components/kit";
import { AuthLayout, JoinAside, RolePicker, SignInAside, SignInRoleStep, StrengthMeter } from "./Layout";

type RegistrationChallenge = {
  registration_token: string;
  verification_channel: "sms" | "email";
  masked_target: string;
  phone_e164?: string | null;
  otp_sent: boolean;
  message: string;
  retry_after_seconds?: number;
};

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await apiFetch(url, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof data?.detail === "string"
        ? data.detail
        : Array.isArray(data?.detail) && data.detail[0]?.msg
          ? String(data.detail[0].msg)
          : "The service could not complete this request. Try again.";
    throw new Error(detail);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("No confirmation received. Check your connection and try again.");
  }
  return data as T;
}

export function SignInPage({ admin = false }: { admin?: boolean }) {
  const hint = useSearchParam("role");
  const { session, profile, mfaRequired } = useStore();
  const role: Role = admin ? "admin" : hint === "evaluator" ? "evaluator" : "operator";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalidCreds, setInvalidCreds] = useState(false);
  const [setupLinkSent, setSetupLinkSent] = useState("");
  const [touched, setTouched] = useState(false);
  const [otp, setOtp] = useState("");
  const [factorId, setFactorId] = useState("");

  useEffect(() => {
    setBusy(false);
    setError("");
    setInvalidCreds(false);
    setSetupLinkSent("");
    setTouched(false);
    if (!mfaRequired) {
      setFactorId("");
      setOtp("");
    }
  }, [hint, admin, session?.access_token, mfaRequired]);

  useEffect(() => {
    const resetBusy = () => setBusy(false);
    window.addEventListener("pageshow", resetBusy);
    return () => window.removeEventListener("pageshow", resetBusy);
  }, []);

  useEffect(() => {
    if (!mfaRequired) return;
    let active = true;
    supabase.auth.mfa.listFactors().then(({ data, error: failure }) => {
      if (!active) return;
      const factor = data?.totp.find((f) => f.status === "verified");
      if (factor) setFactorId(factor.id);
      else setError(failure?.message ?? "Use your configured authentication factor or contact the administrator for account recovery.");
    });
    return () => { active = false; };
  }, [mfaRequired]);

  const errors = { email: v.email(email), password: password ? "" : "Enter your password." };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError("");
    setInvalidCreds(false);
    setSetupLinkSent("");
    if (!factorId && (errors.email || errors.password)) return;
    setBusy(true);
    try {
      if (factorId) {
        const { error: mfaErr } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: otp });
        if (mfaErr) throw mfaErr;
        navigate(admin ? "/admin/overview" : "/workspace/overview");
        return;
      }
      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) {
        const msg = result.error.message || "";
        if (/invalid login credentials/i.test(msg)) {
          setInvalidCreds(true);
          throw new Error(
            admin
              ? "Incorrect email or password. Use your administrator password or reset it."
              : "Incorrect email or password. If this account was created with Google, it may not have a SproutSync password yet.",
          );
        }
        throw result.error;
      }
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.data?.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") {
        const factors = await supabase.auth.mfa.listFactors();
        const factor = factors.data?.totp.find((f) => f.status === "verified");
        if (factor) {
          setFactorId(factor.id);
          return;
        }
      }
      navigate(admin ? "/admin/overview" : "/workspace/overview");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendQuickPasswordLink() {
    const clean = email.trim();
    if (!clean || v.email(clean)) {
      setError("Enter your email address first so we can send your password setup link.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(clean, {
      redirectTo: `${location.origin}/reset-password`,
    });
    setBusy(false);
    if (resetErr) {
      setError(resetErr.message);
    } else {
      setInvalidCreds(false);
      setSetupLinkSent(`We sent a password setup link to ${clean}. Open it to set a password, then sign in here anytime.`);
    }
  }

  async function google() {
    setBusy(true);
    setError("");
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${location.origin}/workspace/overview`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setBusy(false);
    }
  }

  async function changeAccount() {
    if (busy) return;
    if (mfaRequired || factorId) {
      setBusy(true);
      try {
        const { error: outErr } = await supabase.auth.signOut();
        if (outErr) await supabase.auth.signOut({ scope: "local" }).catch(() => null);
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

  if (!admin && !hint && !mfaRequired) return <SignInRoleStep />;
  const Icon = admin ? ShieldCheck : role === "evaluator" ? ClipboardCheck : Sprout;
  return (
    <AuthLayout aside={<SignInAside role={role} />}>
      <button type="button" disabled={busy} onClick={changeAccount} className="inline-flex items-center gap-1 text-sm font-medium text-stone-500 hover:text-forest-900">
        <ArrowLeft className="h-4 w-4" />
        {mfaRequired || factorId ? "Use another account" : "Choose a different role"}
      </button>
      <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">{admin ? "Secure console" : "Step 2 of 2 · Sign in"}</p>
      <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-tight text-forest-900">{factorId ? "Verify it’s you" : admin ? "Administrator sign-in" : "Welcome back"}</h1>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-900 text-sprout-300"><Icon className="h-5 w-5" /></span>
        <p className="min-w-0 flex-1 text-sm text-stone-600">Signing in as <b className="font-semibold text-forest-900">{admin ? "an administrator" : role === "evaluator" ? "a quality checker" : "a grower"}</b></p>
        <button type="button" onClick={() => navigate("/login")} className="text-xs font-semibold text-emerald-700">Change</button>
      </div>
      <form onSubmit={submit} noValidate className="mt-6 space-y-4">
        {factorId ? (
          <Field htmlFor="mfa-code" label="Authenticator code">
            <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} required />
          </Field>
        ) : (
          <>
            <Field htmlFor="si-email" label="Email address" error={touched ? errors.email : ""}>
              <Input id="si-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" />
            </Field>
            <Field htmlFor="si-password" label="Password" error={touched ? errors.password : ""}>
              <PasswordInput id="si-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <div className="flex justify-end">
              <button type="button" onClick={() => navigate("/forgot")} className="text-xs font-semibold text-emerald-700 hover:underline">Forgot or set password?</button>
            </div>
          </>
        )}
        {setupLinkSent && <Callout tone="green" title="Check your email">{setupLinkSent}</Callout>}
        {error && (
          <Callout tone="red" title="Could not sign in">
            <span role="alert">{error}</span>
            {!admin && invalidCreds && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="xs" variant="outline" disabled={busy} onClick={google}>
                  <GoogleIcon className="h-3.5 w-3.5" />Continue with Google
                </Button>
                <Button size="xs" variant="soft" disabled={busy} onClick={sendQuickPasswordLink}>
                  Email me a password setup link
                </Button>
              </div>
            )}
          </Callout>
        )}
        {session && profile && admin && !["admin", "superadmin"].includes(profile.role) && (
          <Callout tone="amber">This account does not have administrator access. Choosing a role never changes your permissions.</Callout>
        )}
        <Button type="submit" block loading={busy} disabled={factorId ? otp.length !== 6 : mfaRequired} iconRight={factorId ? Lock : ArrowRight}>
          {factorId ? "Verify and continue" : admin ? "Open admin console" : "Sign in"}
        </Button>
      </form>
      {!admin && !factorId && (
        <>
          <div className="my-5 flex items-center gap-3 text-[11px] text-stone-500">
            <span className="h-px flex-1 bg-line" />or continue with<span className="h-px flex-1 bg-line" />
          </div>
          <Button variant="outline" block disabled={busy} onClick={google}><GoogleIcon />Google</Button>
          <p className="mt-6 text-center text-sm text-stone-500">
            New to SproutSync?{" "}
            <button type="button" onClick={() => navigate(`/register?role=${role}`)} className="font-semibold text-emerald-700 hover:underline">Create an account</button>
          </p>
        </>
      )}
    </AuthLayout>
  );
}

export function RegisterPage() {
  const hint = useSearchParam("role");
  const { session, profile, me, setProfile, refresh, actions } = useStore();
  const savedRole = typeof window !== "undefined" ? sessionStorage.getItem("sproutsync:pending_role") : null;
  const [role, setRole] = useState<StaffRole>(
    hint === "evaluator" || savedRole === "evaluator" ? "evaluator" : "operator",
  );
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "", org: "", phone: "", province: DEFAULT_PROVINCE, city: DEFAULT_CITY, proof: "" });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<RegistrationChallenge | null>(null);
  const [otp, setOtp] = useState("");
  const [editingPhone, setEditingPhone] = useState(false);
  const [nextPhone, setNextPhone] = useState("");
  const [verified, setVerified] = useState(false);
  const cooldown = useCountdown(0);
  const googleOnboarding = Boolean(
    session && profile && (!profile.profile_complete || (step === 2 && challenge && !challenge.registration_token)),
  );

  // Already-completed accounts do not stay on /register unless actively completing registration or SMS OTP.
  useEffect(() => {
    if (busy || step !== 0 || verified || challenge) return;
    if (session && profile && profile.profile_complete) {
      navigate("/workspace/overview", { replace: true });
    }
  }, [session, profile, busy, step, verified, challenge]);

  // Pre-fill Google account identity when continuing registration after Google OAuth.
  useEffect(() => {
    if (!googleOnboarding || !session || !profile) return;
    const metadata = session.user.user_metadata ?? {};
    const fullName = String(profile.display_name || metadata.full_name || metadata.name || "").trim();
    const googleEmail = String(profile.email || session.user.email || "").trim().toLowerCase();
    setF((prev) => ({
      ...prev,
      name: prev.name || fullName,
      email: googleEmail || prev.email,
      org: prev.org || profile.organization || "",
      phone: prev.phone || profile.phone || "",
    }));
  }, [googleOnboarding, session, profile]);

  async function signUpWithGoogle() {
    setBusy(true);
    setError("");
    try {
      sessionStorage.setItem("sproutsync:pending_role", role);
    } catch { /* ignore storage errors */ }
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${location.origin}/workspace/overview`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setBusy(false);
    }
  }

  async function cancelGoogleRegistration() {
    setBusy(true);
    await actions.signOut("user");
    setF({ name: "", email: "", password: "", confirm: "", org: "", phone: "", province: DEFAULT_PROVINCE, city: DEFAULT_CITY, proof: "" });
    setStep(0);
    setError("");
    setNotice("");
    setBusy(false);
    navigate("/register");
  }

  const isGrower = role === "operator";
  const steps = googleOnboarding
    ? isGrower
      ? ["Google & password", "Details & mobile", "Verify SMS OTP"]
      : ["Google & password", "Details & ID"]
    : isGrower
      ? ["Email & password", "Details & mobile", "Verify SMS OTP"]
      : ["Email & password", "Details & ID", "Verify email OTP"];

  const step1Errors = {
    name: v.minLen(f.name, 3, "Full name"),
    email: v.email(f.email),
    password: googleOnboarding && me?.hasPassword ? "" : v.password(f.password),
    confirm: googleOnboarding && me?.hasPassword ? "" : f.password !== f.confirm ? "The passwords don’t match." : "",
  };
  const step2Errors = {
    org: v.minLen(f.org, 2, "Organization or farm"),
    province: v.minLen(f.province, 2, "Province"),
    city: v.minLen(f.city, 2, "City"),
    phone: v.phone(f.phone),
    proof: isGrower ? v.esp32(f.proof) : v.credential(f.proof),
  };
  const provinces = enabledProvinces();
  const provinceCities = citiesForProvince(f.province);
  const locationLocked = isSinglePilotLocation();
  const handleProvinceChange = (nextProvince: string) => {
    const nextCities = citiesForProvince(nextProvince);
    setF((prev) => ({
      ...prev,
      province: nextProvince,
      city: nextCities.includes(prev.city) ? prev.city : nextCities[0] ?? DEFAULT_CITY,
    }));
  };

  const field = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [key]: e.target.value }),
    onBlur: () => setTouched((t) => ({ ...t, [key]: true })),
  });

  async function submitRegistration(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");

    if (step === 0) {
      setTouched((t) => ({ ...t, name: true, email: true, password: true, confirm: true }));
      const invalid = (Object.keys(step1Errors) as (keyof typeof step1Errors)[]).find(k => step1Errors[k]);
      if (invalid) {
        document.getElementById("reg-" + invalid)?.focus();
        return setError(step1Errors[invalid]);
      }
      setStep(1);
      requestAnimationFrame(() => document.getElementById("reg-org")?.focus());
      return;
    }

    if (step === 1) {
      setTouched((t) => ({ ...t, org: true, city: true, phone: true, proof: true }));
      const invalid = (Object.keys(step2Errors) as (keyof typeof step2Errors)[]).find(k => step2Errors[k]);
      if (invalid) {
        document.getElementById("reg-" + invalid)?.focus();
        return setError(step2Errors[invalid]);
      }
      setBusy(true);
      try {
        if (googleOnboarding) {
          if (!me?.hasPassword && f.password) {
            const pwRes = await actions.setPassword(f.password);
            if (!pwRes.ok) throw new Error(pwRes.error);
          }
          const parts = f.name.trim().split(/\s+/);
          const firstName = parts[0] || f.name.trim();
          const lastName = parts.slice(1).join(" ");
          const saved = await saveProfile({
            first_name: firstName,
            last_name: lastName,
            organization: f.org.trim(),
            phone: f.phone.trim(),
          });
          const applied = await actions.applyForRole(role, f.proof.trim(), f.city.trim());
          if (!applied.ok && !/already awaiting review/i.test(applied.error)) {
            throw new Error(applied.error);
          }
          try { sessionStorage.removeItem("sproutsync:pending_role"); } catch { /* ignore */ }

          if (isGrower) {
            setNextPhone(f.phone.trim());
            try {
              const smsRes = await postJson<{
                status: string;
                masked_target: string;
                phone_e164?: string | null;
                message: string;
                retry_after_seconds?: number;
              }>("/api/v1/auth/verify/sms/send", { phone: f.phone.trim() });
              setChallenge({
                registration_token: "",
                verification_channel: "sms",
                masked_target: smsRes.masked_target,
                phone_e164: smsRes.phone_e164,
                otp_sent: smsRes.status === "sent",
                message: smsRes.message,
                retry_after_seconds: smsRes.retry_after_seconds,
              });
              setStep(2);
              setProfile(saved);
              setNotice(smsRes.message);
              cooldown.restart(smsRes.retry_after_seconds ?? 60);
            } catch (smsErr) {
              setChallenge({
                registration_token: "",
                verification_channel: "sms",
                masked_target: f.phone.trim(),
                otp_sent: false,
                message: smsErr instanceof Error ? smsErr.message : "Could not send SMS code right now.",
              });
              setStep(2);
              setProfile(saved);
              setError(smsErr instanceof Error ? smsErr.message : "Could not send SMS code right now.");
            }
          } else {
            setProfile(saved);
            refresh();
            navigate("/workspace/overview");
          }
          return;
        }

        const res = await postJson<RegistrationChallenge & { status: string }>("/api/v1/auth/register", {
          full_name: f.name.trim(),
          email: f.email.trim().toLowerCase(),
          password: f.password,
          phone: f.phone.trim(),
          organization: f.org.trim(),
          province: f.province.trim(),
          city: f.city.trim(),
          requested_role: role,
          role_proof: f.proof.trim(),
        });
        if (res.status !== "pending_verification" ||
            res.verification_channel !== (isGrower ? "sms" : "email") ||
            typeof res.registration_token !== "string" || !res.registration_token.trim() ||
            typeof res.masked_target !== "string" || !res.masked_target.trim()) {
          throw new Error("Registration was not confirmed. Check your details and try again.");
        }
        setChallenge(res);
        setNextPhone(f.phone.trim());
        setStep(2);
        if (res.otp_sent) {
          setNotice(res.message);
          cooldown.restart(res.retry_after_seconds ?? 60);
        } else {
          setError(res.message);
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not create your account. Try again.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!challenge || otp.replace(/\D/g, "").length !== 6) {
      return setError("Enter the 6-digit verification code.");
    }
    setBusy(true);
    try {
      const endpoint = challenge.verification_channel === "sms"
        ? "/api/v1/auth/verify/sms/confirm"
        : "/api/v1/auth/verify/email/confirm";
      const res = await postJson<{ status: string; message: string; can_sign_in: boolean;
        verification_channel: string; phone_verified: boolean; email_verified: boolean }>(endpoint, {
        ...(challenge.registration_token ? { registration_token: challenge.registration_token } : {}),
        code: otp.replace(/\D/g, ""),
      });
      const contactVerified = challenge.verification_channel === "sms" ? res.phone_verified : res.email_verified;
      if (!["verified", "already_verified"].includes(res.status) ||
          res.verification_channel !== challenge.verification_channel ||
          contactVerified !== true || res.can_sign_in !== true) {
        throw new Error("Verification was not confirmed. Check the code or request a new one.");
      }
      setVerified(true);
      setNotice(res.message);
      setOtp("");
      setChallenge(null);
      setF(prev => ({...prev, password: "", confirm: ""}));
      if (session) {
        refresh();
        navigate("/workspace/overview");
        return;
      }
      const signedIn = await supabase.auth.signInWithPassword({
        email: f.email.trim().toLowerCase(),
        password: f.password,
      });
      if (!signedIn.error && signedIn.data.session) {
        navigate("/workspace/overview");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Invalid verification code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resendCode(overridePhone?: string) {
    if (!challenge || busy) return;
    if (overridePhone !== undefined) {
      const phoneErr = v.phone(overridePhone);
      if (phoneErr) return setError(phoneErr);
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const endpoint = challenge.verification_channel === "sms"
        ? "/api/v1/auth/verify/sms/send"
        : "/api/v1/auth/verify/email/send";
      const res = await postJson<{
        status: string;
        masked_target: string;
        phone_e164?: string | null;
        message: string;
        retry_after_seconds?: number;
      }>(endpoint, {
        ...(challenge.registration_token ? { registration_token: challenge.registration_token } : {}),
        ...(overridePhone ? { phone: overridePhone.trim() } : {}),
      });
      setChallenge((prev) =>
        prev
          ? { ...prev, masked_target: res.masked_target, phone_e164: res.phone_e164 ?? prev.phone_e164, otp_sent: res.status === "sent" }
          : prev,
      );
      if (overridePhone) {
        setF((prev) => ({ ...prev, phone: overridePhone.trim() }));
        setEditingPhone(false);
      }
      setNotice(res.message);
      cooldown.restart(res.retry_after_seconds ?? 60);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not send a new verification code.");
    } finally {
      setBusy(false);
    }
  }

  const heading = verified
    ? "Account verified"
    : step === 2
      ? isGrower
        ? "Verify your mobile number"
        : "Verify your email address"
      : googleOnboarding
        ? "Finish setting up your account"
        : "Create your account";

  const subtitle = verified
    ? "Your role application is queued for administrator approval."
    : step === 2 && challenge
      ? challenge.verification_channel === "sms"
        ? `Enter the 6-digit SMS code sent to ${challenge.masked_target}.`
        : `Enter the 6-digit code sent to ${challenge.masked_target}.`
      : googleOnboarding
        ? "Your Google email is connected. Create your SproutSync password and enter your role details to finish registering."
        : isGrower
          ? "Email & password, farm details, then a quick SMS code to verify your mobile."
          : "Email & password, accreditation details, then a quick email verification code.";

  return (
    <AuthLayout aside={<JoinAside />} wide>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">Join SproutSync</p>
      <h1 className="mt-1 font-display text-[34px] font-semibold tracking-tight text-forest-900">{heading}</h1>
      <p className="mt-1 text-sm text-stone-500">{subtitle}</p>
      <div className="mt-6"><Stepper steps={steps} current={verified ? steps.length : step} /></div>

      {!verified && (
        <form onSubmit={submitRegistration} noValidate className="mt-6 space-y-4">
          {step === 0 && (
            <>
              <RolePicker value={role} onChange={(r) => { setRole(r as StaffRole); setError(""); }} />
              {googleOnboarding && (
                <Callout tone="green" title="Connected with Google">
                  Signed in as <b>{f.email}</b>. Create a password below so you can also sign in with email & password anytime.{" "}
                  <button type="button" onClick={cancelGoogleRegistration} className="font-semibold text-emerald-800 underline">
                    Use a different account
                  </button>
                </Callout>
              )}
              <Field label="Full name" htmlFor="reg-name" error={touched.name ? step1Errors.name : ""}>
                <Input id="reg-name" autoComplete="name" {...field("name")} error={touched.name ? step1Errors.name : ""} required />
              </Field>
              <Field label="Email address" htmlFor="reg-email" error={touched.email ? step1Errors.email : ""}>
                <Input id="reg-email" type="email" autoComplete="email" disabled={googleOnboarding} {...field("email")} error={touched.email ? step1Errors.email : ""} required />
              </Field>
              {(!googleOnboarding || !me?.hasPassword) && (
                <>
                  <Field label={googleOnboarding ? "Create a SproutSync password" : "Password"} htmlFor="reg-password" error={touched.password ? step1Errors.password : ""}>
                    <PasswordInput id="reg-password" autoComplete="new-password" {...field("password")} error={touched.password ? step1Errors.password : ""} />
                    <StrengthMeter value={f.password} />
                  </Field>
                  <Field label="Confirm password" htmlFor="reg-confirm" error={touched.confirm ? step1Errors.confirm : ""}>
                    <PasswordInput id="reg-confirm" autoComplete="new-password" {...field("confirm")} error={touched.confirm ? step1Errors.confirm : ""} />
                  </Field>
                </>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <Badge tone={isGrower ? "green" : "blue"}>{isGrower ? "Grower · Operator (SMS OTP)" : googleOnboarding ? "Quality checker · Evaluator (Google verified)" : "Quality checker · Evaluator (Email OTP)"}</Badge>
              <Field label={isGrower ? "Organization or farm" : "Institution or organization"} htmlFor="reg-org" error={touched.org ? step2Errors.org : ""}>
                <Input id="reg-org" autoComplete="organization" {...field("org")} error={touched.org ? step2Errors.org : ""} required />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Province" htmlFor="reg-province" error={touched.province ? step2Errors.province : ""}>
                  <Select
                    id="reg-province"
                    value={f.province}
                    disabled={locationLocked}
                    onChange={(e) => handleProvinceChange(e.target.value)}
                  >
                    {provinces.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="City / Area"
                  htmlFor="reg-city"
                  error={touched.city ? step2Errors.city : ""}
                >
                  <Select
                    id="reg-city"
                    value={f.city}
                    disabled={locationLocked}
                    onChange={(e) => setF({ ...f, city: e.target.value })}
                  >
                    {provinceCities.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field
                label="Mobile number"
                htmlFor="reg-phone"
                hint={isGrower ? "Used to receive your SMS verification code (e.g. 0917 123 4567)." : "PH mobile number for contact."}
                error={touched.phone ? step2Errors.phone : ""}
              >
                <Input id="reg-phone" type="tel" autoComplete="tel" placeholder="0917 123 4567" {...field("phone")} error={touched.phone ? step2Errors.phone : ""} required />
              </Field>
              <Field
                label={isGrower ? "Controller serial number" : "Accreditation or faculty ID"}
                htmlFor="reg-proof"
                hint={isGrower ? "Format: ESP32-SS-2026-042. Administrator approval is required after verification." : "Your requested role does not grant access until an administrator approves it."}
                error={touched.proof ? step2Errors.proof : ""}
              >
                <Input id="reg-proof" placeholder={isGrower ? "ESP32-SS-2026-042" : "FAC-2026-001"} {...field("proof")} error={touched.proof ? step2Errors.proof : ""} required />
              </Field>
            </>
          )}

          {step === 2 && challenge && (
            <div className="space-y-4 rounded-2xl border border-line bg-white p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                  {challenge.verification_channel === "sms" ? <Smartphone className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-forest-900">
                    {challenge.verification_channel === "sms" ? "6-digit SMS code" : "6-digit Email code"}
                  </p>
                  <p className="text-xs text-stone-500">Sent to <b className="text-forest-900">{challenge.masked_target}</b> · expires in 10 minutes</p>
                </div>
                {challenge.verification_channel === "sms" && !editingPhone && (
                  <button type="button" onClick={() => setEditingPhone(true)} className="text-xs font-semibold text-emerald-700 hover:underline">
                    Edit number
                  </button>
                )}
              </div>

              {challenge.verification_channel === "sms" && editingPhone && (
                <div className="flex flex-col gap-2 rounded-xl bg-canvas p-3 sm:flex-row">
                  <Input
                    type="tel"
                    value={nextPhone}
                    onChange={(e) => setNextPhone(e.target.value)}
                    placeholder="0917 123 4567"
                    aria-label="Updated mobile number"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" loading={busy} onClick={() => resendCode(nextPhone)}>Update & send</Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingPhone(false)}>Cancel</Button>
                  </div>
                </div>
              )}

              <Field label="Enter 6-digit code" htmlFor="reg-otp">
                <OtpInput value={otp} onChange={setOtp} disabled={busy} error={Boolean(error)} />
              </Field>

              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>Didn’t receive it?</span>
                <button
                  type="button"
                  disabled={busy || cooldown.left > 0}
                  onClick={() => resendCode()}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 disabled:text-stone-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {cooldown.left > 0 ? `Resend in ${cooldown.left}s` : "Resend code"}
                </button>
              </div>
            </div>
          )}

          {notice && !error && <Callout tone="green">{notice}</Callout>}
          {error && <Callout tone="red"><span role="alert">{error}</span></Callout>}

          <div className="flex gap-2">
            {step === 1 && <Button variant="outline" disabled={busy} onClick={() => { setStep(0); setError(""); }}>Back</Button>}
            <Button
              type="submit"
              block
              iconRight={step === 2 ? CheckCircle2 : ArrowRight}
              loading={busy}
              disabled={step === 2 && otp.replace(/\D/g, "").length !== 6}
            >
              {step === 0
                ? "Continue"
                : step === 1
                  ? isGrower
                    ? "Send SMS code"
                    : googleOnboarding
                      ? "Complete registration"
                      : "Send email code"
                  : "Verify and continue"}
            </Button>
          </div>
          {step === 0 && !googleOnboarding && (
            <>
              <div className="my-4 flex items-center gap-3 text-[11px] text-stone-500">
                <span className="h-px flex-1 bg-line" />or sign up with<span className="h-px flex-1 bg-line" />
              </div>
              <Button variant="outline" block disabled={busy} onClick={signUpWithGoogle}>
                <GoogleIcon />Sign up with Google
              </Button>
            </>
          )}
        </form>
      )}

      {verified && (
        <div className="mt-6 space-y-4">
          <Callout tone="green" title="Verification complete">{notice}</Callout>
          <Button block onClick={() => navigate(`/login?role=${role}`)}>Continue to sign in</Button>
        </div>
      )}

      {googleOnboarding ? (
        <p className="mt-6 text-center text-sm text-stone-500">
          Wrong Google account?{" "}
          <button type="button" onClick={cancelGoogleRegistration} className="font-semibold text-emerald-700 hover:underline">Sign out and switch</button>
        </p>
      ) : (
        <p className="mt-6 text-center text-sm text-stone-500">
          Already have an account?{" "}
          <button type="button" onClick={() => navigate("/login")} className="font-semibold text-emerald-700 hover:underline">Sign in</button>
        </p>
      )}
    </AuthLayout>
  );
}

export function ForgotPage({ recovery = false }: { recovery?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (recovery && (v.password(password) || password !== confirm)) {
      return setError(v.password(password) || "Passwords do not match.");
    }
    setBusy(true);
    const { error: failure } = recovery
      ? await supabase.auth.updateUser({ password, data: { password_set: true } })
      : await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/reset-password` });
    setBusy(false);
    if (failure) setError(failure.message);
    else setSent(true);
  }

  return (
    <AuthLayout aside={<SignInAside role="operator" />}>
      <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Account recovery</p>
      <h1 className="mt-2 font-display text-[34px] font-semibold text-forest-900">
        {sent ? (recovery ? "Password updated" : "Check your email") : recovery ? "Choose a new password" : "Forgot or set your password?"}
      </h1>
      <p className="mt-2 text-sm text-stone-500">
        {sent
          ? recovery
            ? "Your password is ready. You can now sign in with your email and password."
            : "If this address has an account, you’ll receive a secure link to reset or set a password."
          : "Works for password resets and for Google sign-in accounts that want to add an email password."}
      </p>
      {!sent ? (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {recovery ? (
            <>
              <Field label="New password" htmlFor="reset-pass">
                <PasswordInput id="reset-pass" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              </Field>
              <Field label="Confirm password" htmlFor="reset-confirm">
                <PasswordInput id="reset-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </Field>
            </>
          ) : (
            <Field label="Email address" htmlFor="reset-email">
              <Input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
          )}
          {error && <Callout tone="red"><span role="alert">{error}</span></Callout>}
          <Button type="submit" loading={busy} block>{recovery ? "Update password" : "Send password link"}</Button>
        </form>
      ) : (
        <Button className="mt-6" onClick={() => navigate("/login")}>Back to sign in</Button>
      )}
    </AuthLayout>
  );
}

export function CompleteProfile() {
  const { profile, me, setProfile, refresh, actions, session } = useStore();
  const metadata = session?.user.user_metadata ?? {};
  const names = (profile?.display_name || metadata.full_name || metadata.name || "").trim().split(/\s+/);
  const [first, setFirst] = useState(profile?.first_name || metadata.given_name || names[0] || "");
  const [last, setLast] = useState(profile?.last_name || metadata.family_name || names.slice(1).join(" ") || "");
  const [org, setOrg] = useState(profile?.organization || metadata.organization || "");
  const [phone, setPhone] = useState(profile?.phone || metadata.phone || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsPassword = !me?.hasPassword;

  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    const phoneErr = v.phone(phone);
    if (phoneErr) return setError(phoneErr);
    if (needsPassword && (password || confirm)) {
      const passErr = v.password(password);
      if (passErr) return setError(passErr);
      if (password !== confirm) return setError("The passwords do not match.");
    }
    setBusy(true);
    try {
      if (needsPassword && password) {
        const res = await actions.setPassword(password);
        if (!res.ok) throw new Error(res.error);
      }
      setProfile(await saveProfile({ first_name: first.trim(), last_name: last.trim(), organization: org.trim(), phone: phone.trim() }));
      refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await actions.signOut("user");
    navigate("/login");
  }

  return (
    <AuthLayout aside={<JoinAside />}>
      <h1 className="font-display text-[34px] font-semibold text-forest-900">Complete your profile</h1>
      <p className="mt-2 text-sm text-stone-500">These details identify your work and reports.</p>
      <form onSubmit={save} className="mt-6 space-y-4">
        <Field htmlFor="profile-first" label="First name"><Input id="profile-first" value={first} onChange={(e) => setFirst(e.target.value)} required /></Field>
        <Field htmlFor="profile-last" label="Last name"><Input id="profile-last" value={last} onChange={(e) => setLast(e.target.value)} /></Field>
        <Field htmlFor="profile-org" label="Organization"><Input id="profile-org" value={org} onChange={(e) => setOrg(e.target.value)} /></Field>
        <Field htmlFor="profile-phone" label="Mobile number" hint="PH mobile number, e.g. 0917 123 4567"><Input id="profile-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
        {needsPassword && (
          <div className="space-y-3 rounded-2xl border border-line bg-white p-4">
            <p className="text-xs font-semibold text-forest-900">Set a SproutSync password (optional)</p>
            <p className="text-xs text-stone-500">Create a password now so you can sign in with either email & password or Google anytime.</p>
            <Field htmlFor="profile-pass" label="Password">
              <PasswordInput id="profile-pass" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              {password && <StrengthMeter value={password} />}
            </Field>
            <Field htmlFor="profile-pass-confirm" label="Confirm password">
              <PasswordInput id="profile-pass-confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
          </div>
        )}
        {error && <Callout tone="red">{error}</Callout>}
        <Button type="submit" loading={busy} block>Save profile</Button>
      </form>
      <Button variant="ghost" className="mt-4" onClick={handleSignOut}>Sign out</Button>
    </AuthLayout>
  );
}

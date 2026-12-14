import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound, Lock, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { supabase } from '@shared/supabase';
import { useStore } from '@shared/design/lib/store';
import { navigate } from '@shared/design/lib/hooks';
import { v } from '@shared/design/lib/core';
import { Button, Callout, Field, Input, Logo, OtpInput, PasswordInput } from '@shared/design/components/kit';
import { AuthLayout, SignInAside, StrengthMeter } from '@shared/design/auth/Layout';
import { AuthenticatorSetup } from '@shared/design/workspace/AuthenticatorSetup';

export function AdminSignInPage() {
  const { mfaRequired, adminBootstrap, refresh, actions } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [factorId, setFactorId] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');

  const needsTotpVerify = Boolean(
    mfaRequired || (adminBootstrap && adminBootstrap.mfa_enrolled && adminBootstrap.aal !== 'aal2'),
  );

  useEffect(() => {
    if (!needsTotpVerify) {
      setFactorId('');
      setOtp('');
      return;
    }
    let active = true;
    supabase.auth.mfa.listFactors().then(({ data, error: failure }) => {
      if (!active) return;
      const verified = data?.totp.find((f) => f.status === 'verified');
      if (verified) setFactorId(verified.id);
      else if (failure) setError(failure.message);
    });
    return () => { active = false; };
  }, [needsTotpVerify]);

  const errors = { email: v.email(email), password: password ? '' : 'Enter your administrator password.' };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError('');
    if (!factorId && (errors.email || errors.password)) return;
    setBusy(true);
    try {
      if (factorId) {
        const { error: mfaErr } = await supabase.auth.mfa.challengeAndVerify({
          factorId,
          code: otp.replace(/\D/g, ''),
        });
        if (mfaErr) throw mfaErr;
        await supabase.auth.refreshSession().catch(() => null);
        refresh();
        navigate('/admin/overview');
        return;
      }

      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;

      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.data?.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2') {
        const factors = await supabase.auth.mfa.listFactors();
        const factor = factors.data?.totp.find((f) => f.status === 'verified');
        if (factor) {
          setFactorId(factor.id);
          return;
        }
      }
      refresh();
      navigate('/admin/overview');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in. Check your credentials.');
    } finally {
      setBusy(false);
    }
  }

  async function useAnotherAccount() {
    setBusy(true);
    await actions.signOut('user');
    setFactorId('');
    setOtp('');
    setPassword('');
    setError('');
    setBusy(false);
    navigate('/');
  }

  return (
    <AuthLayout aside={<SignInAside role="admin" />}>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">
        Dedicated Admin Console · Isolated Origin
      </p>
      <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-tight text-forest-900">
        {factorId ? 'Enter authenticator code' : 'Administrator sign-in'}
      </h1>
      <p className="mt-1 text-sm text-stone-500">
        {factorId
          ? 'Open your authenticator app (Google Authenticator, Bitwarden, or Authy) and enter the 6-digit code.'
          : 'Invite-only access authenticated strictly against public.admins with mandatory TOTP 2FA.'}
      </p>

      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-900 text-sprout-300">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <p className="min-w-0 flex-1 text-sm text-stone-600">
          Signing in to <b className="font-semibold text-forest-900">SproutSync Admin Console</b>
        </p>
        {factorId && (
          <button type="button" onClick={useAnotherAccount} className="text-xs font-semibold text-emerald-700">
            Switch account
          </button>
        )}
      </div>

      <form onSubmit={submit} noValidate className="mt-6 space-y-4">
        {factorId ? (
          <Field htmlFor="admin-totp" label="6-digit authenticator code">
            <OtpInput value={otp} onChange={setOtp} disabled={busy} error={Boolean(error)} />
          </Field>
        ) : (
          <>
            <Field htmlFor="admin-email" label="Administrator email" error={touched ? errors.email : ''}>
              <Input
                id="admin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@sproutsync.ph"
                error={touched ? errors.email : ''}
              />
            </Field>
            <Field htmlFor="admin-password" label="Password" error={touched ? errors.password : ''}>
              <PasswordInput
                id="admin-password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={touched ? errors.password : ''}
              />
            </Field>
          </>
        )}

        {error && (
          <Callout tone="red" title="Could not sign in">
            <span role="alert">{error}</span>
          </Callout>
        )}

        <Button
          type="submit"
          block
          loading={busy}
          disabled={factorId ? otp.replace(/\D/g, '').length !== 6 : false}
          iconRight={factorId ? Lock : ArrowRight}
        >
          {factorId ? 'Verify and open console' : 'Continue to Admin Console'}
        </Button>
      </form>
    </AuthLayout>
  );
}

export function AdminMandatoryMfaGate() {
  const { adminBootstrap, refresh, actions } = useStore();
  return (
    <AuthLayout aside={<SignInAside role="admin" />}>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-700">
        Mandatory security step · AAL2 required
      </p>
      <h1 className="mt-1 font-display text-[32px] font-semibold leading-tight text-forest-900">
        Set up your authenticator app
      </h1>
      <p className="mt-2 text-sm text-stone-500">
        Signed in as <b className="text-forest-900">{adminBootstrap?.email}</b>. Every SproutSync administrator must enroll a TOTP authenticator factor before opening the Admin Console.
      </p>
      <div className="mt-6 rounded-3xl border border-line bg-white p-5">
        <AuthenticatorSetup
          onVerified={async () => {
            await supabase.auth.refreshSession().catch(() => null);
            refresh();
            navigate('/admin/overview');
          }}
        />
        <p className="text-xs text-stone-500">
          Use Google Authenticator, Bitwarden, 1Password, or Authy to scan the QR code and confirm the 6-digit code.
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        icon={LogOut}
        className="mt-4"
        onClick={async () => {
          await actions.signOut('user');
          navigate('/');
        }}
      >
        Sign out
      </Button>
    </AuthLayout>
  );
}

export function AdminAcceptInvitePage() {
  const { refresh } = useStore();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const passErr = v.password(password);
    if (passErr) return setError(passErr);
    if (password !== confirm) return setError('The passwords do not match.');
    setBusy(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;
      setDone(true);
      await supabase.auth.refreshSession().catch(() => null);
      refresh();
      navigate('/admin/overview');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not set administrator password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout aside={<SignInAside role="admin" />}>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">
        Administrator Invitation
      </p>
      <h1 className="mt-1 font-display text-[32px] font-semibold text-forest-900">
        {done ? 'Password saved' : 'Activate your admin account'}
      </h1>
      <p className="mt-2 text-sm text-stone-500">
        Choose a strong password for your administrator account. Next, you’ll enroll your TOTP authenticator app.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="New administrator password" htmlFor="inv-pass">
          <PasswordInput id="inv-pass" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <StrengthMeter value={password} />
        </Field>
        <Field label="Confirm password" htmlFor="inv-pass2">
          <PasswordInput id="inv-pass2" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </Field>
        {error && <Callout tone="red">{error}</Callout>}
        <Button type="submit" block loading={busy} icon={KeyRound}>
          Save password & continue to 2FA
        </Button>
      </form>
    </AuthLayout>
  );
}

export function AdminAccessDeniedBarrier() {
  const { actions } = useStore();
  const publicUrl = (import.meta.env.VITE_PUBLIC_WEB_URL ?? 'http://localhost:5173').trim();
  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-6">
      <section className="max-w-md rounded-[28px] border border-line bg-white p-8 text-center">
        <Logo className="justify-center" />
        <ShieldAlert className="mx-auto mt-6 h-10 w-10 text-amber-600" />
        <h1 className="mt-4 text-xl font-bold text-forest-900">Administrator access required</h1>
        <p className="mt-2 text-sm text-stone-500">
          This account is not listed in the dedicated administrators table (<code>public.admins</code>). Growers and evaluators use the main SproutSync web app.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            variant="outline"
            icon={LogOut}
            onClick={async () => {
              await actions.signOut('user');
              navigate('/');
            }}
          >
            Sign out
          </Button>
          {publicUrl && (
            <a
              href={publicUrl}
              className="inline-flex h-11 items-center justify-center rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Open main SproutSync site
            </a>
          )}
        </div>
      </section>
    </main>
  );
}

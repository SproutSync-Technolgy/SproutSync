import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, KeyRound, Lock, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { supabase } from '@shared/supabase';
import { useStore } from '@shared/design/lib/store';
import { navigate } from '@shared/design/lib/hooks';
import { v } from '@shared/design/lib/core';
import { Button, Callout, Field, Input, Logo, OtpInput, PasswordInput } from '@shared/design/components/kit';
import { StrengthMeter } from '@shared/design/auth/Layout';
import { AuthenticatorSetup } from '@shared/design/workspace/AuthenticatorSetup';

/**
 * Dedicated Security Console auth shell for SproutSync Admin.
 * Deliberately visually distinct from the public Grower/Evaluator app:
 * centered elevated card on a deep-forest operations canvas with zero public nav links.
 */
function AdminAuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#081A13] px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-forest-900 sm:py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: 'radial-gradient(#D4F27A 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />

      <div className="relative z-10 mb-6 flex flex-col items-center gap-2">
        <Logo size={40} light subtitle="Admin Console" />
      </div>

      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative z-10 w-full max-w-[440px] rounded-[28px] border border-white/10 bg-white p-7 shadow-[0_32px_70px_-24px_rgba(0,0,0,0.65)] sm:p-8"
      >
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-forest-900 text-balance sm:text-[30px]">
          {title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-stone-500">{subtitle}</p>

        <div className="mt-6">{children}</div>
        {footer && <div className="mt-5 border-t border-line pt-4">{footer}</div>}
      </motion.section>

      <p className="relative z-10 mt-6 text-center text-[11px] font-medium text-forest-300/80">
        SproutSync Admin Console
      </p>
    </main>
  );
}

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

  async function verifyTotpCode(rawCode: string) {
    const clean = rawCode.replace(/\D/g, '');
    if (!factorId || clean.length !== 6 || busy) return;
    setError('');
    setBusy(true);
    try {
      const { error: mfaErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: clean,
      });
      if (mfaErr) throw mfaErr;
      await supabase.auth.refreshSession().catch(() => null);
      setFactorId('');
      setOtp('');
      refresh();
      navigate('/admin/overview');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Invalid authenticator code. Try the current 6-digit code.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError('');
    if (factorId) {
      await verifyTotpCode(otp);
      return;
    }
    if (errors.email || errors.password) return;
    setBusy(true);
    try {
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
    <AdminAuthShell
      title={factorId ? 'Enter authenticator code' : 'Administrator sign in'}
      subtitle={
        factorId
          ? 'Open Google Authenticator, Bitwarden, or Authy and enter the 6-digit code for SproutSync.'
          : 'Invite-only access protected with mandatory two-factor authentication.'
      }
      footer={
        factorId ? (
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span className="truncate font-medium text-forest-900">{adminBootstrap?.email || email}</span>
            <button type="button" onClick={useAnotherAccount} className="shrink-0 font-semibold text-emerald-700 hover:underline">
              Switch account
            </button>
          </div>
        ) : (
          <p className="text-center text-xs text-stone-500">
            Growers and quality evaluators sign in on the main SproutSync portal.
          </p>
        )
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {factorId ? (
          <Field htmlFor="admin-totp" label="6-digit authenticator code">
            <OtpInput
              value={otp}
              onChange={setOtp}
              onComplete={(code) => void verifyTotpCode(code)}
              disabled={busy}
              error={Boolean(error)}
            />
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
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="admin-password" className="text-xs font-semibold text-forest-900">Password</label>
                <button
                  type="button"
                  onClick={() => navigate('/forgot')}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <PasswordInput
                id="admin-password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={touched ? errors.password : ''}
              />
              {touched && errors.password && <p className="mt-1 text-xs font-medium text-red-600">{errors.password}</p>}
            </div>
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
          className="h-12"
        >
          {factorId ? 'Verify and open console' : 'Continue to Admin Console'}
        </Button>
      </form>
    </AdminAuthShell>
  );
}

export function AdminMandatoryMfaGate() {
  const { adminBootstrap, refresh, actions } = useStore();
  return (
    <AdminAuthShell
      title="Set up your authenticator app"
      subtitle={`Signed in as ${adminBootstrap?.email ?? 'administrator'}. Link an authenticator app once before opening the Admin Console.`}
      footer={
        <div className="flex items-center justify-between">
          <span className="text-xs text-stone-500">Google Authenticator, Bitwarden, or Authy</span>
          <Button
            variant="ghost"
            size="xs"
            icon={LogOut}
            onClick={async () => {
              await actions.signOut('user');
              navigate('/');
            }}
          >
            Sign out
          </Button>
        </div>
      }
    >
      <div className="rounded-2xl border border-line bg-canvas/60 p-4">
        <AuthenticatorSetup
          onVerified={async () => {
            await supabase.auth.refreshSession().catch(() => null);
            refresh();
            navigate('/admin/overview');
          }}
        />
      </div>
    </AdminAuthShell>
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
      const { error: updateErr } = await supabase.auth.updateUser({ password, data: { password_set: true } });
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
    <AdminAuthShell
      title={done ? 'Password saved' : 'Activate your admin account'}
      subtitle="Choose a strong password for your administrator account. Next, you’ll link your authenticator app."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="New administrator password" htmlFor="inv-pass">
          <PasswordInput id="inv-pass" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <StrengthMeter value={password} />
        </Field>
        <Field label="Confirm password" htmlFor="inv-pass2">
          <PasswordInput id="inv-pass2" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </Field>
        {error && <Callout tone="red">{error}</Callout>}
        <Button type="submit" block loading={busy} icon={KeyRound} className="h-12">
          Save password &amp; continue to 2FA
        </Button>
      </form>
    </AdminAuthShell>
  );
}

export function AdminForgotPasswordPage({ recovery = false }: { recovery?: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!recovery) {
      const emailErr = v.email(email);
      if (emailErr) return setError(emailErr);
    } else {
      const passErr = v.password(password);
      if (passErr) return setError(passErr);
      if (password !== confirm) return setError('The passwords do not match.');
    }
    setBusy(true);
    try {
      const { error: failure } = recovery
        ? await supabase.auth.updateUser({ password, data: { password_set: true } })
        : await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${location.origin}/reset-password`,
          });
      if (failure) throw failure;
      setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not process password recovery.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminAuthShell
      title={sent ? (recovery ? 'Password updated' : 'Check your email') : recovery ? 'Choose a new password' : 'Reset admin password'}
      subtitle={
        sent
          ? recovery
            ? 'Your new administrator password is active. Sign in with your authenticator code to open the console.'
            : 'If this email belongs to an administrator, a recovery link is on its way.'
          : recovery
            ? 'Set a strong password for your SproutSync administrator account.'
            : 'Enter your administrator email and we will send a secure password reset link.'
      }
      footer={
        <p className="text-center text-xs text-stone-500">
          <button type="button" onClick={() => navigate('/')} className="font-semibold text-emerald-700 hover:underline">
            Back to administrator sign in
          </button>
        </p>
      }
    >
      {!sent ? (
        <form onSubmit={submit} noValidate className="space-y-4">
          {recovery ? (
            <>
              <Field label="New administrator password" htmlFor="admin-reset-pass">
                <PasswordInput
                  id="admin-reset-pass"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
                <StrengthMeter value={password} />
              </Field>
              <Field label="Confirm password" htmlFor="admin-reset-confirm">
                <PasswordInput
                  id="admin-reset-confirm"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                />
              </Field>
            </>
          ) : (
            <Field label="Administrator email" htmlFor="admin-forgot-email">
              <Input
                id="admin-forgot-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@sproutsync.ph"
                required
              />
            </Field>
          )}
          {error && (
            <Callout tone="red">
              <span role="alert">{error}</span>
            </Callout>
          )}
          <Button type="submit" block loading={busy} icon={KeyRound} className="h-12">
            {recovery ? 'Save new password' : 'Send reset link'}
          </Button>
        </form>
      ) : (
        <Button block onClick={() => navigate('/')} className="h-12">
          Continue to sign in
        </Button>
      )}
    </AdminAuthShell>
  );
}

export function AdminAccessDeniedBarrier() {
  const { actions } = useStore();
  const publicUrl = (import.meta.env.VITE_PUBLIC_WEB_URL ?? (import.meta.env.PROD ? 'https://sprout-sync-home.vercel.app' : 'http://localhost:5173')).trim();
  return (
    <AdminAuthShell
      title="Administrator access required"
      subtitle="This account does not have administrator permissions. Growers and quality evaluators use the main SproutSync web app."
    >
      <div className="flex flex-col items-center rounded-2xl bg-amber-50/70 p-4 text-center ring-1 ring-amber-500/20">
        <ShieldAlert className="h-8 w-8 text-amber-600" />
        <p className="mt-2 text-xs text-amber-900">
          Need administrator access? Ask an existing superadmin to send you an invite from the Admin Console.
        </p>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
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
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800"
          >
            <ShieldCheck className="h-4 w-4" />
            Open main SproutSync site
          </a>
        )}
      </div>
    </AdminAuthShell>
  );
}

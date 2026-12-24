import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { supabase } from "../../supabase";
import { Button, Callout, Field, Modal, OtpInput, useToast } from "../components/kit";

type Setup = { id: string; qr: string; secret: string };

export function AuthenticatorSetup({ onVerified }: { onVerified?: () => void } = {}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    let active = true;
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (active && !error) setEnabled(data.nextLevel === "aal2");
    });
    return () => { active = false; };
  }, []);

  async function begin() {
    if (busy || enabled !== false) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp", issuer: "SproutSync",
      });
      if (error) throw error;
      setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch {
      setError("Could not start authenticator setup. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!setup || busy) return;
    const factorId = setup.id;
    setSetup(null);
    setCode("");
    setError("");
    setBusy(true);
    try {
      const {error} = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
    } catch {
      setError("Setup was interrupted. Check your security settings before starting again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(overrideCode?: string) {
    const clean = (overrideCode ?? code).replace(/\D/g, "");
    if (!setup || busy || !/^\d{6}$/.test(clean)) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({factorId:setup.id, code: clean});
      if (error) throw error;
      setSetup(null);
      setCode("");
      setError("");
      setEnabled(true);
      toast({title:"Authenticator verified",description:"Use your authenticator when you sign in."});
      onVerified?.();
    } catch {
      setError("Could not verify this code. Check your connection and use a fresh six-digit code.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mb-4 space-y-2">
    {enabled === true ? <Callout tone="green" title="Authenticator enabled">Use your authenticator app when signing in.</Callout> :
      enabled === false ? <Button icon={KeyRound} size="sm" variant="outline" onClick={begin} loading={busy}>Set up an authenticator</Button> :
      <p className="text-sm text-stone-600">Authenticator status unavailable</p>}
    {!setup && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <Modal open={!!setup} onClose={cancel} title="Secure your sign-in" icon={ShieldCheck}>
      {setup && <form autoComplete="off" className="space-y-4" onSubmit={event=>{event.preventDefault();void verify();}}>
        <p className="text-sm text-stone-600">1. Scan this QR code in Google Authenticator, Bitwarden, or Authy.</p>
        <div className="mx-auto w-fit rounded-2xl border border-line bg-white p-3">
          <img className="h-44 w-44" src={setup.qr} alt="Scan this code with your authenticator"/>
        </div>
        <details className="rounded-xl border border-line bg-canvas/60 px-3 py-2 text-xs text-stone-600">
          <summary className="cursor-pointer font-semibold text-forest-900">Can’t scan? Enter setup key manually</summary>
          <div className="mt-2 flex items-center justify-between gap-2">
            <code className="break-all font-mono text-[11px] text-forest-900">{setup.secret}</code>
            <Button
              size="xs"
              variant="outline"
              icon={copied ? Check : Copy}
              onClick={() => {
                navigator.clipboard?.writeText(setup.secret).catch(() => null);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </details>
        <Field label="2. Enter the 6-digit code from your app" htmlFor="enrollment-code">
          <OtpInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} error={Boolean(error)} />
        </Field>
        {error && <Callout tone="red"><span role="alert">{error}</span></Callout>}
        <Button type="submit" block loading={busy} disabled={code.replace(/\D/g, "").length !== 6}>Verify authenticator</Button>
      </form>}
    </Modal>
  </div>;
}

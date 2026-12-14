import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { supabase } from "../../supabase";
import { Button, Callout, Field, Input, Modal, useToast } from "../components/kit";

type Setup = { id: string; qr: string; secret: string };

export function AuthenticatorSetup({ onVerified }: { onVerified?: () => void } = {}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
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

  async function verify() {
    if (!setup || busy || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({factorId:setup.id, code});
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
        <p className="text-sm">Scan with your authenticator app. Keep access to that app. If you lose it, you’ll need administrator help to recover your account.</p>
        <img className="mx-auto h-44 w-44" src={setup.qr} alt="Scan this code with your authenticator"/>
        <details className="text-sm"><summary>Enter a setup key instead</summary><code className="break-all">{setup.secret}</code></details>
        <Field label="Six-digit code" htmlFor="enrollment-code">
          <Input id="enrollment-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))}/>
        </Field>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" block loading={busy} disabled={code.length!==6}>Verify authenticator</Button>
      </form>}
    </Modal>
  </div>;
}

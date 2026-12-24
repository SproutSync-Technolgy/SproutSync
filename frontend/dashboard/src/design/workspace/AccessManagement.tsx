import { useEffect, useState, type FormEvent } from "react";
import { Cpu, ShieldCheck, UserPlus, X } from "lucide-react";
import { supabase } from "../../supabase";
import { assignEvaluator, fetchOperatorEvaluators, grantDeviceSerial, type EvaluatorSummary } from "../../data/workspace";
import { useStore } from "../lib/store";
import { Badge, Button, Callout, Card, CardHeader, Field, Input, Select, useConfirm, useToast } from "../components/kit";

export function AccessManagement(){
  const {me,db,raw,refresh,actions}=useStore();
  const confirm=useConfirm();
  const toast=useToast();
  const [email,setEmail]=useState("");
  const [evalOperator,setEvalOperator]=useState("");
  const [deviceOperator,setDeviceOperator]=useState("");
  const [evaluator,setEvaluator]=useState("");
  const [rows,setRows]=useState<EvaluatorSummary[]>([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [serial,setSerial]=useState("");
  const [name,setName]=useState("");
  const admin=me?.role==="admin";
  async function load(){if(me?.role!=="operator")return;try{setRows(await fetchOperatorEvaluators());}catch(e){setError(e instanceof Error?e.message:"Could not load evaluator access.");}}
  useEffect(()=>{void load();},[me?.id]);
  async function grant(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");
    try{
      if(admin) await assignEvaluator(Number(evaluator),Number(evalOperator));
      else { const {error}=await supabase.rpc("grant_evaluator_access",{target_email:email.trim().toLowerCase()}); if(error)throw error; }
      setEmail("");setEvaluator("");await load();refresh();
      toast({title:"Evaluator access saved",description:"The server checks the evaluator’s active role on each request."});
    }catch(e){setError(e instanceof Error?e.message:(e as {message?:string})?.message??"Could not save access.");}
    finally{setBusy(false);}
  }
  async function remove(evaluatorId:string,label:string,ownerId?:string){
    if(!await confirm({title:"Revoke access for "+label+"?",description:"They will lose access to this grower's records. Unfinished checks return to the queue. Completed assessments are retained.",confirmLabel:"Revoke access",tone:"danger"})) return;
    setBusy(true);setError("");
    try{
      const r=await actions.revokeEvaluator(evaluatorId,ownerId ?? evalOperator);
      if(!r.ok){setError(r.error);return;}
      await load();refresh();toast({title:"Access revoked"});
    }finally{setBusy(false);}
  }
  async function device(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");
    try{
      await grantDeviceSerial({operator_id:Number(deviceOperator),serial_number:serial.trim(),name:name.trim()});
      refresh();
      toast({title:"Device assigned",description:"The chamber must report a real packet before it is shown as connected."});
      setSerial("");setName("");
    }catch(e){setError(e instanceof Error?e.message:"Could not assign device.");}
    finally{setBusy(false);}
  }
  if(!me||!['operator','admin'].includes(me.role))return null;
  const activeGrowers = db.users.filter(u=>u.role==="operator"&&u.status==="active");
  const activeEvaluators = db.users.filter(u=>u.role==="evaluator"&&u.status==="active");
  const adminGrants = admin ? raw.access.map((g) => {
    const owner = db.users.find((u) => u.id === String(g.owner_id));
    const ev = db.users.find((u) => u.email.toLowerCase() === (g.evaluator_email ?? "").toLowerCase());
    return {
      key: `${g.id}`,
      ownerId: String(g.owner_id ?? ""),
      ownerName: owner ? (owner.org || owner.name) : `Grower ${g.owner_id ?? ""}`,
      evaluatorId: ev?.id ?? "",
      evaluatorName: ev?.name ?? g.evaluator_email,
      evaluatorEmail: g.evaluator_email,
    };
  }) : [];

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader icon={ShieldCheck} title="Evaluator access" description={admin?"Connect an active evaluator to a specific grower’s records and review current grants.":"Give a named evaluator access to your workspace. Quality assessments remain independent."}/>
        <form onSubmit={grant} className="space-y-4">
          {admin ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="access-grower" label="Grower">
                <Select id="access-grower" value={evalOperator} onChange={e=>setEvalOperator(e.target.value)} required>
                  <option value="">Choose a grower</option>
                  {activeGrowers.map(u=><option key={u.id} value={u.id}>{[u.name, u.org].filter(Boolean).join(" · ")}</option>)}
                </Select>
              </Field>
              <Field htmlFor="access-evaluator" label="Evaluator">
                <Select id="access-evaluator" value={evaluator} onChange={e=>setEvaluator(e.target.value)} required>
                  <option value="">Choose an evaluator</option>
                  {activeEvaluators.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              </Field>
            </div>
          ) : (
            <Field label="Evaluator email" htmlFor="access-email"><Input id="access-email" type="email" autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)} required/></Field>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" icon={UserPlus} loading={busy}>Grant evaluator access</Button>
            {admin && evaluator && evalOperator && (
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>remove(evaluator,db.users.find(u=>u.id===evaluator)?.name??"this evaluator",evalOperator)}>Revoke selected access</Button>
            )}
          </div>
        </form>
        {error&&<Callout className="mt-4" tone="red"><span>{error}</span></Callout>}
        {admin && adminGrants.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-2.5 text-xs font-semibold text-stone-500">Current evaluator grants ({adminGrants.length})</p>
            <ul className="divide-y divide-line rounded-2xl border border-line bg-canvas/40">
              {adminGrants.map((g) => (
                <li key={g.key} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-forest-900">{g.evaluatorName} <span className="font-normal text-stone-500">→</span> {g.ownerName}</p>
                    <p className="truncate text-[11px] text-stone-500">{g.evaluatorEmail}</p>
                  </div>
                  {g.evaluatorId && g.ownerId && (
                    <Button type="button" size="xs" variant="outline" icon={X} disabled={busy} onClick={() => remove(g.evaluatorId, g.evaluatorName, g.ownerId)}>Revoke</Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!admin&&<ul className="mt-4 divide-y divide-line">{rows.map(row=><li key={row.id} className="py-3"><p className="text-sm font-semibold text-forest-900">{row.display_name}</p><p className="text-xs text-stone-500">{row.email} · {row.is_active?"Active evaluator":"Inactive account"}</p><Button size="sm" variant="outline" disabled={busy} onClick={()=>remove(String(row.id),row.display_name)}>Revoke access</Button></li>)}</ul>}
      </Card>
      {admin&&(
        <Card>
          <CardHeader icon={Cpu} title="Assign a controller" description="A serial grant assigns ownership; it does not establish a live connection."/>
          <form onSubmit={device} className="space-y-4">
            <Field htmlFor="device-grower" label="Grower">
              <Select id="device-grower" value={deviceOperator} onChange={e=>setDeviceOperator(e.target.value)} required>
                <option value="">Choose a grower</option>
                {activeGrowers.map(u=><option key={u.id} value={u.id}>{[u.name, u.org].filter(Boolean).join(" · ")}</option>)}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="device-serial" label="Controller serial"><Input id="device-serial" value={serial} onChange={e=>setSerial(e.target.value)} required maxLength={64} placeholder="e.g. ESP32-SS-01"/></Field>
              <Field htmlFor="device-name" label="Chamber name"><Input id="device-name" value={name} onChange={e=>setName(e.target.value)} required maxLength={120} placeholder="e.g. North Chamber 1"/></Field>
            </div>
            <Button type="submit" size="sm" icon={Cpu} loading={busy}>Assign controller</Button>
          </form>
          {db.chambers.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2.5 text-xs font-semibold text-stone-500">Assigned controllers ({db.chambers.length})</p>
              <ul className="divide-y divide-line rounded-2xl border border-line bg-canvas/40">
                {db.chambers.map((c) => {
                  const owner = db.users.find((u) => u.id === c.operatorId);
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-forest-900">{c.name}</p>
                        <p className="truncate text-[11px] text-stone-500">{owner ? (owner.org || owner.name) : "Unassigned"}</p>
                      </div>
                      <Badge tone="gray">{c.esp32Serial}</Badge>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

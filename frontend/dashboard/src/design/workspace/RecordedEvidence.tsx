import { ClipboardCheck } from "lucide-react";
import { useStore } from "../lib/store";
import { Badge, Card, CardHeader } from "../components/kit";
export function RecordedEvidence(){
  const {raw}=useStore();const rows=raw.evidence.filter(row=>!(row as typeof row & {is_demo?:boolean}).is_demo);
  if(!rows.length)return null;
  return <Card><CardHeader icon={ClipboardCheck} title="Recorded evidence" description="Saved evidence is shown separately from the planned acceptance checklist."/><ul className="divide-y divide-line">{rows.map(row=><li key={row.id} className="py-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-bold text-forest-900">{row.title}</h3><Badge tone={row.result==='passed'?'green':row.result==='failed'?'red':'amber'}>{row.result}</Badge></div><p className="mt-1 text-xs text-stone-500">{row.category} · {new Date(row.recorded_at).toLocaleString()}</p><p className="mt-2 whitespace-pre-wrap text-sm text-stone-600">{row.notes}</p></li>)}</ul></Card>;
}

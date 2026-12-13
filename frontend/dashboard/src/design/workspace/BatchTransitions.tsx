import { useState } from "react";
import { Sprout } from "lucide-react";
import { useStore } from "../lib/store";
import { Button, useConfirm, useToast } from "../components/kit";
export function BeginGrowingButton({batchId,block}:{batchId:string;block?:boolean}){
  const {actions}=useStore();const confirm=useConfirm();const toast=useToast();const [busy,setBusy]=useState(false);
  return <Button variant="outline" icon={Sprout} block={block} loading={busy} onClick={async()=>{if(!await confirm({title:"Record growing started?",description:"Confirm that soaking is finished and this batch is growing on its assigned tray. This records the stage without sending an equipment command.",confirmLabel:"Begin growing",icon:Sprout}))return;setBusy(true);const r=await actions.beginGrowing(batchId);setBusy(false);if(r.ok)toast({title:"Growing stage recorded"});}}>Begin growing</Button>;
}
export function MarkReadyButton({batchId,block}:{batchId:string;block?:boolean}){
  const {actions}=useStore();const confirm=useConfirm();const toast=useToast();const [busy,setBusy]=useState(false);
  return <Button variant="outline" icon={Sprout} block={block} loading={busy} onClick={async()=>{if(!await confirm({title:"Record this batch ready to harvest?",description:"Check the sprouts before recording readiness. A growing-time estimate alone is not a quality or food-safety assessment.",confirmLabel:"Mark ready"}))return;setBusy(true);const r=await actions.markReady(batchId);setBusy(false);if(r.ok)toast({title:"Harvest readiness recorded"});}}>Ready to harvest</Button>;
}

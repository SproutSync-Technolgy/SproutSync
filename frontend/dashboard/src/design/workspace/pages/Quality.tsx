import { useEffect, useState } from "react";
import { AlertTriangle, BadgeCheck, ClipboardCheck, Hand, Hourglass, Lightbulb, Microscope, Store } from "lucide-react";
import { CRITERIA_SHORT, EVAL_STATUS, RATING_CRITERIA, batchProgress, criteriaAvg, fmtDate, fmtDateTime, timeAgo, type Batch, type Evaluation } from "../../lib/core";
import { useSearchParam } from "../../lib/hooks";
import { operatorRating, profileById, useStore, userById } from "../../lib/store";
import { Avatar, Badge, Button, Callout, Card, CardHeader, EmptyState, PHOTOS, PageHeader, Pipeline, Progress, SproutRating, Tabs, cn } from "../../components/kit";
import { useWorkspace } from "../Workspace";
import { RequestEvalModal } from "../parts";
const TIPS: Record<string, string> = {
    "Appearance & color": "Keep the chamber dark and the rinse water clean to avoid browning.",
    "Length & uniformity": "Spread seeds evenly and keep the tray level so every row gets the same water.",
    "Freshness & odor": "Harvest on time and keep the clean-water tank cool and topped up.",
    "Texture & crispness": "Let the tray drain well after the last rinse and keep sprouts cool after harvest.",
};
/** Overall rating, the four criteria (1–5), their average, the evaluator's comments and any discrepancy note. */
export function EvaluationScores({ e }: {
    e: Evaluation;
}) {
    const { db } = useStore();
    const avg = criteriaAvg(e);
    return (<div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-blue-50 to-white p-4 ring-1 ring-blue-100">
        <div><p className="text-[11px] font-semibold text-stone-500">Overall rating</p><SproutRating value={e.rating ?? null} size={18} className="mt-0.5"/></div>
        <div className="text-right"><p className="text-[11px] font-semibold text-stone-500">Average of the 4 qualities</p><p className="tabular text-lg font-bold text-forest-900">{avg?.toFixed(1) ?? "—"} <span className="text-xs font-medium text-stone-500">/ 5</span></p></div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {RATING_CRITERIA.map((c) => {
            const s = e.criteria?.[c];
            return (<div key={c} className="rounded-xl bg-white px-3 py-2.5 ring-1 ring-line">
              <div className="flex items-center justify-between gap-2 text-xs"><span className="text-stone-600">{CRITERIA_SHORT[c]}</span><b className="tabular text-forest-900">{s ?? "—"}/5</b></div>
              <Progress value={((s ?? 0) / 5) * 100} size="sm" tone={s !== undefined && s <= 3 ? "amber" : "green"} className="mt-1.5"/>
            </div>);
        })}
      </div>
      {e.observations && (<figure className="rounded-2xl bg-canvas p-3.5">
          <blockquote className="text-sm leading-relaxed text-stone-700">“{e.observations}”</blockquote>
          <figcaption className="mt-1 text-[11px] text-stone-500">— {userById(db, e.evaluatorId)?.name ?? "Evaluator"}{e.photoAttached ? " · photo on file" : ""}</figcaption>
        </figure>)}
      {e.discrepancy && <Callout tone="amber" icon={AlertTriangle} title="Didn't match the grower's record">{e.discrepancy}</Callout>}
    </div>);
}
/** Queued → Claimed → Rated, with the time each step happened. */
export function EvalTrack({ e }: {
    e: Evaluation;
}) {
    const idx = e.status === "pending" ? 0 : e.status === "in_progress" ? 1 : 2;
    const steps: [
        string,
        string | undefined
    ][] = [["Queued", e.requestedAt], ["Claimed", e.claimedAt], ["Rated", e.completedAt]];
    return (<ol className="grid grid-cols-3 gap-1.5" aria-label="Quality check progress">
      {steps.map(([label, at], i) => (<li key={label} aria-current={i === idx ? "step" : undefined}>
          <span className={cn("block h-1.5 rounded-full", i <= idx ? "bg-emerald-500" : "bg-forest-900/[0.07]")}/>
          <span className={cn("mt-1.5 block text-[11px] font-bold", i <= idx ? "text-emerald-700" : "text-stone-500")}>{label}</span>
          <span className="block truncate text-[10px] text-stone-500">{i <= idx ? (at ? fmtDateTime(at) : "Done") : i === idx + 1 ? "Next" : "Later"}</span>
        </li>))}
    </ol>);
}
/** /workspace/evaluations for growers: every check on their batches and how they're doing per quality. */
export function MyEvaluationsPage() {
    const { guide, go } = useWorkspace();
    const { db, me } = useStore();
    const focus = useSearchParam("id");
    const [tab, setTab] = useState<"all" | "rated" | "open">("all");
    const [ask, setAsk] = useState<Batch | null>(null);
    useEffect(() => {
        if (!focus)
            return;
        setTab("all");
        const t = setTimeout(() => document.getElementById(`ev-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
        return () => clearTimeout(t);
    }, [focus]);
    if (!me)
        return null;
    const mine = db.evaluations.filter((e) => e.operatorId === me.id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    const rated = mine.filter((e) => e.status === "completed");
    const open = mine.filter((e) => e.status !== "completed");
    const rating = operatorRating(db, me.id);
    const crit = RATING_CRITERIA.map((c) => {
        const vals = rated.map((e) => e.criteria?.[c]).filter((x): x is number => typeof x === "number");
        return { c, avg: vals.length ? Math.round((vals.reduce((a, x) => a + x, 0) / vals.length) * 10) / 10 : null };
    });
    const scored = crit.filter((x) => x.avg !== null).sort((a, b) => b.avg! - a.avg!);
    const best = scored[0], weakest = scored.length > 1 ? scored[scored.length - 1] : undefined;
    const weekAgo = Date.now() - 7 * 864e5;
    const eligible = db.batches
        .filter((b) => b.operatorId === me.id && !b.evaluation && (b.harvest ? new Date(b.harvest.at).getTime() > weekAgo : batchProgress(b, profileById(db, b.profileId)).stage === "ready" && !["cancelled", "failed"].includes(b.stage)))
        .sort((a, b) => (b.harvest?.at ?? b.startAt).localeCompare(a.harvest?.at ?? a.startAt));
    const list = tab === "rated" ? rated : tab === "open" ? open : mine;
    return (<div className="space-y-6">
      <PageHeader title="My evaluations" guide={guide} description="Every quality check on your batches: who checked it, the four scores and their notes. Your store shows the average rating to buyers." actions={<Button variant="outline" icon={Store} onClick={() => go("listing")}>See my store</Button>}/>
      <Pipeline steps={[
            { label: "Queued", value: open.filter((e) => e.status === "pending").length, hint: "Waiting for an evaluator", icon: Hourglass, tone: "amber", onClick: () => setTab("open") },
            { label: "Claimed", value: open.filter((e) => e.status === "in_progress").length, hint: "Sample being checked", icon: Microscope, tone: "blue", onClick: () => setTab("open") },
            { label: "Rated", value: rated.length, hint: rated[0]?.completedAt ? `Latest ${timeAgo(rated[0].completedAt)}` : "None yet", icon: BadgeCheck, tone: "green", onClick: () => setTab("rated") },
            { label: "On your store", value: rating.avg ? `${rating.avg.toFixed(1)} / 5` : "Not rated", hint: `${rating.count} check${rating.count === 1 ? "" : "s"} · buyers see this`, icon: Store, tone: "violet", onClick: () => go("listing"), info: "Your store shows the average of every published rating. Each new rating updates it straight away." },
        ]}/>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader icon={ClipboardCheck} tone="blue" title="Your scores per quality" description={rated.length ? `Average of ${rated.length} published check${rated.length === 1 ? "" : "s"}, each scored 1 to 5` : "Shows after your first published check"}/>
          <div className="grid gap-3 sm:grid-cols-2">
            {crit.map(({ c, avg }) => (<div key={c} className="rounded-2xl bg-white p-3.5 ring-1 ring-line">
                <div className="flex items-baseline justify-between gap-2"><p className="text-sm font-semibold text-forest-900">{CRITERIA_SHORT[c]}</p><p className="tabular text-lg font-bold text-forest-900">{avg?.toFixed(1) ?? "—"}<span className="text-xs font-medium text-stone-500"> / 5</span></p></div>
                <Progress value={((avg ?? 0) / 5) * 100} tone={avg !== null && avg < 4 ? "amber" : "green"} className="mt-2"/>
              </div>))}
          </div>
          {best && weakest && weakest.avg! < best.avg! && (<Callout tone="green" icon={Lightbulb} className="mt-4" title={`Strongest: ${CRITERIA_SHORT[best.c]} · Work on: ${CRITERIA_SHORT[weakest.c]}`}>{TIPS[weakest.c]}</Callout>)}
        </Card>
        <Card>
          <CardHeader icon={Hand} title="Ready for a check" description="Recent harvests without a quality check"/>
          {eligible.length ? (<ul className="space-y-2">
              {eligible.slice(0, 4).map((b) => (<li key={b.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                  <img src={PHOTOS[b.photo]} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover"/>
                  <button onClick={() => go(`batches/${b.id}`)} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-semibold text-forest-900 hover:text-emerald-700">Batch {b.id} · Tray {b.tray}</span><span className="block truncate text-xs text-stone-500">{b.harvest ? `Harvested ${fmtDate(b.harvest.at)} · ${b.harvest.marketableKg} kg` : "Ready to harvest"}</span></button>
                  <Button size="xs" icon={ClipboardCheck} onClick={() => setAsk(b)}>Ask</Button>
                </li>))}
            </ul>) : <EmptyState compact icon={BadgeCheck} title="Nothing waiting" description="After your next harvest, ask for a check from the batch page."/>}
        </Card>
      </div>

      <div>
        <Tabs value={tab} onChange={setTab} items={[{ id: "all", label: "All checks", count: mine.length }, { id: "rated", label: "Rated", count: rated.length }, { id: "open", label: "In progress", count: open.length }]}/>
        <div className="mt-4 space-y-4">
          {list.length ? list.map((e) => <EvaluationCard key={e.id} e={e} focused={focus === e.id}/>) : (<Card><EmptyState icon={ClipboardCheck} title={tab === "open" ? "No checks in progress" : "No quality checks yet"} description="Ask for a check from a harvested batch. A verified evaluator scores a sample and the rating appears on your store."/></Card>)}
        </div>
      </div>

      <Callout tone="blue" icon={BadgeCheck} title="How the loop closes">When an evaluator publishes a rating you get a notification, this page shows the full scores, and your store rating updates straight away. Published ratings can't be edited by you or the evaluator.</Callout>
      <RequestEvalModal batch={ask} onClose={() => setAsk(null)}/>
    </div>);
}
function EvaluationCard({ e, focused }: {
    e: Evaluation;
    focused: boolean;
}) {
    const { go } = useWorkspace();
    const { db } = useStore();
    const b = db.batches.find((x) => x.id === e.batchId);
    const evaluator = userById(db, e.evaluatorId);
    const st = EVAL_STATUS[e.status];
    return (<div id={`ev-${e.id}`} className={cn("scroll-mt-24 overflow-hidden rounded-[22px] border border-line/80 bg-white shadow-[0_1px_0_rgba(14,42,32,0.03),0_12px_32px_-22px_rgba(14,42,32,0.25)]", focused && "ring-2 ring-emerald-500")}>
      <div className="flex flex-col gap-5 p-5 lg:flex-row">
        <div className="flex gap-3 lg:w-[250px] lg:shrink-0 lg:flex-col">
          <img src={PHOTOS[b?.photo ?? "harvest"]} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover lg:h-28 lg:w-full"/>
          <div className="min-w-0">
            <button onClick={() => go(`batches/${e.batchId}`)} className="text-left text-[15px] font-bold text-forest-900 hover:text-emerald-700 hover:underline">Batch {e.batchId}{b ? ` · Tray ${b.tray}` : ""}</button>
            <p className="text-xs text-stone-500">{b?.harvest ? `Harvested ${fmtDate(b.harvest.at)} · ${b.harvest.marketableKg} kg good` : "Not harvested yet"}</p>
            <Badge tone={st.tone} dot className="mt-2">{st.label}</Badge>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <EvalTrack e={e}/>
          {e.status === "completed" ? <EvaluationScores e={e}/> : (<p className="rounded-2xl bg-canvas p-3.5 text-sm leading-relaxed text-stone-600">
              {e.status === "pending" ? `Queued — waiting for ${evaluator ? evaluator.name : "any available evaluator"} to claim it. Refresh this page to check its progress.` : `${evaluator?.name ?? "An evaluator"} claimed it${e.claimedAt ? ` ${timeAgo(e.claimedAt)}` : ""} and is checking the sample now.`}
            </p>)}
          {e.notes && <p className="text-xs text-stone-500"><span className="font-semibold text-stone-600">Your note to the evaluator:</span> “{e.notes}”</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-canvas/60 px-5 py-2.5 text-[11px] text-stone-500">
        <span className="flex min-w-0 items-center gap-2">{evaluator ? <><Avatar name={evaluator.name} size={20}/><span className="truncate">{evaluator.name} · {evaluator.org}</span></> : "Open to any evaluator"}</span>
        <span className="font-mono">{e.id}</span>
      </div>
    </div>);
}

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, ClipboardCheck, Eye, Hourglass, Minus, Scale, Sprout, Star, Store, Timer, Trash2, Users, type LucideIcon } from "lucide-react";
import { fmtShort } from "../lib/core";
import { delta, evaluatorTrends, fmtHours, growerTrends, platformTrends, signed, type Trend } from "../lib/insights";
import { useStore } from "../lib/store";
import { Card, InfoTip, ToneIcon, cn, type Tone } from "./kit";
import { Sparkline } from "./charts";

const SPARK: Record<Tone, string> = { green: "#059669", amber: "#D97706", blue: "#2563EB", violet: "#7C3AED", cyan: "#0891B2", red: "#DC2626", gray: "#78716C", lime: "#65A30D" };

/** A small trend card: headline number, change versus before (green when it moved the good way) and a sparkline. */
export function TrendTile({ label, value, unit, trend, deltaText, goodWhen = "up", icon, tone = "green", hint, info, onClick, from, to }: {
  label: string; value: ReactNode; unit?: string; trend: Trend; deltaText?: string; goodWhen?: "up" | "down" | "either"; icon?: LucideIcon; tone?: Tone;
  hint?: ReactNode; info?: ReactNode; onClick?: () => void; from?: string; to?: string;
}) {
  const d = delta(trend);
  const flat = d === null || d === 0;
  const neutral = flat || goodWhen === "either";
  const better = !flat && (goodWhen === "down" ? d < 0 : d > 0);
  const Arrow = flat ? Minus : d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Card onClick={onClick} label={onClick ? `${label}: ${value}${unit ? ` ${unit}` : ""}` : undefined} className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1 text-xs font-semibold text-stone-500">{label}{info && <InfoTip>{info}</InfoTip>}</p>
        {icon && <ToneIcon icon={icon} tone={tone} size="sm" />}
      </div>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
        <p className="tabular text-[26px] font-bold leading-tight tracking-tight text-forest-900">{value}{unit && <span className="ml-1 text-sm font-semibold text-stone-500">{unit}</span>}</p>
        {deltaText && (
          <span className={cn("mb-1 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold", neutral ? "bg-stone-100 text-stone-600" : better ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
            <Arrow className="h-3 w-3" aria-hidden="true" />{deltaText}<span className="sr-only">{flat ? " (no change)" : neutral ? " (change)" : better ? " (better)" : " (worse)"}</span>
          </span>
        )}
      </div>
      <Sparkline values={trend.values} color={SPARK[tone]} height={36} className="mt-3" />
      {(from || to) && <div className="mt-1 flex justify-between gap-2 text-[10px] text-stone-500"><span>{from}</span><span>{to}</span></div>}
      {hint && <p className="mt-1.5 text-[11px] leading-snug text-stone-500">{hint}</p>}
    </Card>
  );
}

const grid = "grid gap-3 sm:grid-cols-2 xl:grid-cols-4";

/** Grower: yield and rejection rate over time, plus rating and store views. */
export function GrowerTrendStrip({ operatorId, onOpen }: { operatorId: string; onOpen?: (page: "batches" | "evaluations" | "listing") => void }) {
  const { db } = useStore();
  const t = growerTrends(db, operatorId);
  const n = t.harvests.length;
  const first = n ? fmtShort(t.harvests[0].harvest!.at) : undefined;
  const dy = delta(t.yield), dr = delta(t.rejection), dq = delta(t.rating), dv = delta(t.views);
  return (
    <div className={grid}>
      <TrendTile label="Good sprouts per harvest" value={t.yield.current?.toFixed(1) ?? "—"} unit={t.yield.current !== null ? "kg" : undefined} trend={t.yield} deltaText={dy !== null ? signed(dy, 1, " kg") : undefined}
        icon={Scale} hint={n ? `Average of your last ${Math.min(3, n)} harvests, compared with the ${Math.min(3, n)} before` : "Shows after your first harvest"} from={first} to={n ? "Latest" : undefined}
        info="Kilos of sellable sprouts from each harvest, oldest to newest." onClick={onOpen ? () => onOpen("batches") : undefined} />
      <TrendTile label="Thrown out" value={t.rejection.current?.toFixed(1) ?? "—"} unit={t.rejection.current !== null ? "%" : undefined} trend={t.rejection} goodWhen="down" tone="amber" deltaText={dr !== null ? signed(dr, 1, " pts") : undefined}
        icon={Trash2} hint="Share of each harvest you didn't sell. Lower is better." from={first} to={n ? "Latest" : undefined}
        info="Thrown-out kilos ÷ (good + thrown-out kilos) for each harvest." onClick={onOpen ? () => onOpen("batches") : undefined} />
      <TrendTile label="Quality rating" value={t.rating.current?.toFixed(1) ?? "—"} unit={t.rating.current !== null ? "/ 5" : undefined} trend={t.rating} tone="blue" deltaText={dq !== null ? signed(dq, 1) : undefined}
        icon={Star} hint={t.rating.values.length ? `Your store average after each of ${t.rating.values.length} checks` : "Ask for a check after your next harvest"} from={t.rating.values.length ? "First check" : undefined} to={t.rating.values.length ? "Now" : undefined}
        info="The average buyers see on your store. The change compares now with before your last 3 checks." onClick={onOpen ? () => onOpen("evaluations") : undefined} />
      <TrendTile label="Store views" value={t.views.current ?? "—"} unit="this week" trend={t.views} tone="violet" deltaText={dv !== null ? signed(dv, 0) : undefined}
        icon={Eye} hint={"Analytics service not configured"} from="14 days ago" to="Yesterday"
        info="How many times buyers opened your store page on the website (sample data)." onClick={onOpen ? () => onOpen("listing") : undefined} />
    </div>
  );
}

/** Evaluator: average scores and throughput. */
export function EvaluatorTrendStrip({ evaluatorId, onOpen }: { evaluatorId: string; onOpen?: () => void }) {
  const { db } = useStore();
  const t = evaluatorTrends(db, evaluatorId);
  const ds = delta(t.score), dc = delta(t.throughput), dt = delta(t.turnaround);
  return (
    <div className={grid}>
      <TrendTile label="Average score given" value={t.score.current?.toFixed(1) ?? "—"} unit={t.score.current !== null ? "/ 5" : undefined} trend={t.score} tone="blue" goodWhen="either" deltaText={ds !== null ? signed(ds, 1) : undefined}
        icon={Star} hint="Per week, from your published ratings" from="6 wk ago" to="This week" info="Neither higher nor lower is 'better' here — it helps you keep your scoring consistent." onClick={onOpen} />
      <TrendTile label="Checks completed" value={t.throughput.current ?? 0} unit="this week" trend={t.throughput} deltaText={dc !== null ? signed(dc, 0) : undefined}
        icon={ClipboardCheck} hint="Compared with last week" from="6 wk ago" to="This week" onClick={onOpen} />
      <TrendTile label="Time to rate" value={fmtHours(t.turnaround.current)} trend={t.turnaround} goodWhen="down" tone="cyan" deltaText={dt !== null ? signed(dt, 1, " h") : undefined}
        icon={Timer} hint="From the grower's request to your published rating" from="6 wk ago" to="This week" onClick={onOpen} />
      <TrendTile label="Waiting now" value={t.incoming.current ?? 0} unit={t.incoming.current === 1 ? "request" : "requests"} trend={t.incoming} tone="amber"
        icon={Hourglass} hint="The line shows new requests per week" from="6 wk ago" to="This week" onClick={onOpen} />
    </div>
  );
}

/** Administrator: active growers, evaluation turnaround and buyer traffic across the platform. */
export function PlatformTrendStrip({ onOpen }: { onOpen?: (page: string) => void }) {
  const { db } = useStore();
  const t = platformTrends(db);
  const dg = delta(t.growers), dt = delta(t.turnaround), dv = delta(t.visits), ds = delta(t.storefronts);
  return (
    <div className={grid}>
      <TrendTile label="Active growers" value={t.growers.current ?? 0} trend={t.growers} deltaText={dg !== null ? signed(dg, 0) : undefined}
        icon={Sprout} hint={`Platform-wide, every 30 days${t.pendingGrowers ? ` · ${t.pendingGrowers} waiting approval` : ""}`} from="5 months ago" to="Now"
        info="Approved growers with an active account. A paused account counts until its chamber last reported." onClick={onOpen ? () => onOpen("accounts") : undefined} />
      <TrendTile label="Evaluation turnaround" value={fmtHours(t.turnaround.current)} trend={t.turnaround} goodWhen="down" tone="blue" deltaText={dt !== null ? signed(dt, 1, " h") : undefined}
        icon={Timer} hint="Average time from request to published rating, per week" from="6 wk ago" to="This week" />
      <TrendTile label="Buyer visits" value={t.visits.current ?? "—"} unit="this week" trend={t.visits} tone="violet" deltaText={dv !== null ? signed(dv, 0) : undefined}
        icon={Users} hint={"Analytics service not configured"} from="14 days ago" to="Yesterday" info="No personal visitor analytics are collected by this client." />
      <TrendTile label="Store page views" value={t.storefronts.current ?? "—"} unit="this week" trend={t.storefronts} tone="cyan" deltaText={ds !== null ? signed(ds, 0) : undefined}
        icon={Store} hint="Buyers opening a grower's own store page" from="14 days ago" to="Yesterday" />
    </div>
  );
}

import { useId, useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Table as TableIcon } from "lucide-react";
import { cn } from "./kit";

const axis = { fontSize: 11, fill: "#A8A29E" };
export const WATER = "#3B82F6";

function TipBox({ title, rows }: { title: ReactNode; rows: { label: string; value: string; color: string }[] }) {
  return (
    <div className="rounded-xl bg-forest-900 px-3 py-2 text-xs text-white shadow-xl">
      <p className="mb-1 font-semibold text-forest-100">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: r.color }} />{r.label}: <span className="font-bold">{r.value}</span></p>
      ))}
    </div>
  );
}

export interface Series { key: string; label: string; color: string; unit?: string }

/** Line/area trend with an optional shaded "good range" band. Gaps stay gaps — missing data is never drawn as zero. */
export function TrendChart<T extends Record<string, unknown>>({ data, series, height = 240, xKey = "t", xFormat, band, yDomain, note }: { data: T[]; series: Series[]; height?: number; xKey?: string; xFormat?: (v: number | string) => string; band?: [number, number] | null; yDomain?: [number | "auto", number | "auto"]; note?: string }) {
  const gid = useId().replace(/:/g, "");
  if (!data.length) return <div className="grid place-items-center rounded-2xl bg-canvas text-xs text-stone-500" style={{ height }}>Waiting for the first readings…</div>;
  return (
    <div className="min-w-0">
      <div style={{ height }} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={`${gid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="#EEF0EA" vertical={false} />
            {band && <ReferenceArea y1={band[0]} y2={band[1]} fill="#10B981" fillOpacity={0.07} stroke="#10B981" strokeOpacity={0.25} strokeDasharray="4 4" />}
            <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} tickFormatter={xFormat} minTickGap={28} />
            <YAxis tick={axis} tickLine={false} axisLine={false} width={44} domain={yDomain ?? ["auto", "auto"]} />
            <Tooltip cursor={{ stroke: "#B8D5C3", strokeDasharray: "3 3" }} content={({ active, payload, label }) => active && payload?.length ? <TipBox title={xFormat ? xFormat(label as number) : String(label)} rows={payload.map((p) => { const s = series.find((x) => x.key === p.dataKey); return { label: s?.label ?? String(p.dataKey), value: p.value === null || p.value === undefined ? "No reading" : `${p.value}${s?.unit ?? ""}`, color: s?.color ?? "#000" }; })} /> : null} />
            {series.map((s) => <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2.4} fill={`url(#${gid}-${s.key})`} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} connectNulls={false} isAnimationActive={false} />)}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {series.length > 1 && <div className="mt-2 flex flex-wrap gap-3">{series.map((s) => <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-stone-500"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}</span>)}</div>}
      {note && <p className="mt-2 text-[11px] text-stone-500">{note}</p>}
    </div>
  );
}

/** Litres of rinse water per day, with a data-table alternative for accessibility. */
export function WaterChart({ data, height = 240, caption }: { data: { label: string; key?: string; liters: number; cycles?: number }[]; height?: number; caption?: string }) {
  const [table, setTable] = useState(false);
  const total = Math.round(data.reduce((a, d) => a + d.liters, 0) * 10) / 10;
  const last = data.length - 1;
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-stone-500">{caption ?? "Rinse water used each day (litres) · recorded events"}</p>
        <button onClick={() => setTable((t) => !t)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50" aria-pressed={table}>{table ? <BarChart3 className="h-3.5 w-3.5" /> : <TableIcon className="h-3.5 w-3.5" />}{table ? "Show chart" : "Show numbers"}</button>
      </div>
      {table ? (
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-stone-500"><tr><th className="py-1.5">Day</th><th>Waterings</th><th className="text-right">Water used</th></tr></thead>
          <tbody className="divide-y divide-line">{data.map((d) => <tr key={d.key ?? d.label}><td className="py-1.5">{d.key ?? d.label}</td><td>{d.cycles ?? "—"}</td><td className="text-right font-semibold">{d.liters.toFixed(2)} L</td></tr>)}<tr><td className="py-1.5 font-semibold">Total</td><td /><td className="text-right font-bold">{total.toFixed(1)} L</td></tr></tbody>
        </table>
      ) : (
        <div style={{ height }} className="w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -14 }}>
              <CartesianGrid stroke="#EEF0EA" vertical={false} />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} width={40} unit=" L" allowDecimals={false} />
              <Tooltip cursor={{ fill: "rgba(59,130,246,0.06)", radius: 10 }} content={({ active, payload }) => active && payload?.length ? <TipBox title={(payload[0].payload as { key?: string; label: string }).key ?? (payload[0].payload as { label: string }).label} rows={[{ label: "Water used", value: `${Number(payload[0].value).toFixed(2)} L`, color: WATER }, { label: "Waterings", value: String((payload[0].payload as { cycles?: number }).cycles ?? "—"), color: "#A8A29E" }]} /> : null} />
              <Bar dataKey="liters" radius={[10, 10, 4, 4]} maxBarSize={34} isAnimationActive={false}>{data.map((_, i) => <Cell key={i} fill={i === last ? WATER : "#BFDBFE"} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function DonutChart({ data, height = 180, center }: { data: { name: string; value: number; color: string }[]; height?: number; center?: ReactNode }) {
  const has = data.some((d) => d.value > 0);
  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={has ? data : [{ name: "None", value: 1, color: "#E7E5E4" }]} dataKey="value" innerRadius="68%" outerRadius="94%" paddingAngle={has ? 3 : 0} cornerRadius={6} stroke="none" isAnimationActive={false}>
              {(has ? data : [{ color: "#E7E5E4" }]).map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            {has && <Tooltip content={({ active, payload }) => active && payload?.length ? <TipBox title={String(payload[0].name)} rows={[{ label: "Count", value: String(payload[0].value), color: (payload[0].payload as { color: string }).color }]} /> : null} />}
          </PieChart>
        </ResponsiveContainer>
        {center && <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{center}</div>}
      </div>
      <ul className="min-w-0 flex-1 space-y-2">
        {data.map((d) => <li key={d.name} className="flex items-center justify-between gap-2 text-xs"><span className="flex min-w-0 items-center gap-2 text-stone-600"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color }} /><span className="truncate">{d.name}</span></span><span className="tabular font-bold text-forest-900">{d.value}</span></li>)}
      </ul>
    </div>
  );
}

export function Sparkline({ values, color = "#059669", height = 34, className, fill = true }: { values: (number | null)[]; color?: string; height?: number; className?: string; fill?: boolean }) {
  const gid = useId().replace(/:/g, "");
  const nums = values.filter((x): x is number => x !== null);
  if (nums.length < 2) return <div className={cn("text-[10px] text-stone-500", className)} style={{ height }}>—</div>;
  const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const pts = values.map((v, i) => (v === null ? null : `${x(i)},${height - 3 - ((v - min) / span) * (height - 6)}`)).filter(Boolean).join(" ");
  // The fill spans only the measured stretch, so leading or trailing gaps stay empty.
  const first = values.findIndex((v) => v !== null), last = values.length - 1 - [...values].reverse().findIndex((v) => v !== null);
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className={cn("w-full", className)} style={{ height }} aria-hidden="true">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.22} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      {fill && <polygon points={`${x(first)},${height} ${pts} ${x(last)},${height}`} fill={`url(#${gid})`} />}
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Vertical tank gauge. The dashed line marks where watering pauses for safety. */
export function TankBar({ pct, label, liters, tone = "cyan", limit, limitLabel }: { pct: number | null; label: string; liters?: number; tone?: "cyan" | "slate" | "red" | "amber"; limit?: number; limitLabel?: string }) {
  const fill = { cyan: "from-sky-300 to-blue-500", slate: "from-stone-300 to-stone-400", red: "from-red-300 to-red-500", amber: "from-amber-200 to-amber-400" }[tone];
  return (
    <div className="flex items-end gap-4">
      <div className="relative h-32 w-16 overflow-hidden rounded-[18px] border-2 border-forest-900/10 bg-white shadow-inner" role="meter" aria-label={label} aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
        {pct !== null && (
          <div className={cn("absolute inset-x-0 bottom-0 bg-gradient-to-t transition-all duration-700", fill)} style={{ height: `${pct}%` }}>
            <div className="absolute -top-1.5 left-0 h-3 w-[200%] opacity-60 ss-wave" style={{ background: "radial-gradient(circle at 10px -4px, transparent 9px, rgba(255,255,255,0.65) 10px) 0 0/20px 12px repeat-x" }} />
          </div>
        )}
        {limit !== undefined && <div className="absolute inset-x-0 border-t-2 border-dashed border-red-400/80" style={{ bottom: `${limit}%` }} title={limitLabel} />}
      </div>
      <div className="pb-1">
        <p className="text-xs font-semibold text-stone-500">{label}</p>
        <p className="tabular text-2xl font-bold text-forest-900">{pct === null ? "—" : `${Math.round(pct)}%`}</p>
        <p className="text-[11px] text-stone-500">{pct === null ? "No reading" : liters !== undefined ? `about ${liters.toFixed(1)} of 25 litres` : ""}</p>
        {limitLabel && <p className="mt-0.5 text-[10px] font-medium text-red-500">{limitLabel}</p>}
      </div>
    </div>
  );
}

export function BarsMini({ data, height = 120 }: { data: { label: string; value: number; color?: string }[]; height?: number }) {
  return (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: -24 }}>
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={40} />
          <Tooltip cursor={{ fill: "rgba(14,42,32,0.04)", radius: 8 }} content={({ active, payload }) => active && payload?.length ? <TipBox title={(payload[0].payload as { label: string }).label} rows={[{ label: "Value", value: String(payload[0].value), color: "#10B981" }]} /> : null} />
          <Bar dataKey="value" radius={[8, 8, 3, 3]} maxBarSize={30} isAnimationActive={false}>{data.map((d, i) => <Cell key={i} fill={d.color ?? "#10B981"} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Circular progress ring with content in the middle. */
export function Ring({ pct, children, size = 64, stroke = 7, color = "#10B981", track = "rgba(14,42,32,0.08)", className }: { pct: number; children?: ReactNode; size?: number; stroke?: number; color?: string; track?: string; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} style={{ transition: "stroke-dashoffset .7s ease" }} />
      </svg>
      <span className="relative text-center leading-none">{children}</span>
    </span>
  );
}

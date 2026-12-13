import { useId } from "react";
import { cn } from "./kit";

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

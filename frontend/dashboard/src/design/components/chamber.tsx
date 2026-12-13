import type { KeyboardEvent, ReactNode } from "react";
import { ArrowDown, Droplets, Plus, Sparkles, SprayCan } from "lucide-react";
import { batchProgress, plainStatus, type Batch, type DB, type Level } from "../lib/core";
import { approvedProfile, profileById, traysOf, useStore, type TrayState } from "../lib/store";
import { LIVE_CHAMBER, useTelemetry } from "../lib/telemetry";
import { cn, type Tone } from "./kit";

/* ------------------------------------------------------------------ */
/* Plain description of a tray — shared by the chamber visual, tray    */
/* cards and the mobile app so every screen says the same thing.        */
/* ------------------------------------------------------------------ */
export type TrayLook = "empty" | "soaking" | "growing" | "ready" | "cleaning";
export interface TrayDescription { look: TrayLook; word: string; sub: string; tone: Tone; progress: number; day?: number; totalDays?: number; batch?: Batch }

const until = (iso: string, now: number) => {
  const h = Math.round((new Date(iso).getTime() - now) / 3.6e6);
  if (h <= 0) return "now";
  if (h < 24) return `in about ${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `in about ${d} day${d === 1 ? "" : "s"}`;
};

export function describeTray(db: DB, t: TrayState, now = Date.now()): TrayDescription {
  if (t.state === "available" || !t.batch) return { look: "empty", word: "Empty", sub: "Ready for a new batch", tone: "gray", progress: 0 };
  const b = t.batch;
  if (t.state === "turnaround") return { look: "cleaning", word: "Needs cleaning", sub: "Harvested · clean it to reuse", tone: "violet", progress: 1, batch: b };
  const prog = batchProgress(b, profileById(db, b.profileId), now);
  if (prog.stage === "ready") return { look: "ready", word: "Ready to harvest", sub: "Check the tray and harvest", tone: "amber", progress: 1, day: prog.totalDays, totalDays: prog.totalDays, batch: b };
  if (prog.stage === "soaking") return { look: "soaking", word: "Soaking seeds", sub: `Harvest ${until(prog.estHarvest, now)}`, tone: "blue", progress: prog.pct / 100, day: prog.day, totalDays: prog.totalDays, batch: b };
  return { look: "growing", word: `Day ${prog.day} of ${prog.totalDays}`, sub: `Harvest ${until(prog.estHarvest, now)}`, tone: "green", progress: prog.pct / 100, day: prog.day, totalDays: prog.totalDays, batch: b };
}

/* ---------------- Sprout illustration ---------------- */
const HEIGHTS = [0.82, 0.95, 0.74, 1, 0.86, 0.7, 0.93, 0.8, 0.98, 0.76, 0.9, 0.84, 0.72, 0.96];

function Sprout({ h, ready, delay }: { h: number; ready?: boolean; delay: number }) {
  const top = 58 - h * 46;
  return (
    <svg viewBox="0 0 16 60" className="h-full w-[14px] shrink-0 overflow-visible ss-sway" style={{ animationDelay: `${delay}s` }} aria-hidden="true">
      <path d={`M8 60 C 6 ${44 + top / 4}, 10 ${top + 14}, 8 ${top + 3}`} fill="none" stroke="#F4EFE2" strokeWidth={2.6} strokeLinecap="round" />
      {ready && <path d={`M8 ${top + 4} q -6 -3 -7 -9 q 6 1 7 9z`} fill="#7CC242" />}
      {ready && <path d={`M8 ${top + 4} q 6 -3 7 -9 q -6 1 -7 9z`} fill="#5FAE36" />}
      <ellipse cx={8} cy={top + 2} rx={3.6} ry={2.8} fill="#B7D04A" transform={`rotate(-18 8 ${top + 2})`} />
    </svg>
  );
}

function Bean({ i }: { i: number }) {
  return <span className="block h-2 w-3 rounded-[50%] bg-[#6E9F3A] shadow-[inset_-1px_-1px_0_rgba(0,0,0,0.2)]" style={{ transform: `rotate(${(i * 37) % 60 - 30}deg)` }} />;
}

/** Row of sprouts drawn to match the tray's growing stage. */
export function SproutRow({ look, progress, count = 12, className }: { look: TrayLook; progress: number; count?: number; className?: string }) {
  if (look === "empty" || look === "cleaning") return null;
  if (look === "soaking") return <div className={cn("flex h-full flex-wrap content-end items-end justify-around gap-x-2 gap-y-1 px-2 pb-1", className)}>{Array.from({ length: count + 4 }, (_, i) => <Bean key={i} i={i} />)}</div>;
  const scale = look === "ready" ? 1 : 0.28 + 0.72 * Math.min(1, progress);
  return (
    <div className={cn("flex h-full items-end justify-around px-1", className)}>
      {Array.from({ length: count }, (_, i) => <Sprout key={i} h={HEIGHTS[i % HEIGHTS.length] * scale} ready={look === "ready"} delay={(i % 5) * 0.4} />)}
    </div>
  );
}

/* ---------------- Chamber "digital twin" ---------------- */
const LEVEL_FILL: Record<Level, string> = { good: "from-sky-300 to-blue-500", watch: "from-amber-200 to-amber-400", act: "from-red-300 to-red-500", none: "from-stone-200 to-stone-300" };
const keyAct = (fn?: () => void) => (e: KeyboardEvent) => { if (fn && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); fn(); } };

function Part({ onClick, label, className, children }: { onClick?: () => void; label: string; className?: string; children: ReactNode }) {
  return (
    <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} aria-label={label} onClick={onClick} onKeyDown={keyAct(onClick)}
      className={cn("group relative outline-none transition", onClick && "cursor-pointer focus-visible:ring-2 focus-visible:ring-sprout-300", className)}>
      {children}
    </div>
  );
}

function Tank({ kind, pct, word, level, liters, compact, onClick }: { kind: "fresh" | "waste"; pct: number | null; word: string; level: Level; liters: number | null; compact?: boolean; onClick?: () => void }) {
  const fill = kind === "waste" && level === "good" ? "from-stone-300 to-stone-400" : LEVEL_FILL[level];
  return (
    <Part onClick={onClick} label={`${kind === "fresh" ? "Clean water" : "Used water"} tank, ${pct === null ? "no reading" : `${Math.round(pct)} percent`}, ${word}`}
      className={cn("overflow-hidden rounded-2xl bg-white/95 ring-1 ring-black/5", onClick && "hover:ring-2 hover:ring-sprout-300", compact ? "px-3 py-2" : "px-3.5 py-2.5")}>
      <div className="flex items-center justify-between gap-2">
        <p className={cn("font-bold uppercase tracking-[0.12em] text-forest-800", compact ? "text-[9px]" : "text-[10px]")}>{kind === "fresh" ? "Clean water" : "Used water"}</p>
        <p className={cn("font-semibold", compact ? "text-[10px]" : "text-[11px]", level === "act" ? "text-red-600" : level === "watch" ? "text-amber-700" : "text-stone-500")}>{word}</p>
      </div>
      <div className={cn("relative mt-1.5 overflow-hidden rounded-full bg-forest-900/[0.07]", compact ? "h-3" : "h-4")}>
        {pct !== null && <div className={cn("absolute inset-y-0 left-0 rounded-full bg-gradient-to-r transition-all duration-700", fill)} style={{ width: `${Math.max(3, pct)}%` }} />}
        <span className="tabular absolute inset-y-0 right-2 grid place-items-center text-[10px] font-bold text-forest-900/70">{pct === null ? "—" : `${Math.round(pct)}%${liters !== null && !compact ? ` · ~${liters.toFixed(0)} L` : ""}`}</span>
      </div>
    </Part>
  );
}

function TrayRow({ t, d, watering, draining, compact, onClick }: { t: TrayState; d: TrayDescription; watering: boolean; draining: boolean; compact?: boolean; onClick?: () => void }) {
  const tag = { gray: "bg-white/10 text-forest-100", green: "bg-sprout-300 text-forest-900", amber: "bg-amber-300 text-amber-950", blue: "bg-sky-300 text-sky-950", violet: "bg-violet-300 text-violet-950" } as Record<string, string>;
  return (
    <Part onClick={onClick} label={`Tray ${t.tray}: ${d.word}. ${d.sub}`} className={cn("rounded-2xl", onClick && "hover:-translate-y-px")}>
      <div className={cn("relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#3B4642] to-[#28312E] ring-1 ring-black/20 transition group-hover:ring-2 group-hover:ring-sprout-300", d.look === "ready" && "ring-2 ring-amber-300/80", watering && "ring-2 ring-sky-300", compact ? "h-[60px]" : "h-[78px]")}>
        {/* sprouts */}
        <div className={cn("absolute bottom-2", compact ? "inset-x-[70px] top-2" : "inset-x-[88px] top-3")}>
          {d.look === "empty" ? (
            <div className="grid h-full place-items-center rounded-xl border border-dashed border-white/25 text-[11px] font-semibold text-forest-100/80">{onClick ? <span className="flex items-center gap-1"><Plus className="h-3.5 w-3.5" />Empty — tap to start</span> : "Empty"}</div>
          ) : d.look === "cleaning" ? (
            <div className="grid h-full place-items-center rounded-xl bg-violet-400/10 text-[11px] font-semibold text-violet-100"><span className="flex items-center gap-1.5"><SprayCan className="h-3.5 w-3.5" />Harvested — needs cleaning</span></div>
          ) : <SproutRow look={d.look} progress={d.progress} count={compact ? 9 : 13} />}
        </div>
        {/* water drops while this tray is being rinsed */}
        {watering && (
          <div className={cn("pointer-events-none absolute top-0 flex justify-around", compact ? "inset-x-[70px]" : "inset-x-[88px]")}>
            {Array.from({ length: compact ? 6 : 9 }, (_, i) => <span key={i} className="ss-drip block h-2.5 w-1.5 rounded-full bg-sky-300" style={{ animationDelay: `${(i % 4) * 0.25}s` }} />)}
          </div>
        )}
        {/* tray lip & labels */}
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-gradient-to-b from-[#56625D] to-[#3B4642]" />
        <div className={cn("absolute left-2.5 top-1/2 -translate-y-1/2", compact && "left-2")}>
          <p className={cn("font-extrabold uppercase tracking-[0.1em] text-white", compact ? "text-[10px]" : "text-[11px]")}>Tray {t.tray}</p>
          {!compact && d.batch && <p className="mt-0.5 font-mono text-[9px] text-forest-200/70">{d.batch.id}</p>}
        </div>
        <div className={cn("absolute right-2.5 top-1/2 flex -translate-y-1/2 flex-col items-end gap-1", compact && "right-2")}>
          <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 font-bold", compact ? "text-[9px]" : "text-[10px]", watering ? "bg-sky-300 text-sky-950" : draining ? "bg-sky-100 text-sky-900" : tag[d.tone])}>
            {watering ? <span className="flex items-center gap-1"><Droplets className="h-3 w-3" />Watering</span> : draining ? <span className="flex items-center gap-1"><ArrowDown className="h-3 w-3" />Draining</span> : d.look === "ready" ? <span className="flex items-center gap-1"><Sparkles className="h-3 w-3" />Ready</span> : d.look === "growing" || d.look === "soaking" ? `Day ${d.day}/${d.totalDays}` : d.word}
          </span>
          {(d.look === "growing" || d.look === "soaking") && !compact && <span className="block h-1 w-14 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-sprout-300" style={{ width: `${Math.round(d.progress * 100)}%` }} /></span>}
        </div>
      </div>
    </Part>
  );
}

export interface ChamberTwinProps {
  chamberId?: string;
  compact?: boolean;
  onTray?: (t: TrayState) => void;
  onTank?: (k: "freshTank" | "wasteTank") => void;
  onStatus?: () => void;
  className?: string;
  footer?: ReactNode;
}

/** Interactive picture of the real machine. Every part can be tapped for its full details. */
export function ChamberTwin({ chamberId, compact, onTray, onTank, onStatus, className, footer }: ChamberTwinProps) {
  const { db } = useStore();
  const tel = useTelemetry();
  const id = chamberId ?? LIVE_CHAMBER;
  const p = approvedProfile(db);
  const trays = traysOf(db, id);
  const snap = tel.snapshotFor(id);
  const live = id === LIVE_CHAMBER;
  const cycle = live ? tel.cycle : null;
  const watering = !!cycle && ["rinsing", "draining", "accepted", "requested"].includes(cycle.phase);
  const fresh = snap.reading.freshTank, waste = snap.reading.wasteTank;
  const fs = plainStatus(p, "freshTank", fresh), ws = plainStatus(p, "wasteTank", waste);
  const openAlerts = db.alerts.filter((a) => a.chamberId === id && a.state !== "resolved");
  const online = snap.state === "live";
  const lights: { label: string; on: boolean; color: string }[] = [
    { label: online ? "Online" : snap.state === "stale" ? "Signal delayed" : "Offline", on: true, color: online ? "bg-emerald-400 shadow-[0_0_12px_2px_rgba(52,211,153,0.7)]" : snap.state === "stale" ? "bg-amber-400" : "bg-stone-500" },
    { label: watering ? "Watering" : "Cycle not reported", on: watering, color: watering ? "bg-sky-400 shadow-[0_0_12px_2px_rgba(56,189,248,0.75)] animate-pulse" : "bg-white/15" },
    { label: openAlerts.length ? `${openAlerts.length} alert${openAlerts.length === 1 ? "" : "s"}` : "No alerts", on: !!openAlerts.length, color: openAlerts.length ? "bg-red-400 shadow-[0_0_12px_2px_rgba(248,113,113,0.7)]" : "bg-white/15" },
  ];
  const ordered = [...trays].sort((a, b) => b.tray - a.tray);

  return (
    <div className={cn("relative overflow-hidden rounded-[26px] bg-forest-900 p-2.5 shadow-[0_24px_48px_-28px_rgba(8,27,20,0.8)] ss-grain", compact && "rounded-[22px] p-2", className)}>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1 space-y-2">
          {/* water path: clean tank → trays → used tank */}
          <svg className="pointer-events-none absolute -left-1 top-6 bottom-6 h-[calc(100%-48px)] w-3" preserveAspectRatio="none" viewBox="0 0 10 100" aria-hidden="true">
            <line x1="5" y1="0" x2="5" y2="100" stroke={watering ? "#7DD3FC" : "rgba(255,255,255,0.12)"} strokeWidth="3" strokeLinecap="round" className={watering ? "ss-flow" : undefined} />
          </svg>
          <Tank kind="fresh" pct={fresh} word={fs.word} level={fs.level} liters={null} compact={compact} onClick={onTank ? () => onTank("freshTank") : undefined} />
          {ordered.map((t) => {
            const d = describeTray(db, t);
            const active = !!cycle && cycle.tray === t.tray;
            return <TrayRow key={t.tray} t={t} d={d} compact={compact} watering={active && cycle?.phase === "rinsing"} draining={active && cycle?.phase === "draining"} onClick={onTray ? () => onTray(t) : undefined} />;
          })}
          <Tank kind="waste" pct={waste} word={ws.word} level={ws.level} liters={null} compact={compact} onClick={onTank ? () => onTank("wasteTank") : undefined} />
        </div>
        {/* controller panel, like the status lights on the real machine */}
        <Part onClick={onStatus} label="Machine status lights" className={cn("flex shrink-0 flex-col items-center justify-between rounded-2xl bg-white/[0.06] py-3 ring-1 ring-white/10", onStatus && "hover:bg-white/10", compact ? "w-9" : "w-[74px]")}>
          <span className={cn("font-bold uppercase tracking-[0.14em] text-forest-200 [writing-mode:vertical-rl]", compact ? "text-[8px]" : "text-[9px]")}>SproutSync</span>
          <div className="flex flex-col items-center gap-3">
            {lights.map((l) => (
              <span key={l.label} className="flex flex-col items-center gap-1" title={l.label}>
                <span className={cn("block rounded-full transition", compact ? "h-2.5 w-2.5" : "h-3.5 w-3.5", l.color)} />
                {!compact && <span className="max-w-[64px] text-center text-[9px] font-semibold leading-tight text-forest-100/80">{l.label}</span>}
              </span>
            ))}
          </div>
          <span className={cn("rounded-full bg-red-400/90 ring-4 ring-red-400/20", compact ? "h-3 w-3" : "h-5 w-5")} title="Emergency stop (on the machine)" />
        </Part>
      </div>
      {footer && <div className="mt-2">{footer}</div>}
    </div>
  );
}

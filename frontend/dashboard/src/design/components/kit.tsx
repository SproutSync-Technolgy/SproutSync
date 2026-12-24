import { Children, Fragment, cloneElement, isValidElement, createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type RefObject, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { AnimatePresence, motion } from "motion/react";
import * as Popover from "@radix-ui/react-popover";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Eye, EyeOff, Info, Loader2, Search, X, XCircle, type LucideIcon } from "lucide-react";
import { cn } from "./ui/utils";
import { initials, type Level, type PageGuide, type PhotoKey } from "../lib/core";
import logoUrl from "../../assets/brand/logo.webp";
import chamberUrl from "../../assets/brand/chamber.webp";
import harvestImg from "../../assets/brand/sprouts-harvest-bowl.webp";
import growingImg from "../../assets/brand/sprouts-growing-day3.webp";
import earlyImg from "../../assets/brand/sprouts-early-day1.webp";
import packedImg from "../../assets/brand/product-packed-sprouts.webp";
import marketImg from "../../assets/brand/market-handoff.webp";

export { cn };
export const PHOTOS: Record<PhotoKey, string> = { harvest: harvestImg, growing: growingImg, early: earlyImg, packed: packedImg, market: marketImg };
export const CHAMBER_IMG = chamberUrl;
export const LOGO_IMG = logoUrl;

/* ------------------------------------------------------------------ */
/* Tones — semantic colour, always paired with words or an icon        */
/* ------------------------------------------------------------------ */
export type Tone = "green" | "amber" | "red" | "blue" | "gray" | "violet" | "cyan" | "lime";
const TONES: Record<Tone, { badge: string; dot: string; soft: string; text: string; ring: string }> = {
  green: { badge: "bg-emerald-50 text-emerald-800 ring-emerald-600/15", dot: "bg-emerald-500", soft: "bg-emerald-50", text: "text-emerald-700", ring: "ring-emerald-200" },
  amber: { badge: "bg-amber-50 text-amber-800 ring-amber-500/25", dot: "bg-amber-500", soft: "bg-amber-50", text: "text-amber-700", ring: "ring-amber-200" },
  red: { badge: "bg-red-50 text-red-700 ring-red-600/15", dot: "bg-red-500", soft: "bg-red-50", text: "text-red-600", ring: "ring-red-200" },
  blue: { badge: "bg-blue-50 text-blue-700 ring-blue-600/15", dot: "bg-blue-500", soft: "bg-blue-50", text: "text-blue-700", ring: "ring-blue-200" },
  gray: { badge: "bg-stone-100 text-stone-600 ring-stone-500/15", dot: "bg-stone-400", soft: "bg-stone-100", text: "text-stone-600", ring: "ring-stone-200" },
  violet: { badge: "bg-violet-50 text-violet-700 ring-violet-600/15", dot: "bg-violet-500", soft: "bg-violet-50", text: "text-violet-700", ring: "ring-violet-200" },
  cyan: { badge: "bg-cyan-50 text-cyan-800 ring-cyan-600/15", dot: "bg-cyan-500", soft: "bg-cyan-50", text: "text-cyan-700", ring: "ring-cyan-200" },
  lime: { badge: "bg-sprout-200 text-forest-900 ring-sprout-500/30", dot: "bg-sprout-400", soft: "bg-sprout-100", text: "text-sprout-600", ring: "ring-sprout-300" },
};
export const toneText = (t: Tone) => TONES[t].text;
export const toneSoft = (t: Tone) => TONES[t].soft;
export const toneDot = (t: Tone) => TONES[t].dot;
export const levelTone = (l: Level): Tone => (l === "good" ? "green" : l === "watch" ? "amber" : l === "act" ? "red" : "gray");

/* ---------------- Brand ---------------- */
export function Logo({ size = 36, withText = true, subtitle, className, light }: { size?: number; withText?: boolean; subtitle?: string; className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-[30%] bg-white", light && "shadow-[0_0_0_1px_rgba(255,255,255,0.12)]")} style={{ width: size, height: size }}>
        <img src={logoUrl} alt="" className="h-full w-full object-contain p-[8%]" />
      </span>
      {withText && (
        <span className="text-left leading-tight">
          <span className={cn("block text-[17px] font-extrabold tracking-[-0.02em]", light ? "text-white" : "text-forest-900")}>SproutSync</span>
          {subtitle && <span className={cn("block text-[11px] font-medium", light ? "text-forest-200" : "text-stone-500")}>{subtitle}</span>}
        </span>
      )}
    </span>
  );
}

export function GoogleIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

export function SproutIcon({ size = 16, active = true }: { size?: number; active?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={active ? "#059669" : "#D6D3D1"} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 20h10" /><path d="M10 20c5.5-2.5.8-6.4 3-10" />
      <path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z" />
      <path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z" />
    </svg>
  );
}

export function SproutRating({ value, count, size = 15, showValue = true, className }: { value: number | null; count?: number; size?: number; showValue?: boolean; className?: string }) {
  const full = value ? Math.round(value) : 0;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} aria-label={value ? `Quality rating ${value} out of 5` : "Not yet rated"}>
      <span className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((i) => <SproutIcon key={i} size={size} active={i <= full} />)}</span>
      {showValue && <span className="text-xs font-semibold text-forest-800">{value ? value.toFixed(1) : "Not yet rated"}{count !== undefined && value ? <span className="font-normal text-stone-500"> ({count})</span> : null}</span>}
    </span>
  );
}

/* ---------------- Primitives ---------------- */
export function Badge({ tone = "gray", dot, icon: Icon, children, className }: { tone?: Tone; dot?: boolean; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONES[tone].badge, className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", TONES[tone].dot)} />}
      {Icon && <Icon className="h-3 w-3" />}
      {children}
    </span>
  );
}

export function StatusDot({ tone = "green", pulse, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-2.5 w-2.5 shrink-0", className)}>
      {pulse && <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", TONES[tone].dot)} />}
      <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", TONES[tone].dot)} />
    </span>
  );
}

/** Rounded square holding an icon in a soft tone — the visual anchor of most rows and cards. */
export function ToneIcon({ icon: Icon, tone = "green", size = "md", className }: { icon: LucideIcon; tone?: Tone; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = { sm: "h-8 w-8 rounded-[10px]", md: "h-10 w-10 rounded-xl", lg: "h-12 w-12 rounded-2xl" }[size];
  const i = { sm: "h-4 w-4", md: "h-[18px] w-[18px]", lg: "h-[22px] w-[22px]" }[size];
  return <span className={cn("grid shrink-0 place-items-center", s, TONES[tone].soft, TONES[tone].text, className)}><Icon className={i} /></span>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "dark" | "accent" | "outline" | "ghost" | "danger" | "soft"; size?: "xs" | "sm" | "md" | "lg"; icon?: LucideIcon; iconRight?: LucideIcon; loading?: boolean; block?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "primary", size = "md", icon: Icon, iconRight: IconR, loading, block, className, children, disabled, type = "button", onClick,...rest }, ref) {
  const [waiting,setWaiting]=useState(false);
  const pending=loading||waiting;
  const activate=(event:React.MouseEvent<HTMLButtonElement>)=>{
    const result=(onClick as ((event:React.MouseEvent<HTMLButtonElement>)=>unknown)|undefined)?.(event);
    if(result && (typeof result==='object'||typeof result==='function') && 'then' in result && typeof result.then==='function'){
      setWaiting(true);
      void Promise.resolve(result as PromiseLike<unknown>).catch(error=>window.dispatchEvent(new CustomEvent('sproutsync:failure',{detail:error instanceof Error?error.message:'This action could not be completed. Try again.'}))).finally(()=>setWaiting(false));
    }
  };
  const v = {
    primary: "bg-emerald-700 text-white shadow-[0_6px_16px_-8px_rgba(4,120,87,0.7)] hover:bg-emerald-800 disabled:bg-emerald-700/45 disabled:shadow-none",
    secondary: "bg-forest-900 text-white hover:bg-forest-800 disabled:bg-forest-900/40",
    dark: "bg-forest-900 text-white hover:bg-forest-800 disabled:bg-forest-900/40",
    accent: "bg-sprout-300 text-forest-900 hover:bg-sprout-400 disabled:opacity-50",
    outline: "border border-line bg-white text-forest-800 hover:border-emerald-300 hover:bg-emerald-50/50 disabled:text-stone-400 disabled:hover:border-line disabled:hover:bg-white",
    ghost: "text-stone-600 hover:bg-forest-900/[0.05] hover:text-forest-900 disabled:text-stone-300",
    danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300",
    soft: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:text-emerald-800/50",
  }[variant];
  const s = { xs: "h-7 px-2.5 text-[11px] gap-1", sm: "h-9 px-3.5 text-xs gap-1.5", md: "h-11 px-5 text-sm gap-2", lg: "h-12 px-6 text-[15px] gap-2" }[size];
  const ic = size === "xs" ? "h-3.5 w-3.5" : size === "lg" ? "h-5 w-5" : "h-4 w-4";
  return (
    <button ref={ref} type={type} disabled={disabled || pending} aria-busy={pending || undefined} className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100", v, s, block && "w-full", className)} {...rest} onClick={activate}>
      {pending ? <Loader2 className={cn(ic, "animate-spin")} /> : Icon && <Icon className={ic} />}
      {children}
      {IconR && !pending && <IconR className={ic} />}
    </button>
  );
});

export function IconButton({ icon: Icon, label, onClick, badge, active, className, size = "md", dark }: { icon: LucideIcon; label: string; onClick?: () => void; badge?: number | boolean; active?: boolean; className?: string; size?: "sm" | "md"; dark?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cn("relative grid shrink-0 place-items-center rounded-full transition", size === "md" ? "h-10 w-10" : "h-8 w-8", dark ? "text-forest-100 hover:bg-white/10 hover:text-white" : "text-stone-500 hover:bg-forest-900/[0.06] hover:text-forest-900", active && (dark ? "bg-white/10 text-white" : "bg-emerald-50 text-emerald-800"), className)}>
      <Icon className={size === "md" ? "h-[18px] w-[18px]" : "h-4 w-4"} />
      {badge ? <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white">{typeof badge === "number" ? (badge > 9 ? "9+" : badge) : ""}</span> : null}
    </button>
  );
}

const activate = (fn?: () => void) => (e: KeyboardEvent) => { if (fn && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); fn(); } };

/** Card. When clickable it becomes a focusable "button" region, so it can safely contain tooltips and buttons. */
export function Card({ children, className, onClick, interactive, label }: { children: ReactNode; className?: string; onClick?: () => void; interactive?: boolean; label?: string }) {
  return (
    <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} aria-label={label} onClick={onClick} onKeyDown={onClick ? activate(onClick) : undefined}
      className={cn("block rounded-[22px] border border-line/80 bg-white p-5 text-left shadow-[0_1px_0_rgba(14,42,32,0.03),0_12px_32px_-22px_rgba(14,42,32,0.25)]", (onClick || interactive) && "cursor-pointer transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-[0_18px_40px_-24px_rgba(4,120,87,0.45)]", className)}>
      {children}
    </div>
  );
}

export function CardHeader({ title, description, icon: Icon, action, className, tone = "green", info }: { title: ReactNode; description?: ReactNode; icon?: LucideIcon; action?: ReactNode; className?: string; tone?: Tone; info?: ReactNode }) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <ToneIcon icon={Icon} tone={tone} size="sm" />}
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-[15px] font-bold leading-snug text-forest-900">{title}{info && <InfoTip>{info}</InfoTip>}</h3>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{description}</p>}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/* ---------------- Tooltip & page guide (progressive disclosure) ---------------- */
/** Small (i) button. Hover or tap to read a plain-language explanation — details stay out of the way until asked for. */
export function InfoTip({ children, title, label = "What does this mean?", side = "top", className, icon: Icon = Info, dark }: { children: ReactNode; title?: ReactNode; label?: string; side?: "top" | "bottom" | "left" | "right"; className?: string; icon?: LucideIcon; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const enter = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(true), 120); };
  const leave = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), 160); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" aria-label={label} onMouseEnter={enter} onMouseLeave={leave} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
          className={cn("inline-grid h-5 w-5 shrink-0 place-items-center rounded-full transition", dark ? "text-forest-200 hover:bg-white/10 hover:text-white" : "text-stone-500 hover:bg-emerald-50 hover:text-emerald-700", open && (dark ? "bg-white/10 text-white" : "bg-emerald-50 text-emerald-700"), className)}>
          <Icon className="h-3.5 w-3.5" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side={side} sideOffset={6} collisionPadding={12} onMouseEnter={enter} onMouseLeave={leave} onClick={(e) => e.stopPropagation()} onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-[95] max-w-[280px] rounded-2xl bg-forest-900 px-3.5 py-3 text-left text-xs font-normal leading-relaxed text-forest-50 shadow-2xl shadow-forest-950/30 outline-none">
          {title && <p className="mb-1 text-[13px] font-semibold text-white">{title}</p>}
          {children}
          <Popover.Arrow className="fill-forest-900" width={12} height={6} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function GuideButton({ guide, className }: { guide: PageGuide; className?: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-forest-800 transition hover:border-emerald-300 hover:bg-emerald-50/60 data-[state=open]:border-emerald-300 data-[state=open]:bg-emerald-50", className)}>
          <CircleHelp className="h-4 w-4 text-emerald-700" />How this page works
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="z-[95] w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-3xl border border-line bg-white shadow-2xl shadow-forest-950/15 outline-none">
          <div className="bg-forest-900 px-5 py-4 text-white">
            <p className="text-xs font-semibold text-sprout-300">Quick guide</p>
            <p className="mt-1 font-display text-xl font-semibold">{guide.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-forest-100">{guide.intro}</p>
          </div>
          <ol className="space-y-3 px-5 py-4">
            {guide.steps.map((s, i) => (
              <li key={s} className="flex gap-3 text-[13px] leading-snug text-stone-700"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sprout-200 text-[11px] font-bold text-forest-900">{i + 1}</span><span className="pt-0.5">{s}</span></li>
            ))}
          </ol>
          <Popover.Close className="block w-full border-t border-line bg-canvas/60 px-5 py-3 text-center text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Got it</Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function PageHeader({ title, description, actions, eyebrow, guide, display }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; guide?: PageGuide; display?: boolean }) {
  return (
    <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className={cn("tracking-tight text-forest-900", display ? "font-display text-[30px] font-semibold leading-[1.1] sm:text-[36px]" : "text-[24px] font-bold leading-tight sm:text-[28px]")}>{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-stone-500">{description}</p>}
      </div>
      {(actions || guide) && <div className="flex flex-wrap items-center gap-2">{guide && <GuideButton guide={guide} />}{actions}</div>}
    </div>
  );
}

export function SectionTitle({ title, description, action, className, info }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string; info?: ReactNode }) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-2", className)}>
      <div className="min-w-0">
        <h2 className="flex items-center gap-1.5 text-base font-bold text-forest-900">{title}{info && <InfoTip>{info}</InfoTip>}</h2>
        {description && <p className="mt-0.5 text-xs text-stone-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Callout({ tone = "blue", icon, title, children, className, action }: { tone?: Tone; icon?: LucideIcon; title?: ReactNode; children?: ReactNode; className?: string; action?: ReactNode }) {
  const Icon = icon ?? (tone === "red" ? XCircle : tone === "amber" ? AlertTriangle : tone === "green" ? CheckCircle2 : Info);
  return (
    <div role={tone === "red" ? "alert" : undefined} className={cn("flex flex-col gap-3 rounded-2xl p-3.5 ring-1 ring-inset sm:flex-row sm:items-start", TONES[tone].soft, TONES[tone].ring, className)}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", TONES[tone].text)} />
        <div className="min-w-0 flex-1 text-xs leading-relaxed text-stone-700">
          {title && <p className="mb-0.5 text-[13px] font-semibold text-forest-900">{title}</p>}
          {children}
        </div>
      </div>
      {action && <div className="shrink-0 pl-7 sm:pl-0">{action}</div>}
    </div>
  );
}

export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  const palette = ["bg-emerald-100 text-emerald-800", "bg-sky-100 text-sky-800", "bg-amber-100 text-amber-800", "bg-violet-100 text-violet-800", "bg-rose-100 text-rose-800", "bg-sprout-200 text-forest-900"];
  const idx = name.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length;
  return <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-full font-bold", palette[idx], className)} style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials(name)}</span>;
}

export function Progress({ value, tone = "green", className, size = "md" }: { value: number; tone?: Tone; className?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <div className={cn("w-full overflow-hidden rounded-full bg-forest-900/[0.07]", size === "sm" ? "h-1.5" : size === "lg" ? "h-3" : "h-2", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all duration-700", TONES[tone].dot)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** Stat tile: a plain label, one big number, a short hint — and an optional (i) for the details. */
export function Metric({ label, value, unit, icon: Icon, tone = "green", hint, footer, onClick, className, info }: { label: string; value: ReactNode; unit?: string; icon?: LucideIcon; tone?: Tone; hint?: ReactNode; footer?: ReactNode; onClick?: () => void; className?: string; info?: ReactNode }) {
  return (
    <Card onClick={onClick} className={cn("p-3.5 sm:p-4", className)} label={onClick ? label : undefined}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1 text-xs font-semibold leading-snug text-stone-500">{label}{info && <InfoTip>{info}</InfoTip>}</p>
        {Icon && <ToneIcon icon={Icon} tone={tone} size="sm" />}
      </div>
      <p className="ss-metric tabular mt-1 text-[22px] font-bold leading-tight tracking-tight text-forest-900 sm:text-[26px]">{value}{unit && <span className="ml-1 text-sm font-semibold text-stone-500">{unit}</span>}</p>
      {hint && <div className="mt-0.5 text-[11px] leading-snug text-stone-500">{hint}</div>}
      {footer && <div className="mt-3 border-t border-line pt-2.5 text-[11px] text-stone-500">{footer}</div>}
    </Card>
  );
}

export function KV({ items, cols = 2, className }: { items: [ReactNode, ReactNode][]; cols?: 1 | 2 | 3; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3", className)}>
      {items.map(([k, val], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-[11px] font-medium text-stone-500">{k}</dt>
          <dd className="mt-0.5 break-words text-sm font-semibold text-forest-900">{val}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Simple label/value rows used inside detail panels. */
export function Rows({ rows, className }: { rows: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-line rounded-2xl border border-line bg-white px-4", className)}>
      {rows.map(([k, val], i) => <div key={i} className="flex items-start justify-between gap-4 py-2.5"><dt className="shrink-0 text-xs text-stone-500">{k}</dt><dd className="min-w-0 text-right text-[13px] font-semibold text-forest-900">{val}</dd></div>)}
    </dl>
  );
}

/** Collapsible area for technical details — closed by default. */
export function Disclosure({ title = "Technical details", children, defaultOpen, className }: { title?: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className={cn("rounded-2xl border border-line bg-canvas/50", className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13px] font-semibold text-forest-800">
        {title}<ChevronDown className={cn("h-4 w-4 shrink-0 text-stone-500 transition", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden"><div className="px-4 pb-4">{children}</div></motion.div>}
      </AnimatePresence>
    </div>
  );
}

/** Generic list row with an icon, two lines of text and an optional right side. */
export function ListRow({ icon, tone = "green", title, sub, right, onClick, className, chevron }: { icon?: LucideIcon; tone?: Tone; title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void; className?: string; chevron?: boolean }) {
  return (
    <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={onClick ? activate(onClick) : undefined}
      className={cn("flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left", onClick && "cursor-pointer transition hover:border-emerald-200 hover:bg-emerald-50/30", className)}>
      {icon && <ToneIcon icon={icon} tone={tone} size="sm" />}
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-forest-900">{title}</p>{sub && <p className="truncate text-xs text-stone-500">{sub}</p>}</div>
      {right}
      {chevron && <ChevronRight className="h-4 w-4 shrink-0 text-stone-300" />}
    </div>
  );
}

/**
 * Wizard progress. Every step gets an equal column with its full label underneath, so labels wrap instead of truncating.
 * `framed` wraps the track in a card with "Step X of N", the current step title and an optional plain-language hint.
 */
export function Stepper({ steps, current, className, hints, framed }: { steps: string[]; current: number; className?: string; hints?: string[]; framed?: boolean }) {
  const track = (
    <ol className="grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Progress">
      {steps.map((s, i) => {
        const done = i < current, on = i === current;
        return (
          <li key={s} className="relative flex flex-col items-center px-1 text-center" aria-current={on ? "step" : undefined}>
            {i < steps.length - 1 && (
              // Runs from just right of this circle to just left of the next one (columns are equal width).
              <span aria-hidden="true" className="absolute top-[15px] h-0.5 overflow-hidden rounded-full bg-stone-200" style={{ left: "calc(50% + 24px)", right: "calc(-50% + 24px)" }}>
                <span className={cn("block h-full rounded-full bg-emerald-500 transition-[width] duration-500 ease-out", done ? "w-full" : "w-0")} />
              </span>
            )}
            <span className={cn("relative grid h-8 w-8 place-items-center rounded-full text-xs font-bold transition-all duration-300",
              done ? "bg-emerald-600 text-white shadow-[0_6px_14px_-6px_rgba(4,120,87,0.65)]"
                : on ? "bg-forest-900 text-sprout-300 ring-[5px] ring-sprout-300/45"
                : "bg-white text-stone-500 ring-1 ring-inset ring-stone-300")}>
              {done ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("mt-3 text-[11px] font-semibold leading-snug sm:text-[12.5px]", on ? "text-forest-900" : done ? "text-emerald-700" : "text-stone-500")}>
              {s}{done && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
  if (!framed) return <div className={className}>{track}</div>;
  const shown = Math.min(current, steps.length - 1);
  const pct = Math.round((Math.min(current, steps.length) / steps.length) * 100);
  return (
    <section aria-label="Your progress" className={cn("rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(14,42,32,0.04),0_14px_32px_-26px_rgba(14,42,32,0.3)] ring-1 ring-line sm:px-7 sm:py-6", className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-emerald-700">Step {shown + 1} of {steps.length}</p>
          <p className="mt-1.5 font-display text-[22px] font-semibold leading-tight text-forest-900">{steps[shown]}</p>
          {hints?.[shown] && <p className="mt-1 text-sm leading-relaxed text-stone-600">{hints[shown]}</p>}
        </div>
        <span className="tabular shrink-0 rounded-full bg-sprout-100 px-3 py-1 text-xs font-bold text-forest-800 ring-1 ring-sprout-300/70">{pct}% done</span>
      </div>
      <div className="mt-5 border-t border-dashed border-line pt-5">{track}</div>
    </section>
  );
}

/** Flow strip: shows how work moves from one stage (or role) to the next. */
export interface PipelineStep { label: string; value: ReactNode; hint?: ReactNode; icon: LucideIcon; tone?: Tone; onClick?: () => void; info?: ReactNode }
export function Pipeline({ steps, className, dark }: { steps: PipelineStep[]; className?: string; dark?: boolean }) {
  return (
    <ol className={cn("grid gap-2 sm:grid-flow-col sm:auto-cols-fr", className)}>
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex items-stretch">
          <div role={s.onClick ? "button" : undefined} tabIndex={s.onClick ? 0 : undefined} onClick={s.onClick} onKeyDown={s.onClick ? activate(s.onClick) : undefined}
            className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 transition", dark ? "bg-white/[0.06] text-white hover:bg-white/10" : "border border-line bg-white", s.onClick && "cursor-pointer", s.onClick && !dark && "hover:border-emerald-200 hover:bg-emerald-50/40")}>
            <ToneIcon icon={s.icon} tone={s.tone ?? "green"} size="sm" className={dark ? "bg-white/10 text-sprout-300" : undefined} />
            <div className="min-w-0">
              <p className={cn("flex items-center gap-1 text-[11px] font-semibold", dark ? "text-forest-200" : "text-stone-500")}>{s.label}{s.info && <InfoTip dark={dark}>{s.info}</InfoTip>}</p>
              <p className={cn("tabular truncate text-lg font-bold leading-tight", dark ? "text-white" : "text-forest-900")}>{s.value}</p>
              {s.hint && <p className={cn("truncate text-[11px]", dark ? "text-forest-200/80" : "text-stone-500")}>{s.hint}</p>}
            </div>
          </div>
          {i < steps.length - 1 && <span aria-hidden="true" className={cn("absolute -right-[13px] top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 place-items-center rounded-full sm:grid", dark ? "bg-forest-800 text-sprout-300" : "bg-canvas text-emerald-600 ring-1 ring-line")}><ArrowRight className="h-3 w-3" /></span>}
        </li>
      ))}
    </ol>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin text-emerald-600", className)} aria-label="Loading" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-forest-900/[0.06]", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-8 w-72" /></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 lg:col-span-2" /><Skeleton className="h-72" /></div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, description, action, compact }: { icon?: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "py-6" : "py-12")}>
      <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50"><Icon className="h-6 w-6" /></span>
      <h2 className="mt-4 text-sm font-bold text-forest-900">{title}</h2>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-stone-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-line bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-500">{children}</kbd>;
}

/* ---------------- Tabs & chips ---------------- */
export function Tabs<T extends string>({ items, value, onChange, className }: { items: { id: T; label: string; count?: number; icon?: LucideIcon }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn("max-w-full", className)}>
      <div className="flex flex-wrap gap-1 rounded-2xl border border-line bg-white p-1 sm:inline-flex sm:rounded-full">
        {items.map((t) => (
          <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition sm:rounded-full sm:px-3.5", value === t.id ? "bg-forest-900 text-white shadow-sm" : "text-stone-500 hover:bg-forest-900/[0.05] hover:text-forest-900")}>
            {t.icon && <t.icon className="h-3.5 w-3.5" />}{t.label}
            {t.count !== undefined && <span className={cn("rounded-full px-1.5 text-[10px] font-bold", value === t.id ? "bg-sprout-300 text-forest-900" : "bg-forest-900/[0.06] text-stone-500")}>{t.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ items, value, onChange, className, size = "md" }: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void; className?: string; size?: "sm" | "md" }) {
  return (
    <div className={cn("inline-flex rounded-full bg-forest-900/[0.06] p-1", className)} role="radiogroup">
      {items.map((t) => (
        <button key={t.id} role="radio" aria-checked={value === t.id} onClick={() => onChange(t.id)} className={cn("flex-1 whitespace-nowrap rounded-full font-semibold transition", size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs", value === t.id ? "bg-white text-forest-900 shadow-sm" : "text-stone-500 hover:text-forest-900")}>{t.label}</button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ options, value, onChange, className }: { options: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} aria-pressed={value === o.id} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", value === o.id ? "border-forest-900 bg-forest-900 text-white" : "border-line bg-white text-stone-600 hover:border-emerald-300")}>
          {o.label}{o.count !== undefined && <span className={cn("ml-1.5", value === o.id ? "text-sprout-300" : "text-stone-500")}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search…", className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
      <input type="search" enterKeyHint="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus} className="h-10 w-full rounded-full border border-line bg-white pl-10 pr-12 text-sm outline-none transition placeholder:text-stone-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10" />
      {value && <button onClick={() => onChange("")} aria-label="Clear search" className="absolute right-0.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-700"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs text-stone-500">
      <span>Page {page} of {pages}</span>
      <div className="flex gap-1">
        <IconButton size="sm" icon={ChevronLeft} label="Previous page" onClick={() => onChange(Math.max(1, page - 1))} />
        <IconButton size="sm" icon={ChevronRight} label="Next page" onClick={() => onChange(Math.min(pages, page + 1))} />
      </div>
    </div>
  );
}

/* ---------------- Forms ---------------- */
export function Field({ label, hint, error, required, htmlFor, children, className, optional, info }: { label: ReactNode; hint?: ReactNode; error?: string; required?: boolean; optional?: boolean; htmlFor?: string; children: ReactNode; className?: string; info?: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-center gap-1 text-[13px] font-semibold text-forest-900">
        {label}{required && <span className="text-red-500" aria-hidden="true">*</span>}{optional && <span className="font-normal text-stone-500">(optional)</span>}{info && <InfoTip>{info}</InfoTip>}
      </label>
      {children}
      {error ? <p id={htmlFor ? `${htmlFor}-err` : undefined} className="mt-1.5 flex items-center gap-1 text-xs text-red-600"><AlertTriangle className="h-3 w-3 shrink-0" />{error}</p> : hint ? <p className="mt-1.5 text-xs text-stone-500">{hint}</p> : null}
    </div>
  );
}

export const inputCls = (error?: string | boolean) => cn("h-12 w-full rounded-xl border bg-white px-3.5 text-base text-forest-900 outline-none transition placeholder:text-stone-400 focus:ring-4 disabled:cursor-not-allowed disabled:bg-stone-50 disabled:text-stone-500 sm:h-11 sm:text-sm", error ? "border-red-400 focus:border-red-500 focus:ring-red-500/10" : "border-line focus:border-emerald-500 focus:ring-emerald-500/10");

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { error?: string }>(function Input({ error, className, id, ...rest }, ref) {
  return <input ref={ref} id={id} aria-invalid={!!error || undefined} aria-describedby={error && id ? `${id}-err` : undefined} className={cn(inputCls(error), className)} {...rest} />;
});

export function Select({ error, className, children, id, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { error?: string }) {
  return <select id={id} aria-invalid={!!error || undefined} className={cn(inputCls(error), "pr-8", className)} {...rest}>{children}</select>;
}

export function Textarea({ error, className, id, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string }) {
  return <textarea id={id} aria-invalid={!!error || undefined} aria-describedby={error && id ? `${id}-err` : undefined} className={cn(inputCls(error), "h-auto min-h-[92px] py-2.5 leading-relaxed", className)} {...rest} />;
}

export function PasswordInput({ error, id, ...rest }: InputHTMLAttributes<HTMLInputElement> & { error?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} error={error} type={show ? "text" : "password"} className="pr-12" {...rest} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-stone-500 hover:bg-stone-100 sm:right-2 sm:h-8 sm:w-8">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-semibold text-forest-900">{label}</span>
        {description && <span className="mt-0.5 block text-xs font-normal text-stone-500">{description}</span>}
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50", checked ? "bg-emerald-600" : "bg-stone-300")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, description, error }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; error?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded accent-emerald-600" />
        <span className="text-sm font-medium text-forest-900">{label}{description && <span className="block text-xs font-normal text-stone-500">{description}</span>}</span>
      </label>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Big tappable checklist item (cleaning checklist, confirmations). */
export function CheckTile({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} className={cn("flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition", checked ? "border-emerald-300 bg-emerald-50" : "border-line bg-white hover:border-emerald-200")}>
      <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition", checked ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-300")}>{checked && <Check className="h-3.5 w-3.5" />}</span>
      <span className="min-w-0"><span className="block text-sm font-semibold text-forest-900">{label}</span>{description && <span className="block text-xs text-stone-500">{description}</span>}</span>
    </button>
  );
}

export function OtpInput({ value, onChange, onComplete, length = 6, error, autoFocus = true, disabled }: { value: string; onChange: (v: string) => void; onComplete?: (code: string) => void; length?: number; error?: boolean; autoFocus?: boolean; disabled?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const lastCompleted = useRef("");
  useEffect(() => { if (autoFocus) refs.current[0]?.focus(); }, [autoFocus]);
  useEffect(() => {
    const clean = value.replace(/\D/g, "");
    if (clean.length < length) {
      lastCompleted.current = "";
    }
  }, [value, length]);
  const triggerIfComplete = (next: string) => {
    const clean = next.replace(/\D/g, "");
    if (onComplete && !disabled && clean.length === length && clean !== lastCompleted.current) {
      lastCompleted.current = clean;
      onComplete(clean);
    }
  };
  const set = (i: number, ch: string) => {
    const arr = value.padEnd(length, " ").split("");
    arr[i] = ch || " ";
    const next = arr.join("").replace(/\s+$/, "");
    onChange(next);
    triggerIfComplete(next);
  };
  return (
    <div className="flex justify-between gap-2" role="group" aria-label="One-time verification code">
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={value[i]?.trim() ?? ""}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          maxLength={i === 0 ? length : 1}
          enterKeyHint={i === length - 1 ? "done" : "next"}
          onFocus={e => e.currentTarget.select()}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            // Mobile OTP autofill sends the full code in a single input event.
            if (i === 0 && digits.length > 1) {
              onChange(digits.slice(0, length));
              refs.current[Math.min(digits.length, length - 1)]?.focus();
              return;
            }
            set(i, digits);
            if (digits && i < length - 1) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => { if (e.key === "Backspace" && !value[i]?.trim() && i > 0) refs.current[i - 1]?.focus(); if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus(); if (e.key === "ArrowRight" && i < length - 1) refs.current[i + 1]?.focus(); }}
          onPaste={(e) => { const p = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length); if (p) { e.preventDefault(); onChange(p); refs.current[Math.min(p.length, length - 1)]?.focus(); triggerIfComplete(p); } }}
          className={cn("h-12 w-full min-w-0 rounded-xl border bg-white text-center font-mono text-lg font-semibold text-forest-900 outline-none transition focus:ring-4", error ? "border-red-400 focus:ring-red-500/10" : "border-line focus:border-emerald-500 focus:ring-emerald-500/10")}
        />
      ))}
    </div>
  );
}

/* ---------------- Tables ---------------- */
// Keep the same cells, actions and focus order when the table stacks on phones.
// Permission groups use keyed fragments and a full-width heading row.
function labelCells(rows: ReactNode, head: ReactNode[]): ReactNode {
  return Children.map(rows, row => {
    if (!isValidElement<{children?: ReactNode}>(row)) return row;
    if (row.type === Fragment) return cloneElement(row, {}, labelCells(row.props.children, head));
    if (row.type !== 'tr') return row;
    let column = 0;
    const cells = Children.map(row.props.children, cell => {
      if (!isValidElement<{children?: ReactNode; colSpan?: number}>(cell) || cell.type !== 'td') return cell;
      const label = head[column];
      column += cell.props.colSpan ?? 1;
      if (cell.props.colSpan || !label) return cell;
      return cloneElement(cell, {},
        <span className="ss-column" aria-hidden="true">{label}</span>,
        <div className="ss-value">{cell.props.children}</div>);
    });
    return cloneElement(row, {}, cells);
  });
}

export function Table({ head, children, minWidth = 640, className }: { head: ReactNode[]; children: ReactNode; minWidth?: number; className?: string }) {
  return (
    <div className={cn("ss-records overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]", className)} role="region" aria-label={head.filter(Boolean).join(", ")} tabIndex={0}>
      <table className="w-full text-left text-xs" style={{ minWidth }}>
        <thead className="bg-canvas/70 text-[10px] uppercase tracking-[0.08em] text-stone-500">
          <tr>{head.map((h, i) => <th key={i} scope="col" className="whitespace-nowrap px-4 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line text-stone-600">{labelCells(children, head)}</tbody>
      </table>
    </div>
  );
}

/* ---------------- Overlays ---------------- */
export function useDialogBehavior(open: boolean, onClose: () => void, ref: RefObject<HTMLDivElement | null>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>("[data-autofocus], input:not([disabled]), select, textarea, button:not([data-close])");
      (el ?? ref.current)?.focus();
    }, 30);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); closeRef.current(); }
      if (e.key === "Tab" && ref.current) {
        const f = Array.from(ref.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])"));
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, [open, ref]);
}

export function Modal({ open, onClose, title, description, icon: Icon, iconTone = "green", size = "md", children, footer }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; icon?: LucideIcon; iconTone?: Tone; size?: "sm" | "md" | "lg" | "xl"; children?: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogBehavior(open, onClose, ref);
  const w = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size];
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-forest-950/50 backdrop-blur-[3px] sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} initial={{ y: 32, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 24, opacity: 0, scale: 0.98 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className={cn("flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl outline-none sm:rounded-[28px]", w)}>
            <div className="flex items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
              {Icon && <ToneIcon icon={Icon} tone={iconTone} />}
              <div className="min-w-0 flex-1 pt-0.5">
                <h2 id={titleId} className="text-[17px] font-bold leading-snug text-forest-900">{title}</h2>
                {description && <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{description}</p>}
              </div>
              <button data-close type="button" onClick={onClose} aria-label="Close dialog" className="-mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-100 sm:h-9 sm:w-9"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-2 sm:px-6">{children}</div>
            {footer && <div className="ss-dialog-actions flex flex-wrap justify-end gap-2 border-t border-line bg-canvas/50 px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = "max-w-xl", hero }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string; hero?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogBehavior(open, onClose, ref);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[65] flex justify-end bg-forest-950/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", stiffness: 340, damping: 36 }} className={cn("flex h-dvh w-full flex-col bg-canvas shadow-2xl outline-none sm:m-2 sm:h-[calc(100dvh-16px)] sm:overflow-hidden sm:rounded-[28px]", width)}>
            <div className="flex items-start gap-3 border-b border-line bg-white px-5 py-4 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4">
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-[17px] font-bold text-forest-900">{title}</h2>
                {subtitle && <div className="mt-0.5 text-xs text-stone-500">{subtitle}</div>}
              </div>
              <button data-close onClick={onClose} aria-label="Close panel" className="grid h-11 w-11 place-items-center rounded-full text-stone-500 hover:bg-stone-100 sm:h-9 sm:w-9"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{hero}<div className="px-5 py-5">{children}</div></div>
            {footer && <div className="ss-dialog-actions flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-3.5">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------------- Toasts ---------------- */
type ToastTone = "success" | "error" | "info" | "warning";
interface ToastItem { id: number; title: string; description?: string; tone: ToastTone }
const ToastCtx = createContext<(t: { title: string; description?: string; tone?: ToastTone }) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((t: { title: string; description?: string; tone?: ToastTone }) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, tone: "success", ...t }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4800);
  }, []);
  const icon = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
  const color = { success: "text-sprout-300", error: "text-red-400", info: "text-sky-300", warning: "text-amber-300" };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="ss-toasts pointer-events-none fixed inset-x-3 bottom-20 z-[90] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:w-96 lg:bottom-5">
        <AnimatePresence>
          {items.map((t) => {
            const I = icon[t.tone];
            return (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} className="pointer-events-auto flex w-full items-start gap-3 rounded-2xl bg-forest-900 p-3.5 text-white shadow-2xl shadow-forest-950/30">
                <I className={cn("mt-0.5 h-5 w-5 shrink-0", color[t.tone])} />
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{t.title}</p>{t.description && <p className="mt-0.5 text-xs leading-relaxed text-forest-100">{t.description}</p>}</div>
                <button onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))} aria-label="Dismiss notification" className="rounded-full p-0.5 text-forest-200 hover:text-white"><X className="h-4 w-4" /></button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------------- Confirmation dialogs ---------------- */
interface ConfirmOpts { title: string; description?: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: "primary" | "danger"; icon?: LucideIcon }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} size="sm" title={state?.title ?? ""} icon={state?.icon ?? (state?.tone === "danger" ? AlertTriangle : CheckCircle2)} iconTone={state?.tone === "danger" ? "red" : "green"}
        footer={<><Button variant="outline" size="sm" onClick={() => close(false)}>{state?.cancelLabel ?? "Cancel"}</Button><Button size="sm" variant={state?.tone === "danger" ? "danger" : "primary"} onClick={() => close(true)} data-autofocus>{state?.confirmLabel ?? "Confirm"}</Button></>}>
        <div className="text-sm leading-relaxed text-stone-600">{state?.description}</div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

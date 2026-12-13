import { useCallback, useEffect, useRef, useState } from "react";

/* ---------- Minimal path router (history API) ---------- */
const NAV_EVENT = "sproutsync:navigate";

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (typeof window === "undefined") return;
  const current = window.location.pathname + window.location.search;
  if (current !== to) {
    if (opts.replace) window.history.replaceState({}, "", to);
    else window.history.pushState({}, "", to);
  }
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function useRoute() {
  const read = () => (typeof window === "undefined" ? "/" : window.location.pathname.replace(/\/+$/, "") || "/");
  const [path, setPath] = useState(read);
  useEffect(() => {
    const sync = () => setPath(read());
    window.addEventListener("popstate", sync);
    window.addEventListener(NAV_EVENT, sync);
    // A child can redirect on first mount before this listener exists; re-read so that navigation isn't missed.
    sync();
    return () => { window.removeEventListener("popstate", sync); window.removeEventListener(NAV_EVENT, sync); };
  }, []);
  return path;
}

export function useSearchParam(name: string) {
  const read = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(name));
  const [value, setValue] = useState(read);
  useEffect(() => {
    const sync = () => setValue(read());
    window.addEventListener("popstate", sync);
    window.addEventListener(NAV_EVENT, sync);
    sync();
    return () => { window.removeEventListener("popstate", sync); window.removeEventListener(NAV_EVENT, sync); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return value;
}

/* ---------- Clock ---------- */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

/* ---------- Countdown (OTP resend / expiry) ---------- */
export function useCountdown(initial: number) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, restart: (s = initial) => setLeft(s) };
}

/* ---------- Session idle timer: warn, then expire ---------- */
export function useIdleTimer({ timeoutMs, warnMs = 60000, enabled, onTimeout }: { timeoutMs: number; warnMs?: number; enabled: boolean; onTimeout: () => void }) {
  const last = useRef(Date.now());
  const [warning, setWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.round(warnMs / 1000));
  const warningRef = useRef(false);
  const timeoutRef = useRef(onTimeout);
  timeoutRef.current = onTimeout;

  useEffect(() => {
    if (!enabled) { setWarning(false); warningRef.current = false; return; }
    last.current = Date.now();
    const mark = () => { if (!warningRef.current) last.current = Date.now(); };
    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel"];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const t = setInterval(() => {
      const idle = Date.now() - last.current;
      if (idle >= timeoutMs) { warningRef.current = false; setWarning(false); timeoutRef.current(); last.current = Date.now(); return; }
      const inWarn = idle >= timeoutMs - warnMs;
      if (inWarn !== warningRef.current) { warningRef.current = inWarn; setWarning(inWarn); }
      if (inWarn) setSecondsLeft(Math.ceil((timeoutMs - idle) / 1000));
    }, 500);
    return () => { events.forEach((e) => window.removeEventListener(e, mark)); clearInterval(t); };
  }, [enabled, timeoutMs, warnMs]);

  const stay = useCallback(() => { last.current = Date.now(); warningRef.current = false; setWarning(false); }, []);
  const preview = useCallback(() => { last.current = Date.now() - (timeoutMs - warnMs) - 50; }, [timeoutMs, warnMs]);
  return { warning, secondsLeft, stay, preview };
}

/* ---------- Keyboard shortcut ---------- */
export function useHotkey(key: string, handler: (e: KeyboardEvent) => void, meta = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== key.toLowerCase()) return;
      if (meta && !(e.metaKey || e.ctrlKey)) return;
      ref.current(e);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [key, meta]);
}

/* ---------- Outside click ---------- */
export function useOutside<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open, onClose]);
  return ref;
}

/* ---------- Simulated latency for honest loading states ---------- */
export const wait = (ms = 700) => new Promise((r) => setTimeout(r, ms));

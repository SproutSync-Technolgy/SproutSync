import { useCallback, useEffect, useMemo, useState } from "react";
import { navigate } from "./hooks";

/* ------------------------------------------------------------------ */
/* Structured keyword query parser (GitHub / Linear / Polaris style)   */
/* Supports: role:grower status:pending -status:archived               */
/*           city:"Caloocan North" serial:ESP32-01 after:2026-12-01    */
/* ------------------------------------------------------------------ */

export interface ParsedToken {
  key: string;
  value: string;
  negated: boolean;
  raw: string;
}

export interface ParsedQuery {
  text: string;
  tokens: ParsedToken[];
  include: Record<string, string[]>;
  exclude: Record<string, string[]>;
}

const KNOWN_KEYS = new Set([
  "role",
  "status",
  "city",
  "province",
  "serial",
  "paired",
  "has",
  "2fa",
  "mfa",
  "verified",
  "severity",
  "actor",
  "action",
  "outcome",
  "kind",
  "after",
  "before",
]);

const ROLE_ALIASES: Record<string, string> = {
  grower: "operator",
  growers: "operator",
  operator: "operator",
  operators: "operator",
  evaluator: "evaluator",
  evaluators: "evaluator",
  admin: "admin",
  admins: "admin",
  superadmin: "superadmin",
};

export function normalizeFilterValue(key: string, value: string): string {
  const clean = value.trim().toLowerCase();
  if (key === "role" && ROLE_ALIASES[clean]) return ROLE_ALIASES[clean];
  if (key === "paired") {
    if (["yes", "true", "1"].includes(clean)) return "true";
    if (["no", "false", "0"].includes(clean)) return "false";
  }
  return clean;
}

export function parseSearchQuery(raw: string): ParsedQuery {
  const tokens: ParsedToken[] = [];
  const include: Record<string, string[]> = {};
  const exclude: Record<string, string[]> = {};
  const textParts: string[] = [];

  const regex = /(-?[a-z0-9]+):(?:"([^"]+)"|'([^']+)'|(\S+))|(?:"([^"]+)")|(\S+)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(raw)) !== null) {
    if (m[1]) {
      const negated = m[1].startsWith("-");
      const key = (negated ? m[1].slice(1) : m[1]).toLowerCase();
      const val = (m[2] ?? m[3] ?? m[4] ?? "").trim();
      if (KNOWN_KEYS.has(key) && val) {
        const canonicalKey = key === "mfa" ? "2fa" : key;
        const normVal = normalizeFilterValue(canonicalKey, val);
        const token: ParsedToken = { key: canonicalKey, value: normVal, negated, raw: m[0] };
        tokens.push(token);
        const bucket = negated ? exclude : include;
        (bucket[canonicalKey] ||= []).push(normVal);
        continue;
      }
      textParts.push(m[0]);
    } else {
      textParts.push(m[5] ?? m[6] ?? "");
    }
  }

  return {
    text: textParts.join(" ").trim(),
    tokens,
    include,
    exclude,
  };
}

export function formatTokenRaw(key: string, value: string, negated = false): string {
  const safeVal = /\s/.test(value) ? `"${value}"` : value;
  return `${negated ? "-" : ""}${key}:${safeVal}`;
}

export function removeSearchToken(raw: string, target: ParsedToken): string {
  const idx = raw.indexOf(target.raw);
  if (idx === -1) return raw;
  return `${raw.slice(0, idx)} ${raw.slice(idx + target.raw.length)}`.replace(/\s+/g, " ").trim();
}

export function upsertSearchToken(raw: string, key: string, value: string, negated = false): string {
  const parsed = parseSearchQuery(raw);
  const norm = normalizeFilterValue(key, value);
  const exists = parsed.tokens.some(
    (t) => t.key === key && t.value === norm && t.negated === negated,
  );
  if (exists) return raw.trim();
  const next = formatTokenRaw(key, value, negated);
  return raw.trim() ? `${raw.trim()} ${next}` : next;
}

export function matchesStructuredQuery(
  parsed: ParsedQuery,
  record: {
    text: string;
    fields?: Record<string, string | boolean | null | undefined>;
    date?: string | null;
  },
): boolean {
  if (parsed.text) {
    const hay = record.text.toLowerCase();
    const words = parsed.text.toLowerCase().split(/\s+/).filter(Boolean);
    for (const w of words) {
      if (!hay.includes(w)) return false;
    }
  }

  const fields = record.fields ?? {};
  const readField = (key: string): string => {
    const rawVal = fields[key];
    if (rawVal === undefined || rawVal === null) return "";
    if (typeof rawVal === "boolean") return rawVal ? "true" : "false";
    return String(rawVal).toLowerCase();
  };

  const recordDate = record.date ? new Date(record.date).getTime() : NaN;

  for (const [key, vals] of Object.entries(parsed.include)) {
    if (key === "after") {
      if (Number.isNaN(recordDate)) return false;
      const bound = new Date(vals[0]).getTime();
      if (!Number.isNaN(bound) && recordDate < bound) return false;
      continue;
    }
    if (key === "before") {
      if (Number.isNaN(recordDate)) return false;
      const bound = new Date(`${vals[0]}T23:59:59.999Z`).getTime();
      if (!Number.isNaN(bound) && recordDate > bound) return false;
      continue;
    }
    const fieldVal = readField(key);
    const matched = vals.some((v) => {
      if (key === "city" || key === "province" || key === "serial" || key === "actor" || key === "action") {
        return fieldVal.includes(v);
      }
      return fieldVal === v || fieldVal.split(",").includes(v);
    });
    if (!matched) return false;
  }

  for (const [key, vals] of Object.entries(parsed.exclude)) {
    const fieldVal = readField(key);
    const matched = vals.some((v) => {
      if (key === "city" || key === "province" || key === "serial" || key === "actor" || key === "action") {
        return fieldVal.includes(v);
      }
      return fieldVal === v || fieldVal.split(",").includes(v);
    });
    if (matched) return false;
  }

  return true;
}

/* ------------------------------------------------------------------ */
/* URL-synchronized state helpers                                      */
/* ------------------------------------------------------------------ */

function readSearchParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function updateUrlParams(
  patch: Record<string, string | number | null | undefined>,
  opts: { replace?: boolean } = { replace: true },
) {
  if (typeof window === "undefined") return;
  const params = readSearchParams();
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === "") params.delete(k);
    else params.set(k, String(v));
  }
  const qs = params.toString();
  const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
  navigate(next, { replace: opts.replace ?? true });
}

export function useUrlParam<T extends string>(
  key: string,
  defaultValue: T,
  allowed?: readonly T[],
): [T, (next: T, opts?: { replace?: boolean; resetPage?: boolean }) => void] {
  const read = useCallback((): T => {
    const raw = readSearchParams().get(key);
    if (!raw) return defaultValue;
    if (allowed && !allowed.includes(raw as T)) return defaultValue;
    return raw as T;
  }, [key, defaultValue, allowed]);

  const [value, setValue] = useState<T>(read);

  useEffect(() => {
    const sync = () => setValue(read());
    window.addEventListener("popstate", sync);
    window.addEventListener("sproutsync:navigate", sync);
    sync();
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("sproutsync:navigate", sync);
    };
  }, [read]);

  const set = useCallback(
    (next: T, opts?: { replace?: boolean; resetPage?: boolean }) => {
      setValue(next);
      const patch: Record<string, string | null> = {
        [key]: next === defaultValue ? null : next,
      };
      if (opts?.resetPage) patch.page = null;
      updateUrlParams(patch, { replace: opts?.replace ?? true });
    },
    [key, defaultValue],
  );

  return [value, set];
}

export interface UrlTableState {
  q: string;
  debouncedQ: string;
  parsed: ParsedQuery;
  page: number;
  limit: number;
  sort: string;
  setQ: (next: string) => void;
  setPage: (next: number) => void;
  setLimit: (next: number) => void;
  setSort: (next: string) => void;
  toggleSort: (field: string) => void;
  addToken: (key: string, value: string, negated?: boolean) => void;
  removeToken: (token: ParsedToken) => void;
  clearQuery: () => void;
}

export function useUrlTableState(opts?: {
  defaultLimit?: number;
  defaultSort?: string;
  debounceMs?: number;
  paramPrefix?: string;
}): UrlTableState {
  const defaultLimit = opts?.defaultLimit ?? 25;
  const defaultSort = opts?.defaultSort ?? "";
  const debounceMs = opts?.debounceMs ?? 200;
  const p = opts?.paramPrefix ? `${opts.paramPrefix}_` : "";

  const kQ = `${p}q`;
  const kPage = `${p}page`;
  const kLimit = `${p}limit`;
  const kSort = `${p}sort`;

  const readAll = useCallback(() => {
    const sp = readSearchParams();
    const rawPage = Number(sp.get(kPage));
    const rawLimit = Number(sp.get(kLimit));
    return {
      q: sp.get(kQ) ?? "",
      page: Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1,
      limit: [10, 20, 25, 50, 100].includes(rawLimit) ? rawLimit : defaultLimit,
      sort: sp.get(kSort) ?? defaultSort,
    };
  }, [kQ, kPage, kLimit, kSort, defaultLimit, defaultSort]);

  const [state, setState] = useState(readAll);
  const [debouncedQ, setDebouncedQ] = useState(state.q);

  useEffect(() => {
    const sync = () => setState(readAll());
    window.addEventListener("popstate", sync);
    window.addEventListener("sproutsync:navigate", sync);
    sync();
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("sproutsync:navigate", sync);
    };
  }, [readAll]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(state.q), debounceMs);
    return () => window.clearTimeout(t);
  }, [state.q, debounceMs]);

  const parsed = useMemo(() => parseSearchQuery(debouncedQ), [debouncedQ]);

  const setQ = useCallback(
    (next: string) => {
      setState((s) => ({ ...s, q: next, page: 1 }));
      updateUrlParams({ [kQ]: next.trim() ? next : null, [kPage]: null }, { replace: true });
    },
    [kQ, kPage],
  );

  const setPage = useCallback(
    (next: number) => {
      const safe = Math.max(1, Math.floor(next));
      setState((s) => ({ ...s, page: safe }));
      updateUrlParams({ [kPage]: safe === 1 ? null : safe }, { replace: true });
    },
    [kPage],
  );

  const setLimit = useCallback(
    (next: number) => {
      setState((s) => ({ ...s, limit: next, page: 1 }));
      updateUrlParams({ [kLimit]: next === defaultLimit ? null : next, [kPage]: null }, { replace: true });
    },
    [kLimit, kPage, defaultLimit],
  );

  const setSort = useCallback(
    (next: string) => {
      setState((s) => ({ ...s, sort: next, page: 1 }));
      updateUrlParams({ [kSort]: next === defaultSort ? null : next, [kPage]: null }, { replace: true });
    },
    [kSort, kPage, defaultSort],
  );

  const toggleSort = useCallback(
    (field: string) => {
      const [curField, curDir] = state.sort.split(":");
      const next = curField === field && curDir === "asc" ? `${field}:desc` : `${field}:asc`;
      setSort(next);
    },
    [state.sort, setSort],
  );

  const addToken = useCallback(
    (key: string, value: string, negated = false) => {
      setQ(upsertSearchToken(state.q, key, value, negated));
    },
    [state.q, setQ],
  );

  const removeToken = useCallback(
    (token: ParsedToken) => {
      setQ(removeSearchToken(state.q, token));
    },
    [state.q, setQ],
  );

  const clearQuery = useCallback(() => {
    setQ("");
  }, [setQ]);

  return {
    q: state.q,
    debouncedQ,
    parsed,
    page: state.page,
    limit: state.limit,
    sort: state.sort,
    setQ,
    setPage,
    setLimit,
    setSort,
    toggleSort,
    addToken,
    removeToken,
    clearQuery,
  };
}

/* ------------------------------------------------------------------ */
/* Persisted UI preference helper (sidebar rail, density, recents)     */
/* ------------------------------------------------------------------ */

export function usePersistedState<T>(storageKey: string, defaultValue: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [val, setVal] = useState<T>(() => {
    if (typeof window === "undefined") return defaultValue;
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T) : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setVal((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(resolved));
        } catch {
          /* ignore quota/private mode errors */
        }
        return resolved;
      });
    },
    [storageKey],
  );

  return [val, set];
}

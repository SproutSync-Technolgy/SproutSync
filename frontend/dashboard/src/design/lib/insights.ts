import { fmtShort, type DB } from "./core";
import { operatorRating } from "./store";
import { dayKey } from "./fixtures";

/*
 * Lightweight trend summaries for every role. Each series runs oldest → newest and carries the
 * headline value plus the value it's compared against, so a tile can show "up/down vs before".
 */

const DAY = 864e5;
export interface Trend { values: (number | null)[]; labels: string[]; current: number | null; previous: number | null }

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
const round = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const hoursBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3.6e6;

/** The last value and the one before it, skipping empty periods. */
function lastTwo(values: (number | null)[]) {
  const nums = values.filter((x): x is number => x !== null);
  return { current: nums.length ? nums[nums.length - 1] : null, previous: nums.length > 1 ? nums[nums.length - 2] : null };
}

/** Averages the newest n values and the n before them (n is at most 3). */
function recentVsBefore(values: number[]) {
  const n = Math.min(3, Math.floor(values.length / 2));
  if (!n) return { current: values.length ? values[values.length - 1] : null, previous: null };
  return { current: round(avg(values.slice(-n))), previous: round(avg(values.slice(-2 * n, -n))) };
}

/** Items grouped into weekly buckets that end now; index 0 is the oldest week. */
function weekly<T>(items: T[], at: (x: T) => string | undefined, weeks: number, now: number) {
  return Array.from({ length: weeks }, (_, i) => {
    const end = now - (weeks - 1 - i) * 7 * DAY, start = end - 7 * DAY;
    return items.filter((x) => { const t = at(x); if (!t) return false; const ms = new Date(t).getTime(); return ms > start && ms <= end; });
  });
}
const weekLabels = (weeks: number) => Array.from({ length: weeks }, (_, i) => (i === weeks - 1 ? "This week" : `${weeks - 1 - i} wk ago`));

/** Daily traffic for the last `days` full days (today is left out because it's still running). */
function dailyTraffic(db: DB, days: number, pick: (t: DB["traffic"][number]) => number, now: number) {
  const today = dayKey(new Date(now).toISOString());
  const keys = Array.from({ length: days }, (_, i) => dayKey(new Date(now - (days - i) * DAY).toISOString()));
  const values = keys.map((k) => { const t = db.traffic.find((x) => x.day === k); return t ? pick(t) : 0; });
  const todayRow = db.traffic.find((x) => x.day === today);
  return { keys, values, today: todayRow ? pick(todayRow) : 0 };
}

/** Human-friendly duration for turnaround times. */
export const fmtHours = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);
/** Signed change text, e.g. "+0.4" or "−2.1". */
export const signed = (d: number | null, digits = 1, unit = "") => (d === null ? "" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d).toFixed(digits)}${unit}`);
export const delta = (t: Pick<Trend, "current" | "previous">) => (t.current === null || t.previous === null ? null : Math.round((t.current - t.previous) * 100) / 100);

/* ---------------- Grower ---------------- */
export function growerTrends(db: DB, operatorId: string, now = Date.now()) {
  const harvests = db.batches.filter((b) => b.operatorId === operatorId && b.harvest).sort((a, b) => a.harvest!.at.localeCompare(b.harvest!.at)).slice(-10);
  const labels = harvests.map((b) => `${b.id} · ${fmtShort(b.harvest!.at)}`);
  const kg = harvests.map((b) => b.harvest!.marketableKg);
  const rejection = harvests.map((b) => { const h = b.harvest!; const total = h.marketableKg + h.rejectedKg; return total > 0 ? round((h.rejectedKg / total) * 100)! : 0; });

  const rated = db.evaluations.filter((e) => e.operatorId === operatorId && e.status === "completed" && e.rating).sort((a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? ""));
  const running = rated.map((_, i) => round(avg(rated.slice(0, i + 1).map((e) => e.rating ?? 0)))!);
  const overall = operatorRating(db, operatorId).avg;
  const before = rated.length > 3 ? round(avg(rated.slice(0, -3).map((e) => e.rating ?? 0))) : null;

  const views = dailyTraffic(db, 14, (t) => t.storefront[operatorId] ?? 0, now);
  return {
    harvests,
    yield: { values: kg, labels, ...recentVsBefore(kg) } as Trend,
    rejection: { values: rejection, labels, ...recentVsBefore(rejection) } as Trend,
    rating: { values: running, labels: rated.map((e) => e.batchId), current: overall, previous: before } as Trend,
    views: { values: db.traffic.length ? views.values : [], labels: views.keys, current: db.traffic.length ? sum(views.values.slice(-7)) : null, previous: db.traffic.length ? sum(views.values.slice(0, 7)) : null } as Trend,
    viewsToday: views.today,
  };
}

/* ---------------- Evaluator ---------------- */
export function evaluatorTrends(db: DB, evaluatorId: string, now = Date.now(), weeks = 6) {
  const done = db.evaluations.filter((e) => e.evaluatorId === evaluatorId && e.status === "completed" && e.completedAt);
  const buckets = weekly(done, (e) => e.completedAt, weeks, now);
  const labels = weekLabels(weeks);
  const score = buckets.map((b) => round(avg(b.map((e) => e.rating ?? 0))));
  const count = buckets.map((b) => b.length);
  const hours = buckets.map((b) => round(avg(b.map((e) => hoursBetween(e.requestedAt, e.completedAt!)))));
  const incoming = weekly(db.evaluations, (e) => e.requestedAt, weeks, now).map((b) => b.length);
  const waiting = db.evaluations.filter((e) => e.status === "pending" && (!e.evaluatorId || e.evaluatorId === evaluatorId)).length;
  return {
    score: { values: score, labels, ...lastTwo(score) } as Trend,
    throughput: { values: count, labels, current: count[weeks - 1], previous: count[weeks - 2] } as Trend,
    turnaround: { values: hours, labels, ...lastTwo(hours) } as Trend,
    incoming: { values: incoming, labels, current: waiting, previous: null } as Trend,
  };
}

/* ---------------- Platform (administrator) ---------------- */
export function platformTrends(db: DB, now = Date.now()) {
  // Active growers at the end of each 30-day period. A paused account counts until its chamber last reported.
  const months = 6;
  const growers = Array.from({ length: months }, (_, i) => {
    const at = now - (months - 1 - i) * 30 * DAY;
    return db.users.filter((u) => {
      if (u.role !== "operator" || u.status === "pending" || u.status === "rejected" || new Date(u.joinedAt).getTime() > at) return false;
      if (u.status === "active") return true;
      const seen = db.chambers.find((c) => c.operatorId === u.id)?.lastSeenAt;
      return !!seen && new Date(seen).getTime() >= at;
    }).length;
  });
  const monthLabels = Array.from({ length: months }, (_, i) => (i === months - 1 ? "Now" : `${(months - 1 - i) * 30} days ago`));

  const weeks = 6;
  const done = db.evaluations.filter((e) => e.status === "completed" && e.completedAt);
  const hours = weekly(done, (e) => e.completedAt, weeks, now).map((b) => round(avg(b.map((e) => hoursBetween(e.requestedAt, e.completedAt!)))));

  const visits = dailyTraffic(db, 14, (t) => t.visits, now);
  const stores = dailyTraffic(db, 14, (t) => sum(Object.values(t.storefront)), now);
  return {
    growers: { values: growers, labels: monthLabels, current: growers[months - 1], previous: growers[months - 2] } as Trend,
    turnaround: { values: hours, labels: weekLabels(weeks), ...lastTwo(hours) } as Trend,
    visits: { values: db.traffic.length ? visits.values : [], labels: visits.keys, current: db.traffic.length ? sum(visits.values.slice(-7)) : null, previous: db.traffic.length ? sum(visits.values.slice(0, 7)) : null } as Trend,
    visitsToday: visits.today,
    storefronts: { values: db.traffic.length ? stores.values : [], labels: stores.keys, current: db.traffic.length ? sum(stores.values.slice(-7)) : null, previous: db.traffic.length ? sum(stores.values.slice(0, 7)) : null } as Trend,
    pendingGrowers: db.applications.filter((a) => a.status === "pending" && a.role === "operator").length,
  };
}

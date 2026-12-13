import { ACTIVE_STAGES, type Batch, type Notice, type DB, type User, type Tray, type Listing, type Ticket } from "./core";
import { dayKey, manilaMidnight } from "./fixtures";
const MOD_LABELS = {warn: "Warning issued to operator", hide: "Listing hidden after review"};
export const userById = (db: DB, id?: string) => db.users.find((u) => u.id === id);
export const chamberFor = (db: DB, operatorId?: string) => db.chambers.find((c) => c.operatorId === operatorId);
export const approvedProfile = (db: DB) => db.profiles.find((p) => p.status === "approved");
export const profileById = (db: DB, id?: string) => db.profiles.find((p) => p.id === id) ?? approvedProfile(db);

export const operatorRating = (db: DB, operatorId: string) => {
  const listing = db.listings.find((l) => l.operatorId === operatorId && l.ratingCount !== undefined);
  if (listing) return { avg: listing.ratingAverage ?? null, count: listing.ratingCount ?? 0 };
  const done = db.evaluations.filter((e) => e.operatorId === operatorId && e.status === "completed" && e.rating);
  if (!done.length) return { avg: null as number | null, count: 0 };
  return { avg: Math.round((done.reduce((a, e) => a + (e.rating ?? 0), 0) / done.length) * 10) / 10, count: done.length };
};

export type TrayState = { tray: Tray; batch?: Batch; state: "occupied" | "turnaround" | "available" };
export const traysOf = (db: DB, chamberId?: string): TrayState[] =>
  ([1, 2, 3] as Tray[]).map((tray) => {
    const batch = db.batches.find((b) => b.chamberId === chamberId && b.tray === tray && ACTIVE_STAGES.includes(b.stage));
    if (!batch) return { tray, state: "available" };
    return { tray, batch, state: batch.stage === "harvested" ? "turnaround" : "occupied" };
  });

export const batchWater = (db: DB, batchId: string) =>
  Math.round(db.cycles.reduce((a, c) => a + c.trays.filter((t) => t.batchId === batchId).reduce((x, t) => x + t.deliveredL, 0), 0) * 100) / 100;

/** The most recent quality-check request for a batch (a batch can be re-checked after a finished check). */
export const latestEvaluation = (db: DB, batchId: string) =>
  db.evaluations.filter((e) => e.batchId === batchId).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];

export const dailyWater = (db: DB, chamberId: string | undefined, days = 7, now = Date.now()) => {
  const byDay = new Map<string, { liters: number; cycles: number }>();
  db.cycles.filter((c) => c.chamberId === chamberId && c.state === "completed").forEach((c) => {
    const k = dayKey(c.at);
    const cur = byDay.get(k) ?? { liters: 0, cycles: 0 };
    cur.liters += c.trays.reduce((a, t) => a + t.deliveredL, 0);
    cur.cycles += 1;
    byDay.set(k, cur);
  });
  const series = Array.from({ length: days }, (_, i) => {
    const t = manilaMidnight(now, i - days);
    const k = dayKey(new Date(t + 3.6e6).toISOString());
    const v = byDay.get(k);
    return { key: k, label: new Date(t + 3.6e6).toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Manila" }), liters: v ? Math.round(v.liters * 100) / 100 : 0, cycles: v?.cycles ?? 0 };
  });
  const today = byDay.get(dayKey(new Date(now).toISOString()));
  const total = Math.round(series.reduce((a, d) => a + d.liters, 0) * 10) / 10;
  return { series, total, today: today ? Math.round(today.liters * 100) / 100 : 0, todayCycles: today?.cycles ?? 0 };
};

export const noticesFor = (db: DB, user?: User | null) =>
  user ? db.notices.filter((n) => n.to === user.id || n.to === `role:${user.role}`).sort((a, b) => b.at.localeCompare(a.at)) : [];
export const isRead = (n: Notice, userId?: string) => !!userId && n.readBy.includes(userId);

export const scopeBatches = (db: DB, user?: User | null) =>
  !user ? [] : user.role === "operator" ? db.batches.filter((b) => b.operatorId === user.id) : db.batches;

export type PublicListing = Listing & { operator: User; rating: { avg: number | null; count: number }; lastHarvest?: Batch };
export const publicListings = (db: DB): PublicListing[] =>
  (db.publicDirectory ?? db.listings
    .map((l) => ({ ...l, operator: userById(db, l.operatorId)!, rating: operatorRating(db, l.operatorId), lastHarvest: db.batches.filter((b) => b.operatorId === l.operatorId && b.harvest).sort((a, b) => (b.harvest!.at).localeCompare(a.harvest!.at))[0] }))
    .filter((l) => l.operator && l.operator.status === "active" && l.visible && l.moderation !== "hidden"));

/** Public storefront behind /products/:serialId. Null when the store is unknown, hidden or suspended. */
export const storefrontBySerial = (db: DB, serial: string) => {
  const direct = db.publicDirectory?.find((l) => l.publicId === serial);
  if (direct) return direct;
  const op = db.users.find((u) => u.role === "operator" && u.serialId.toLowerCase() === serial.toLowerCase());
  return op ? publicListings(db).find((l) => l.operatorId === op.id) ?? null : null;
};

/** The buyer report behind a store's current warning or hiding, if any. */
export const moderationReport = (db: DB, operatorId: string) =>
  db.reports.filter((r) => r.operatorId === operatorId && r.status === "resolved" && !(r as typeof r & {reinstated?:boolean}).reinstated && (r.action === MOD_LABELS.warn || r.action?.startsWith("Listing hidden"))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
export const appealFor = (db: DB, reportId?: string): Ticket | undefined =>
  reportId ? db.tickets.filter((t) => t.kind === "appeal" && t.reportId === reportId).sort((a, b) => b.at.localeCompare(a.at))[0] : undefined;
/** When the conversation last moved: the newest reply, or the request itself. */
export const ticketActivity = (t: Ticket) => t.replies.length ? t.replies[t.replies.length - 1].at : t.at;


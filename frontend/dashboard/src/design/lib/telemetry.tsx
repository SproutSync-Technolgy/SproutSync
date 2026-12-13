import { createContext, useContext, type ReactNode } from "react";
import type { Reading as StoredReading } from "../../data/workspace";
import { useStore, notifyFailure, type Result } from "./store";
import { controllerOff } from "../../components/SystemStatus";
import { aggregationLabel } from "../../data/deviceHealth";
import type { SensorKey, Tray } from "./core";

export let LIVE_CHAMBER = "";
let nextScheduledRun = Number.NaN;
export type Reading = Record<SensorKey, number | null>;
export type Link = "live" | "offline" | "syncing";
export type Phase = "idle" | "requested" | "accepted" | "rinsing" | "draining" | "completed" | "rejected";
export interface CycleState { phase: Phase; tray: Tray | null; trays: Tray[]; source: "schedule" | "manual"; message: string; done: { tray: Tray; deliveredL: number }[] }
export type Point = { t: number; airTemp: number | null; humidity: number | null; waterTemp: number | null; light: number | null; freshTank: number | null; wasteTank: number | null; aggregation?: string };
const noReading: Reading = { airTemp: null, humidity: null, waterTemp: null, light: null, freshTank: null, wasteTank: null, flow: null };
function readingOf(r?: Omit<StoredReading, "id">): Reading {
  if (!r || r.is_demo || controllerOff(r.sensor_status)) return { ...noReading };
  const value=(n:unknown)=>typeof n === "number"&&Number.isFinite(n)?n:null;
  return { airTemp: value(r.temperature_c), humidity: value(r.humidity_percent), waterTemp: value(r.water_temperature_c), light: value(r.light_lux), freshTank: value(r.water_level_percent), wasteTank: value(r.wastewater_level_percent), flow: null };
}
function useTelemetryValue() {
  const { raw, live, profile } = useStore();
  const own = raw.devices.find((d) => d.owner_id === profile?.id&&!d.is_demo) ?? raw.devices.find(d=>!d.is_demo);
  LIVE_CHAMBER = own ? String(own.id) : "";
  const schedule=raw.schedules.filter(s=>s.device_id===own?.id&&s.enabled).sort((a,b)=>Date.parse(a.next_run_at)-Date.parse(b.next_run_at))[0];
  nextScheduledRun=schedule ? Date.parse(schedule.next_run_at) : Number.NaN;
  const snapshotFor = (id: string) => {
    const device = raw.devices.find((d) => String(d.id) === id&&!d.is_demo);
    const latest = live.latestReadings.find((r) => String(r.device_id) === id) ?? raw.readings.find((r) => String(r.device_id) === id);
    const received = latest?.received_at ?? latest?.recorded_at ?? device?.last_seen_at;
    const lastAt = received && Number.isFinite(Date.parse(received)) ? Date.parse(received) : 0;
    const state = !device || !latest ? "offline" : Date.now() - lastAt > live.staleSeconds * 1000 || lastAt>Date.now()+5000 || device.status === "offline" ? "stale" : "live";
    return { reading: readingOf(latest), lastAt, state } as const;
  };
  const snapshot = snapshotFor(LIVE_CHAMBER);
  const points = (rows: Omit<StoredReading, "id">[],id=LIVE_CHAMBER): Point[] => rows.filter((r) => String(r.device_id) === id).map((r) => ({ t: Date.parse(r.recorded_at), ...readingOf(r),aggregation:aggregationLabel(r.aggregation,r.provisional) })).sort((a, b) => a.t - b.t);
  const blocked = (message: string): Result => { notifyFailure(message); return { ok: false, error: message }; };
  return {
    reading: snapshot.reading, mass: [null, null, null] as (number | null)[], faults: {} as Partial<Record<SensorKey, boolean>>,
    recent: points(live.liveTrail), hourly: points(raw.readings).filter(r=>r.t>=Date.now()-86400000),historyFor:(id:string)=>points(raw.readings,id).filter(r=>r.t>=Date.now()-86400000),trailFor:(id:string)=>points(live.liveTrail,id).filter(r=>r.t>=Date.now()-120000), link: (snapshot.state === "live" ? "live" : "offline") as Link,
    queued: null as number | null, lastPacketAt: snapshot.lastAt, lastSyncAt: snapshot.lastAt, stale: snapshot.state !== "live",
    cycle: { phase: "idle", tray: null, trays: [], source: "manual", message: "No automated cycle status reported", done: [] } as CycleState,
    snapshotFor, setOffline: (_off: boolean) => blocked("Connection state comes from recorded controller packets and cannot be simulated here."),
    requestRinse: (_source?: "manual" | "schedule") => blocked("This controller supports separate pump and valve commands. Use Manual relay control on the Watering page; automatic rinse-cycle acknowledgement is not configured."),
    setFault: (_key: SensorKey, _on: boolean) => blocked("Sensor faults are recorded by the controller. Operator controls cannot change readings."),
    setTank: (_key: "freshTank" | "wasteTank", _pct: number, _note: string) => blocked("Tank levels are measured by the controller. Refill or empty the physical tank and wait for a new reading."),
  };
}
export type Telemetry = ReturnType<typeof useTelemetryValue>;
const Context = createContext<Telemetry | null>(null);
export function TelemetryProvider({ children }: { children: ReactNode }) { const value = useTelemetryValue(); return <Context.Provider value={value}>{children}</Context.Provider>; }
export function useTelemetry() { const value = useContext(Context); if (!value) throw new Error("TelemetryProvider is required"); return value; }
export const nextRinseAt = (_everyH: number, _now = Date.now()) => nextScheduledRun;

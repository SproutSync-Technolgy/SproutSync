import type { ReactNode } from "react";
/* Scalable SVG diagrams for the system blueprint. Text stays real text for accessibility. */
const TONE = {
    green: { fill: "#ECFDF5", stroke: "#10B981", text: "#065F46" },
    blue: { fill: "#EFF6FF", stroke: "#3B82F6", text: "#1E40AF" },
    amber: { fill: "#FFFBEB", stroke: "#F59E0B", text: "#92400E" },
    violet: { fill: "#F5F3FF", stroke: "#8B5CF6", text: "#5B21B6" },
    slate: { fill: "#F7F8F4", stroke: "#9AA59C", text: "#10241A" },
    cyan: { fill: "#ECFEFF", stroke: "#06B6D4", text: "#155E75" },
};
type T = keyof typeof TONE;
function Canvas({ w, h, min = 760, title, children }: {
    w: number;
    h: number;
    min?: number;
    title: string;
    children: ReactNode;
}) {
    return (<div className="overflow-x-auto rounded-[22px] border border-line bg-white p-3" role="region" aria-label={title} tabIndex={0}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" style={{ minWidth: min }} role="img" aria-label={title} fontFamily="Figtree, system-ui, sans-serif">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#6B7A70"/></marker>
          <marker id="arrG" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#059669"/></marker>
        </defs>
        {children}
      </svg>
    </div>);
}
function Zone({ x, y, w, h, label, tone = "slate" }: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
    tone?: T;
}) {
    return (<g>
      <rect x={x} y={y} width={w} height={h} rx={18} fill="none" stroke={TONE[tone].stroke} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="6 5"/>
      <text x={x + 16} y={y + 22} fontSize={12} fontWeight={700} fill={TONE[tone].text}>{label}</text>
    </g>);
}
function Node({ x, y, w, h, title, lines = [], tone = "slate" }: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    lines?: string[];
    tone?: T;
}) {
    const t = TONE[tone];
    return (<g>
      <rect x={x} y={y} width={w} height={h} rx={12} fill={t.fill} stroke={t.stroke} strokeWidth={1.5}/>
      <text x={x + 14} y={y + 24} fontSize={13.5} fontWeight={700} fill={t.text}>{title}</text>
      {lines.map((l, i) => <text key={i} x={x + 14} y={y + 45 + i * 17} fontSize={11.5} fill="#4B5A51">{l}</text>)}
    </g>);
}
function Edge({ d, label, lx, ly, anchor = "middle", both, dashed, green }: {
    d: string;
    label?: string;
    lx?: number;
    ly?: number;
    anchor?: "start" | "middle" | "end";
    both?: boolean;
    dashed?: boolean;
    green?: boolean;
}) {
    return (<g>
      <path d={d} fill="none" stroke={green ? "#059669" : "#6B7A70"} strokeWidth={1.6} strokeDasharray={dashed ? "5 4" : undefined} markerEnd={`url(#${green ? "arrG" : "arr"})`} markerStart={both ? `url(#${green ? "arrG" : "arr"})` : undefined}/>
      {label && <text x={lx} y={ly} fontSize={10.5} fontWeight={600} fill="#2E3F35" textAnchor={anchor} paintOrder="stroke" stroke="#ffffff" strokeWidth={4} strokeLinejoin="round">{label}</text>}
    </g>);
}
/* ---------------- Architecture & connections ---------------- */
export function ArchitectureDiagram() {
    return (<Canvas w={1100} h={650} title="System architecture and connections">
      <Zone x={20} y={20} w={570} h={470} label="Chamber · local network (intended to keep running offline)" tone="green"/>
      <Zone x={620} y={20} w={460} h={350} label="Optional cloud services · deployment decision pending" tone="blue"/>
      <Zone x={620} y={400} w={460} h={230} label="Clients" tone="violet"/>

      <Node x={40} y={60} w={210} h={150} tone="slate" title="Sensors" lines={["DHT22 · air temp & humidity", "DS18B20 · water temperature", "BH1750 · light level", "LVL-01/02 · tank levels", "FM-01 flow · LC-1..3 mass", "DR-1..3 · drainage checks"]}/>
      <Node x={40} y={270} w={210} h={110} tone="slate" title="Actuators" lines={["Pump P1 · fresh water", "Valves V1–V3 · Tray 1–3", "Spray nozzles per tray"]}/>
      <Node x={340} y={60} w={230} h={135} tone="green" title="ESP32 controller" lines={["Reads sensors every 2.5 s", "Runs approved rinse schedule", "Enforces interlocks locally", "Buffers records to SD card"]}/>
      <Node x={340} y={260} w={230} h={135} tone="green" title="Raspberry Pi gateway" lines={["Local API & dashboard", "Local database (records)", "Sync queue to cloud", "Operational logs"]}/>
      <rect x={40} y={420} width={530} height={50} rx={10} fill="#FFFFFF" stroke="#CFD8CC" strokeDasharray="4 4"/>
      <text x={56} y={441} fontSize={11.5} fontWeight={700} fill="#2E3F35">Manual (operator on site)</text>
      <text x={56} y={459} fontSize={11} fill="#6B7A70">Seed soaking & loading · refilling · emptying wastewater · cleaning · inspection · harvest</text>

      <Edge d="M250 135 H340" label="I²C · 1-Wire" lx={295} ly={127}/>
      <Edge d="M340 175 H300 V325 H250" label="relay / MOSFET" lx={300} ly={240}/>
      <Edge d="M455 195 V260" both label="UART / MQTT (LAN)" lx={463} ly={232} anchor="start"/>

      <Node x={650} y={60} w={200} h={95} tone="blue" title="Notifications" lines={["Email OTP & alert mail", "Push (planned)"]}/>
      <Node x={870} y={60} w={190} h={95} tone="blue" title="Backups" lines={["Scheduled snapshots", "Restore test (planned)"]}/>
      <Node x={650} y={220} w={200} h={120} tone="blue" title="Cloud API & sync" lines={["HTTPS REST · WebSocket", "Auth & role checks", "Idempotent sync"]}/>
      <Node x={870} y={220} w={190} h={120} tone="blue" title="Cloud database" lines={["PostgreSQL (proposed)", "Users · batches · listings", "Audit trail"]}/>
      <Edge d="M570 300 H650" label="HTTPS sync" lx={610} ly={292}/>
      <text x={610} y={318} fontSize={10} fill="#6B7A70" textAnchor="middle">queued offline</text>
      <Edge d="M850 280 H870" both/>
      <Edge d="M750 220 V155" label="OTP · alerts" lx={757} ly={192} anchor="start"/>
      <Edge d="M965 220 V155" label="snapshots" lx={972} ly={192} anchor="start"/>

      <Node x={640} y={440} w={200} h={150} tone="violet" title="Web portal" lines={["Administrator console", "Operator workspace", "Evaluator workspace", "Public site & directory"]}/>
      <Node x={860} y={440} w={200} h={150} tone="violet" title="Mobile app" lines={["Operator & evaluator", "Public buyer (guest)", "Notifications"]}/>
      <Edge d="M740 440 V340" both label="HTTPS · WebSocket" lx={748} ly={395} anchor="start"/>
      <Edge d="M960 440 V385 H830 V340" both label="HTTPS" lx={895} ly={378}/>
      <Edge d="M640 560 H605 V370 H570" both dashed label="LAN dashboard" lx={606} ly={600}/>
    </Canvas>);
}
/* ---------------- Entity relationship diagram ---------------- */
const ENTITIES: {
    id: string;
    x: number;
    y: number;
    f: string[];
    tone: T;
}[] = [
    { id: "USER", x: 20, y: 20, tone: "amber", f: ["PK user_id", "role (admin | operator | evaluator)", "serial_id (OP-/EV-/ADM-)", "legal_name · email", "password_hash", "status", "created_at"] },
    { id: "APPLICATION", x: 20, y: 260, tone: "amber", f: ["PK application_id", "FK user_id", "requested_role", "proof (ESP32 serial | credential)", "status · reviewed_by"] },
    { id: "NOTIFICATION", x: 20, y: 420, tone: "amber", f: ["PK notification_id", "FK user_id", "kind · title", "read_at"] },
    { id: "AUDIT_EVENT", x: 20, y: 580, tone: "amber", f: ["PK event_id", "FK actor_id", "kind (audit | operational)", "action · target", "created_at"] },
    { id: "CHAMBER", x: 330, y: 20, tone: "green", f: ["PK chamber_id", "FK operator_id", "esp32_serial", "firmware · gateway", "paired · last_seen_at"] },
    { id: "COMPONENT", x: 330, y: 200, tone: "green", f: ["PK component_id", "FK chamber_id", "kind · name", "status", "calibration_due"] },
    { id: "MAINTENANCE", x: 330, y: 370, tone: "green", f: ["PK maintenance_id", "FK component_id", "FK user_id", "kind · priority", "status · created_at"] },
    { id: "SENSOR_READING", x: 330, y: 540, tone: "green", f: ["PK reading_id", "FK chamber_id", "sensor · value · unit", "quality (valid | stale | missing)", "recorded_at · synced_at"] },
    { id: "BATCH", x: 640, y: 20, tone: "cyan", f: ["PK batch_id", "FK chamber_id", "FK operator_id", "FK profile_id", "tray_no (1–3)", "seed_lot · seed_kg", "stage · start_at"] },
    { id: "HARVEST_RECORD", x: 640, y: 220, tone: "cyan", f: ["PK harvest_id", "FK batch_id", "marketable_kg · rejected_kg", "reason · recorded_by"] },
    { id: "IRRIGATION_EVENT", x: 640, y: 380, tone: "cyan", f: ["PK event_id", "FK chamber_id", "FK batch_id", "tray_no · source", "delivered_l · duration_s", "drainage · state"] },
    { id: "OPERATING_PROFILE", x: 640, y: 560, tone: "cyan", f: ["PK profile_id", "version · status", "grow_days · rinse_every_h", "reference ranges", "interlock limits"] },
    { id: "EVALUATION", x: 950, y: 20, tone: "blue", f: ["PK evaluation_id", "FK batch_id", "FK evaluator_id", "status", "rating (1–5) · criteria", "observations · completed_at"] },
    { id: "LISTING", x: 950, y: 220, tone: "violet", f: ["PK listing_id", "FK operator_id", "price_per_kg · min_order", "availability · next_harvest", "contact channels", "visible · moderation"] },
    { id: "BUYER_REPORT", x: 950, y: 400, tone: "violet", f: ["PK report_id", "FK listing_id", "reason · details", "status · action", "created_at"] },
    { id: "ALERT", x: 950, y: 560, tone: "slate", f: ["PK alert_id", "FK chamber_id", "severity · condition", "reading · threshold", "state · ack_by · ack_at", "resolution · resolved_at"] },
];
function Entity({ id, x, y, f, tone }: (typeof ENTITIES)[number]) {
    const t = TONE[tone];
    const h = 30 + f.length * 17 + 10;
    return (<g>
      <rect x={x} y={y} width={270} height={h} rx={10} fill="#fff" stroke={t.stroke} strokeWidth={1.5}/>
      <path d={`M${x} ${y + 30} H${x + 270}`} stroke={t.stroke} strokeWidth={1}/>
      <rect x={x} y={y} width={270} height={30} rx={10} fill={t.fill} stroke="none"/>
      <rect x={x} y={y + 20} width={270} height={10} fill={t.fill}/>
      <text x={x + 12} y={y + 20} fontSize={12.5} fontWeight={800} fill={t.text} letterSpacing={0.4}>{id}</text>
      {f.map((line, i) => {
            const key = line.startsWith("PK") ? "PK" : line.startsWith("FK") ? "FK" : "";
            return (<text key={i} x={x + 12} y={y + 47 + i * 17} fontSize={11} fill="#2E3F35">
            {key && <tspan fontWeight={800} fill={key === "PK" ? "#B45309" : "#2563EB"}>{key} </tspan>}
            {key ? line.slice(3) : line}
          </text>);
        })}
    </g>);
}
function Card({ x, y, text }: {
    x: number;
    y: number;
    text: string;
}) {
    return <text x={x} y={y} fontSize={11} fontWeight={800} fill="#047857">{text}</text>;
}
export function ERDiagram() {
    return (<Canvas w={1250} h={770} min={900} title="Entity relationship diagram">
      <g stroke="#9AA59C" strokeWidth={1.4} fill="none">
        <path d="M290 60 H330"/><path d="M600 60 H640"/><path d="M910 60 H950"/>
        <path d="M465 145 V200"/><path d="M465 325 V370"/>
        <path d="M330 120 H310 V600 H330"/>
        <path d="M775 179 V220"/>
        <path d="M910 140 H930 V450 H910"/>
        <path d="M640 620 H620 V150 H640"/>
        <path d="M155 20 V8 H1236 V290 H1220"/>
        <path d="M1085 362 V400"/>
        <path d="M465 665 V748 H1085 V702"/>
        <path d="M155 179 V260"/>
        <path d="M20 150 H8 V474 H20"/><path d="M8 474 V642 H20"/>
      </g>
      <Card x={295} y={54} text="1"/><Card x={318} y={54} text="N"/>
      <Card x={605} y={54} text="1"/><Card x={628} y={54} text="N"/>
      <Card x={915} y={54} text="1"/><Card x={938} y={54} text="N"/>
      <Card x={472} y={160} text="1"/><Card x={472} y={196} text="N"/>
      <Card x={472} y={340} text="1"/><Card x={472} y={366} text="N"/>
      <Card x={314} y={114} text="1"/><Card x={314} y={594} text="N"/>
      <Card x={782} y={194} text="1"/><Card x={782} y={216} text="1"/>
      <Card x={916} y={134} text="1"/><Card x={916} y={444} text="N"/>
      <Card x={626} y={614} text="1"/><Card x={626} y={144} text="N"/>
      <Card x={162} y={16} text="1"/><Card x={1224} y={284} text="N"/>
      <Card x={1092} y={378} text="1"/><Card x={1092} y={396} text="N"/>
      <Card x={472} y={680} text="1"/><Card x={1092} y={716} text="N"/>
      <Card x={162} y={194} text="1"/><Card x={162} y={256} text="N"/>
      <Card x={10} y={466} text="N"/><Card x={10} y={634} text="N"/>
      <text x={775} y={742} fontSize={10.5} fill="#6B7A70" textAnchor="middle" paintOrder="stroke" stroke="#fff" strokeWidth={4}>readings trigger rule-based alerts</text>
      <text x={700} y={4} fontSize={10.5} fill="#6B7A70" textAnchor="middle" dominantBaseline="hanging" paintOrder="stroke" stroke="#fff" strokeWidth={4}>operator owns one public listing</text>
      {ENTITIES.map((e) => <Entity key={e.id} {...e}/>)}
    </Canvas>);
}
export const RELATIONSHIPS: [
    string,
    string,
    string,
    string
][] = [
    ["USER", "CHAMBER", "1 : N", "An operator operates one or more chambers"],
    ["CHAMBER", "BATCH", "1 : N", "Each batch occupies exactly one tray of one chamber"],
    ["OPERATING_PROFILE", "BATCH", "1 : N", "A batch records the approved profile version it ran with"],
    ["BATCH", "IRRIGATION_EVENT", "1 : N", "Delivered volume is attributed per tray during verified valve intervals"],
    ["BATCH", "HARVEST_RECORD", "1 : 0..1", "Harvest is recorded manually after the scheduled duration"],
    ["BATCH", "EVALUATION", "1 : N", "Operators request; verified evaluators complete ratings"],
    ["USER", "EVALUATION", "1 : N", "An evaluator completes many evaluations"],
    ["CHAMBER", "COMPONENT", "1 : N", "Device inventory: controller, gateway, pump, valves, sensors"],
    ["COMPONENT", "MAINTENANCE", "1 : N", "Requests and records with priority and status"],
    ["CHAMBER", "SENSOR_READING", "1 : N", "Readings carry unit, quality and sync time"],
    ["CHAMBER", "ALERT", "1 : N", "Alerts track read, acknowledged and resolved separately"],
    ["USER", "LISTING", "1 : 0..1", "Operators manage one public listing"],
    ["LISTING", "BUYER_REPORT", "1 : N", "Buyer reports feed the moderation queue"],
    ["USER", "APPLICATION", "1 : N", "Applications carry the hardware serial or credential"],
    ["USER", "NOTIFICATION / AUDIT_EVENT", "1 : N", "Personal notifications and an attributable activity trail"],
];
/* ---------------- Data flow diagrams ---------------- */
export function DFDContext() {
    const E = ({ x, y, label }: {
        x: number;
        y: number;
        label: string;
    }) => (<g><rect x={x} y={y} width={180} height={56} rx={6} fill="#F7F8F4" stroke="#2E3F35" strokeWidth={1.6}/><text x={x + 90} y={y + 33} fontSize={13} fontWeight={700} fill="#10241A" textAnchor="middle">{label}</text></g>);
    return (<Canvas w={1000} h={570} title="Data flow diagram level 0 (context)">
      <circle cx={500} cy={285} r={92} fill="#ECFDF5" stroke="#10B981" strokeWidth={2}/>
      <text x={500} y={262} fontSize={13} fontWeight={800} fill="#047857" textAnchor="middle">0</text>
      <text x={500} y={284} fontSize={15} fontWeight={800} fill="#065F46" textAnchor="middle">SproutSync</text>
      <text x={500} y={304} fontSize={13} fontWeight={600} fill="#065F46" textAnchor="middle">system</text>
      <E x={40} y={60} label="Operator"/><E x={40} y={450} label="Evaluator"/><E x={410} y={14} label="Administrator"/>
      <E x={780} y={60} label="Public buyer"/><E x={780} y={450} label="Chamber hardware"/><E x={410} y={500} label="Email service"/>
      <Edge d="M220 76 L414 228" label="batch starts · harvests · acknowledgements" lx={278} ly={118}/>
      <Edge d="M422 250 L220 100" label="live readings · alerts · ratings" lx={360} ly={232}/>
      <Edge d="M220 466 L416 336" label="ratings · observations" lx={300} ly={392}/>
      <Edge d="M424 318 L220 488" label="evaluation requests · batch records" lx={322} ly={448}/>
      <Edge d="M488 70 V194" label="verifications · roles · profiles" lx={480} ly={140} anchor="end"/>
      <Edge d="M512 194 V70" label="applications · reports · audit" lx={520} ly={160} anchor="start"/>
      <Edge d="M780 76 L586 228" label="searches · listing reports" lx={712} ly={118}/>
      <Edge d="M578 250 L780 100" label="listings · availability · ratings" lx={652} ly={232}/>
      <Edge d="M780 466 L584 336" label="sensor packets · cycle results" lx={704} ly={392}/>
      <Edge d="M576 318 L780 488" label="approved schedule · rinse requests" lx={668} ly={448}/>
      <Edge d="M500 377 V500" label="OTP codes · notifications (simulated)" lx={508} ly={445} anchor="start"/>
    </Canvas>);
}
const DFD1 = [
    { e: "Applicant / user", p: "1.0 Register, verify & sign in", s: "D1  Users & applications", ep: "application · OTP · credentials", pe: "verification result · session", ps: "account records", sp: "status · role", next: "verified operator · paired chamber" },
    { e: "Chamber hardware", p: "2.0 Acquire telemetry & rinse", s: "D2  Readings & irrigation", ep: "sensor packets · cycle results", pe: "schedule · rinse request", ps: "readings · delivered volume", sp: "history · last packet", next: "threshold breaches · interlocks" },
    { e: "Operator", p: "3.0 Monitor alerts & maintenance", s: "D3  Alerts & maintenance", ep: "acknowledgement · maintenance", pe: "alerts · notifications", ps: "alert states · records", sp: "open incidents", next: "interlock status" },
    { e: "Operator", p: "4.0 Manage batches & harvest", s: "D4  Batches & harvests", ep: "batch start · harvest · sanitation", pe: "tray status · water per batch", ps: "batch lifecycle", sp: "tray availability", next: "evaluation request" },
    { e: "Evaluator", p: "5.0 Evaluate batch quality", s: "D5  Evaluations", ep: "rating · observations", pe: "requests · batch records", ps: "completed evaluation", sp: "rating history", next: "public rating" },
    { e: "Public buyer", p: "6.0 Publish listings & moderate", s: "D6  Listings & reports", ep: "search · listing report", pe: "listings · ratings · contact", ps: "listing · report", sp: "visible listings", next: "moderation actions" },
    { e: "Administrator", p: "7.0 Configure, report & audit", s: "D7  Profiles & audit log", ep: "profiles · decisions · exports", pe: "reports · audit trail", ps: "versions · events", sp: "configuration in effect", next: "" },
];
export function DFDLevel1() {
    return (<Canvas w={1120} h={830} min={900} title="Data flow diagram level 1">
      {DFD1.map((r, i) => {
            const y = 40 + i * 110, cy = y + 38;
            return (<g key={r.p}>
            <rect x={20} y={cy - 28} width={200} height={56} rx={6} fill="#F7F8F4" stroke="#2E3F35" strokeWidth={1.5}/>
            <text x={120} y={cy + 5} fontSize={12.5} fontWeight={700} fill="#10241A" textAnchor="middle">{r.e}</text>
            <rect x={380} y={y} width={320} height={76} rx={22} fill="#ECFDF5" stroke="#10B981" strokeWidth={1.8}/>
            <text x={540} y={cy + 5} fontSize={13} fontWeight={800} fill="#065F46" textAnchor="middle">{r.p}</text>
            <path d={`M880 ${cy - 20} H1100 M880 ${cy + 20} H1100 M880 ${cy - 20} V${cy + 20} M928 ${cy - 20} V${cy + 20}`} stroke="#2E3F35" strokeWidth={1.5} fill="none"/>
            <text x={890} y={cy + 4} fontSize={11.5} fontWeight={800} fill="#2E3F35">{r.s.slice(0, 2)}</text>
            <text x={938} y={cy + 4} fontSize={11.5} fontWeight={600} fill="#2E3F35">{r.s.slice(4)}</text>
            <Edge d={`M220 ${cy - 10} H380`} label={r.ep} lx={300} ly={cy - 16}/>
            <Edge d={`M380 ${cy + 10} H220`} label={r.pe} lx={300} ly={cy + 27}/>
            <Edge d={`M700 ${cy - 10} H880`} label={r.ps} lx={790} ly={cy - 16} green/>
            <Edge d={`M880 ${cy + 10} H700`} label={r.sp} lx={790} ly={cy + 27} green/>
            {r.next && <Edge d={`M540 ${y + 76} V${y + 110}`} label={r.next} lx={548} ly={y + 97} anchor="start"/>}
          </g>);
        })}
    </Canvas>);
}
/* ---------------- Flowcharts ---------------- */
function FTerm({ cx, cy, text }: {
    cx: number;
    cy: number;
    text: string;
}) {
    return <g><rect x={cx - 80} y={cy - 22} width={160} height={44} rx={22} fill="#065F46"/><text x={cx} y={cy + 5} fontSize={13} fontWeight={800} fill="#fff" textAnchor="middle">{text}</text></g>;
}
function FProc({ cx, cy, lines, w = 300, tone = "slate" }: {
    cx: number;
    cy: number;
    lines: string[];
    w?: number;
    tone?: T;
}) {
    const h = 22 + lines.length * 16;
    return (<g>
      <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={10} fill={TONE[tone].fill} stroke={TONE[tone].stroke} strokeWidth={1.5}/>
      {lines.map((l, i) => <text key={i} x={cx} y={cy - ((lines.length - 1) * 16) / 2 + i * 16 + 4} fontSize={12} fontWeight={i === 0 ? 700 : 500} fill="#10241A" textAnchor="middle">{l}</text>)}
    </g>);
}
function FDec({ cx, cy, lines, w = 280, h = 104 }: {
    cx: number;
    cy: number;
    lines: string[];
    w?: number;
    h?: number;
}) {
    return (<g>
      <polygon points={`${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}`} fill="#FFFBEB" stroke="#F59E0B" strokeWidth={1.6}/>
      {lines.map((l, i) => <text key={i} x={cx} y={cy - ((lines.length - 1) * 15) / 2 + i * 15 + 4} fontSize={11.5} fontWeight={i === 0 ? 700 : 500} fill="#78350F" textAnchor="middle">{l}</text>)}
    </g>);
}
export function BatchFlowchart() {
    return (<Canvas w={1000} h={1510} min={680} title="Flowchart: batch production and rinse cycle">
      <FTerm cx={330} cy={40} text="Start"/>
      <Edge d="M330 62 V93"/>
      <FProc cx={330} cy={120} lines={["Select available tray", "and approved operating profile"]}/>
      <Edge d="M330 147 V170"/>
      <FDec cx={330} cy={222} lines={["Pre-use cleaning", "confirmed?"]}/>
      <Edge d="M470 222 H610" label="No" lx={540} ly={214}/>
      <FProc cx={760} cy={222} lines={["Clean tray & nozzles", "record sanitation"]} tone="amber"/>
      <Edge d="M760 195 V120 H480"/>
      <Edge d="M330 274 V303" label="Yes" lx={340} ly={292} anchor="start"/>
      <FProc cx={330} cy={330} lines={["Start batch · soaking", "operator records seed lot & mass"]} tone="green"/>
      <Edge d="M330 357 V393"/>
      <FProc cx={330} cy={420} lines={["Wait for scheduled rinse", "interval from approved profile"]}/>
      <Edge d="M330 447 V476"/>
      <FDec cx={330} cy={534} w={320} h={116} lines={["Interlocks OK?", "fresh ≥ 15% · waste ≤ 85%", "critical sensors valid"]}/>
      <Edge d="M490 534 H610" label="No" lx={550} ly={526}/>
      <FProc cx={760} cy={534} lines={["Block cycle", "raise rule-based alert"]} tone="amber"/>
      <Edge d="M760 561 V593"/>
      <FProc cx={760} cy={620} lines={["Operator refills / empties", "acknowledges, then resolves"]} tone="amber"/>
      <Edge d="M910 620 H960 V420 H480" label="retry at next schedule" lx={952} ly={500} anchor="end"/>
      <Edge d="M330 592 V623" label="Yes" lx={340} ly={610} anchor="start"/>
      <FProc cx={330} cy={650} lines={["Rinse Tray n", "valve Vn open · flow measured"]} tone="green"/>
      <Edge d="M330 677 V708"/>
      <FDec cx={330} cy={760} lines={["Drainage verified", "within 90 s?"]}/>
      <Edge d="M470 760 H610" label="No" lx={540} ly={752}/>
      <FProc cx={760} cy={760} lines={["Raise drainage alert", "delay next tray"]} tone="amber"/>
      <Edge d="M760 787 V892 H470"/>
      <Edge d="M330 812 V840" label="Yes" lx={340} ly={830} anchor="start"/>
      <FDec cx={330} cy={892} lines={["More active", "trays?"]}/>
      <Edge d="M190 892 H120 V650 H180" label="Yes · next tray" lx={126} ly={770} anchor="start"/>
      <Edge d="M330 944 V973" label="No" lx={340} ly={962} anchor="start"/>
      <FProc cx={330} cy={1000} lines={["Log cycle", "delivered litres per tray → records"]}/>
      <Edge d="M330 1027 V1052"/>
      <FDec cx={330} cy={1104} lines={["Scheduled growing", "duration elapsed?"]}/>
      <Edge d="M190 1104 H80 V420 H180" label="No" lx={86} ly={1094} anchor="start"/>
      <Edge d="M330 1156 V1187" label="Yes" lx={340} ly={1175} anchor="start"/>
      <FProc cx={330} cy={1214} lines={["Ready for harvest", "operator inspects the tray"]} tone="blue"/>
      <Edge d="M330 1241 V1273"/>
      <FProc cx={330} cy={1300} lines={["Record harvest (marketable / rejected kg)", "optionally request evaluation"]} w={330} tone="blue"/>
      <Edge d="M330 1327 V1359"/>
      <FProc cx={330} cy={1386} lines={["Sanitation · close batch", "tray becomes available"]} tone="green"/>
      <Edge d="M330 1413 V1448"/>
      <FTerm cx={330} cy={1470} text="End"/>
    </Canvas>);
}
export function AccountFlowchart() {
    return (<Canvas w={1000} h={840} min={680} title="Flowchart: account registration and verification">
      <FTerm cx={300} cy={40} text="Start"/>
      <Edge d="M300 62 V93"/>
      <FProc cx={300} cy={120} lines={["Submit name, email, password", "(public registration)"]}/>
      <Edge d="M300 147 V173"/>
      <FDec cx={300} cy={225} lines={["Email OTP", "valid & not expired?"]}/>
      <Edge d="M440 225 H570" label="No" lx={505} ly={217}/>
      <FProc cx={720} cy={225} lines={["Resend code", "max 5 attempts · 5 min expiry"]} tone="amber"/>
      <Edge d="M720 198 V160 H306" dashed/>
      <Edge d="M300 277 V303" label="Yes" lx={310} ly={293} anchor="start"/>
      <FProc cx={300} cy={330} lines={["Choose Operator or Evaluator", "submit ESP32 serial or credential"]} tone="green"/>
      <Edge d="M300 357 V393"/>
      <FProc cx={300} cy={420} lines={["Administrator reviews", "application in verification queue"]}/>
      <Edge d="M300 447 V473"/>
      <FDec cx={300} cy={525} lines={["Approved?"]}/>
      <Edge d="M440 525 H570" label="No" lx={505} ly={517}/>
      <FProc cx={720} cy={525} lines={["Reject with reason", "notify applicant (simulated email)"]} tone="amber"/>
      <Edge d="M720 552 V778"/>
      <FTerm cx={720} cy={800} text="End"/>
      <Edge d="M300 577 V603" label="Yes" lx={310} ly={593} anchor="start"/>
      <FProc cx={300} cy={630} lines={["Issue OP-2026-… or EV-2026-… ID", "notify applicant"]} tone="green"/>
      <Edge d="M300 657 V687"/>
      <FProc cx={300} cy={714} lines={["Sign in → workspace", "pair chamber / open evaluation queue"]} tone="blue"/>
      <Edge d="M300 741 V778"/>
      <FTerm cx={300} cy={800} text="End"/>
    </Canvas>);
}

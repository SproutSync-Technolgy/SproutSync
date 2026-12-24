import { Activity, BadgeCheck, Boxes, DatabaseBackup, FileBarChart, Flag, KeyRound, LifeBuoy, Microscope, ScrollText, Settings, ShieldCheck, Sprout, UserPlus } from "lucide-react";
import { updateUrlParams, useUrlParam } from "../../lib/query";
import { useStore } from "../../lib/store";
import { Button, PageHeader, Tabs, useToast } from "../../components/kit";
import { useWorkspace } from "../Workspace";
import { AccessManagement } from "../AccessManagement";
import { RecordedEvidence } from "../RecordedEvidence";
import { AccountsDirectoryView, AccreditationPage, AdminTeamView, ModerationPage, NameCorrectionsPanel, RolesPage, VerificationPage } from "./Admin";
import { SupportPage } from "./Support";
import { BatchesPage } from "./Production";
import { ReadingsPage } from "./Monitoring";
import { AuditPage, EvidencePage, ReportsPage } from "./Records";
import { ConfigPage } from "./Configuration";
import { ServicesPage } from "./Services";

/* ================================================================== */
/* Consolidated Admin Hubs                                             */
/* Anchored PageHeader FIRST -> Sticky single-row Tabs -> Tab Panel   */
/* ================================================================== */

const ACCOUNTS_TABS = ["growers", "evaluators", "admins", "roles"] as const;
type AccountsTab = (typeof ACCOUNTS_TABS)[number];

export function AccountsAccessHub({ defaultTab = "growers" }: { defaultTab?: AccountsTab }) {
  const { guide } = useWorkspace();
  const { db, adminRoster } = useStore();
  const toast = useToast();
  const [tab, setTab] = useUrlParam<AccountsTab>("tab", defaultTab, ACCOUNTS_TABS);

  const growerCount = db.users.filter((u) => u.role === "operator").length;
  const evaluatorCount = db.users.filter((u) => u.role === "evaluator").length;
  const adminCount = adminRoster.length;

  const copySignupLink = async () => {
    const base = (import.meta.env.VITE_PUBLIC_WEB_URL ?? "http://localhost:5173").replace(/\/$/, "");
    try {
      await navigator.clipboard.writeText(`${base}/register`);
      toast({ title: "Registration link copied", description: "Applicants need administrator approval before they can access a workspace." });
    } catch {
      toast({ title: "Could not copy link", description: `${base}/register`, tone: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        guide={guide}
        title="Accounts & access"
        description="Manage growers, evaluators, invite-only administrators, and role permissions. Records are never deleted, only deactivated or archived."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={ShieldCheck}
              onClick={() => {
                setTab("admins", { replace: false });
                updateUrlParams({ tab: "admins", invite: "1" }, { replace: true });
              }}
            >
              Invite admin
            </Button>
            <Button size="sm" variant="outline" icon={UserPlus} onClick={copySignupLink}>
              Copy sign-up link
            </Button>
          </div>
        }
      />
      <Tabs
        sticky
        ariaLabel="Accounts and access sections"
        value={tab}
        onChange={(v) => setTab(v, { replace: false, resetPage: true })}
        items={[
          { id: "growers", label: "Growers", icon: Sprout, count: growerCount },
          { id: "evaluators", label: "Evaluators", icon: Microscope, count: evaluatorCount },
          { id: "admins", label: "Admins", icon: ShieldCheck, count: adminCount },
          { id: "roles", label: "Roles & access", icon: KeyRound },
        ]}
      />
      {tab === "growers" && <AccountsDirectoryView scope="operator" embedded />}
      {tab === "evaluators" && <AccountsDirectoryView scope="evaluator" embedded />}
      {tab === "admins" && <AdminTeamView embedded />}
      {tab === "roles" && (
        <div className="space-y-6">
          <RolesPage embedded />
          <AccessManagement />
        </div>
      )}
    </div>
  );
}

const TRUST_TABS = ["reports", "support"] as const;
type TrustTab = (typeof TRUST_TABS)[number];

export function TrustSupportHub({ defaultTab = "reports" }: { defaultTab?: TrustTab }) {
  const { guide, go } = useWorkspace();
  const { db } = useStore();
  const [tab, setTab] = useUrlParam<TrustTab>("tab", defaultTab, TRUST_TABS);
  const openReports = db.reports.filter((r) => r.status === "open").length;
  const openTickets = db.tickets.filter((t) => t.status === "open").length;

  return (
    <div className="space-y-6">
      <PageHeader
        guide={guide}
        title="Trust & support"
        description="Review buyer reports, moderate store listings, and reply to grower or evaluator support requests and appeals."
        actions={<Button variant="outline" size="sm" icon={ScrollText} onClick={() => go("audit")}>Audit trail</Button>}
      />
      <Tabs
        sticky
        ariaLabel="Trust and support sections"
        value={tab}
        onChange={(v) => setTab(v, { replace: false, resetPage: true })}
        items={[
          { id: "reports", label: "Listings & reports", icon: Flag, count: openReports },
          { id: "support", label: "Support inbox", icon: LifeBuoy, count: openTickets },
        ]}
      />
      {tab === "reports" && <ModerationPage embedded />}
      {tab === "support" && <SupportPage embedded />}
    </div>
  );
}

const OPERATIONS_TABS = ["batches", "readings"] as const;
type OperationsTab = (typeof OPERATIONS_TABS)[number];

export function OperationsHub({ defaultTab = "batches" }: { defaultTab?: OperationsTab }) {
  const { guide } = useWorkspace();
  const { db } = useStore();
  const [tab, setTab] = useUrlParam<OperationsTab>("tab", defaultTab, OPERATIONS_TABS);

  return (
    <div className="space-y-6">
      <PageHeader
        guide={guide}
        title="Batches & readings"
        description="Track every production tray across growers and monitor live sensor readings from each connected chamber."
      />
      <Tabs
        sticky
        ariaLabel="Operations sections"
        value={tab}
        onChange={(v) => setTab(v, { replace: false, resetPage: true })}
        items={[
          { id: "batches", label: "Batches", icon: Boxes, count: db.batches.length },
          { id: "readings", label: "Live readings", icon: Activity },
        ]}
      />
      {tab === "batches" && <BatchesPage embedded />}
      {tab === "readings" && <ReadingsPage embedded />}
    </div>
  );
}

const AUDIT_TABS = ["audit", "reports"] as const;
type AuditTab = (typeof AUDIT_TABS)[number];

export function AuditReportsHub({ defaultTab = "audit" }: { defaultTab?: AuditTab }) {
  const { guide, go } = useWorkspace();
  const { db } = useStore();
  const [tab, setTab] = useUrlParam<AuditTab>("tab", defaultTab, AUDIT_TABS);
  const openTickets = db.tickets.filter((t) => t.status === "open").length;

  return (
    <div className="space-y-6">
      <PageHeader
        guide={guide}
        title="Audit & reports"
        description="Inspect immutable administrative and chamber activity logs, or export network-wide operational summaries."
        actions={<Button variant="outline" size="sm" icon={LifeBuoy} onClick={() => go("trust", "?tab=support")}>Support inbox{openTickets ? ` (${openTickets})` : ""}</Button>}
      />
      <Tabs
        sticky
        ariaLabel="Audit and report sections"
        value={tab}
        onChange={(v) => setTab(v, { replace: false, resetPage: true })}
        items={[
          { id: "audit", label: "Audit trail", icon: ScrollText },
          { id: "reports", label: "Export reports", icon: FileBarChart },
        ]}
      />
      {tab === "audit" && <AuditPage embedded />}
      {tab === "reports" && <ReportsPage embedded />}
    </div>
  );
}

const SYSTEM_TABS = ["config", "services", "evidence"] as const;
type SystemTab = (typeof SYSTEM_TABS)[number];

export function SystemHub({ defaultTab = "config" }: { defaultTab?: SystemTab }) {
  const { guide } = useWorkspace();
  const [tab, setTab] = useUrlParam<SystemTab>("tab", defaultTab, SYSTEM_TABS);

  return (
    <div className="space-y-6">
      <PageHeader
        guide={guide}
        title="System"
        description="Manage versioned reference growing recipes, inspect service health and workspace snapshots, and track hardware acceptance evidence."
      />
      <Tabs
        sticky
        ariaLabel="System governance sections"
        value={tab}
        onChange={(v) => setTab(v, { replace: false, resetPage: true })}
        items={[
          { id: "config", label: "Configuration", icon: Settings },
          { id: "services", label: "Backups & services", icon: DatabaseBackup },
          { id: "evidence", label: "Evidence", icon: BadgeCheck },
        ]}
      />
      {tab === "config" && <ConfigPage embedded />}
      {tab === "services" && <ServicesPage embedded />}
      {tab === "evidence" && (
        <div className="space-y-6">
          <EvidencePage embedded />
          <RecordedEvidence />
        </div>
      )}
    </div>
  );
}

export { VerificationPage, AccreditationPage, NameCorrectionsPanel };

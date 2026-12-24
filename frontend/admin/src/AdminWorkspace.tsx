import type { Role } from '@shared/design/lib/core';
import { Workspace } from '@shared/design/workspace/Workspace';
import { AdminOverview } from '@shared/design/workspace/pages/Overview';
import { AlertsPage, DevicesPage, IrrigationPage } from '@shared/design/workspace/pages/Monitoring';
import { EvaluationsPage, ListingPage, ProducersPage } from '@shared/design/workspace/pages/Production';
import { LogsPage } from '@shared/design/workspace/pages/Records';
import { AccreditationPage, ChambersPage, VerificationPage } from '@shared/design/workspace/pages/Admin';
import {
  AccountsAccessHub,
  AuditReportsHub,
  OperationsHub,
  SystemHub,
  TrustSupportHub,
} from '@shared/design/workspace/pages/AdminHubs';
import { HelpPage, ProfilePage } from '@shared/design/workspace/pages/Account';
import { BatchDetailPage } from '@shared/design/workspace/pages/BatchDetail';

function renderAdminPage(_role: Role, page: string, sub?: string) {
  switch (page) {
    case 'overview': return <AdminOverview />;
    /* Separated Operator & Evaluator approvals */
    case 'verification': return <VerificationPage />;
    case 'accreditation': return <AccreditationPage />;
    case 'approvals': return <VerificationPage />;
    /* Consolidated hubs */
    case 'accounts': return <AccountsAccessHub defaultTab="growers" />;
    case 'trust': return <TrustSupportHub defaultTab="reports" />;
    case 'chambers': return <ChambersPage />;
    case 'operations': return <OperationsHub defaultTab="batches" />;
    case 'alerts': return <AlertsPage />;
    case 'audit': return <AuditReportsHub defaultTab="audit" />;
    case 'system': return <SystemHub defaultTab="config" />;
    /* Backwards-compatible legacy route aliases */
    case 'roles': return <AccountsAccessHub defaultTab="roles" />;
    case 'moderation': return <TrustSupportHub defaultTab="reports" />;
    case 'support': return <TrustSupportHub defaultTab="support" />;
    case 'batches': return sub ? <BatchDetailPage id={sub} /> : <OperationsHub defaultTab="batches" />;
    case 'readings': return <OperationsHub defaultTab="readings" />;
    case 'reports': return <AuditReportsHub defaultTab="reports" />;
    case 'config': return <SystemHub defaultTab="config" />;
    case 'services': return <SystemHub defaultTab="services" />;
    case 'evidence': return <SystemHub defaultTab="evidence" />;
    /* Utility & shared routes */
    case 'devices': return <DevicesPage />;
    case 'irrigation': return <IrrigationPage />;
    case 'evaluations': return <EvaluationsPage />;
    case 'producers': return <ProducersPage />;
    case 'listing': return <ListingPage />;
    case 'logs': return <LogsPage />;
    case 'profile': return <ProfilePage />;
    case 'help': return <HelpPage />;
    default: return null;
  }
}

export default function AdminWorkspace({ page, sub }: { page: string; sub?: string }) {
  return <Workspace page={page} sub={sub} renderCustomPage={renderAdminPage} />;
}

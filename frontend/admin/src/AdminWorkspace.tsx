import type { Role } from '@shared/design/lib/core';
import { Workspace } from '@shared/design/workspace/Workspace';
import { AccessManagement } from '@shared/design/workspace/AccessManagement';
import { RecordedEvidence } from '@shared/design/workspace/RecordedEvidence';
import { AdminOverview } from '@shared/design/workspace/pages/Overview';
import { AlertsPage, DevicesPage, IrrigationPage, ReadingsPage } from '@shared/design/workspace/pages/Monitoring';
import { BatchesPage, EvaluationsPage, ListingPage, ProducersPage } from '@shared/design/workspace/pages/Production';
import { AuditPage, EvidencePage, LogsPage, ReportsPage } from '@shared/design/workspace/pages/Records';
import { AccountsPage, AccreditationPage, ChambersPage, ModerationPage, RolesPage, VerificationPage } from '@shared/design/workspace/pages/Admin';
import { ServicesPage } from '@shared/design/workspace/pages/Services';
import { ConfigPage } from '@shared/design/workspace/pages/Configuration';
import { HelpPage, ProfilePage } from '@shared/design/workspace/pages/Account';
import { BatchDetailPage } from '@shared/design/workspace/pages/BatchDetail';
import { SupportPage } from '@shared/design/workspace/pages/Support';

function renderAdminPage(_role: Role, page: string, sub?: string) {
  switch (page) {
    case 'overview': return <AdminOverview />;
    case 'verification': return <VerificationPage />;
    case 'accreditation': return <AccreditationPage />;
    case 'accounts': return <AccountsPage />;
    case 'roles': return <div className="space-y-6"><RolesPage /><AccessManagement /></div>;
    case 'moderation': return <ModerationPage />;
    case 'support': return <SupportPage />;
    case 'chambers': return <ChambersPage />;
    case 'batches': return sub ? <BatchDetailPage id={sub} /> : <BatchesPage />;
    case 'readings': return <ReadingsPage />;
    case 'alerts': return <AlertsPage />;
    case 'devices': return <DevicesPage />;
    case 'irrigation': return <IrrigationPage />;
    case 'evaluations': return <EvaluationsPage />;
    case 'producers': return <ProducersPage />;
    case 'listing': return <ListingPage />;
    case 'config': return <ConfigPage />;
    case 'services': return <ServicesPage />;
    case 'audit': return <AuditPage />;
    case 'reports': return <ReportsPage />;
    case 'logs': return <LogsPage />;
    case 'evidence': return <div className="space-y-6"><EvidencePage /><RecordedEvidence /></div>;
    case 'profile': return <ProfilePage />;
    case 'help': return <HelpPage />;
    default: return null;
  }
}

export default function AdminWorkspace({ page, sub }: { page: string; sub?: string }) {
  return <Workspace page={page} sub={sub} renderCustomPage={renderAdminPage} />;
}

import { lazy, Suspense, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import { StoreProvider, useStore } from '@shared/design/lib/store';
import { TelemetryProvider } from '@shared/design/lib/telemetry';
import { navigate, useRoute } from '@shared/design/lib/hooks';
import type { Role } from '@shared/design/lib/core';
import { Button, Callout, ConfirmProvider, PageSkeleton, ToastProvider, useToast } from '@shared/design/components/kit';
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
import {
  AdminAcceptInvitePage,
  AdminAccessDeniedBarrier,
  AdminMandatoryMfaGate,
  AdminSignInPage,
} from './AdminAuth';

const LazyCheck = lazy(() => Promise.resolve({ default: () => null }));

function Feedback() {
  const toast = useToast();
  useEffect(() => {
    const show = (event: Event) =>
      toast({
        title: 'Could not complete this action',
        description: (event as CustomEvent<string>).detail,
        tone: 'error',
      });
    window.addEventListener('sproutsync:failure', show);
    return () => window.removeEventListener('sproutsync:failure', show);
  }, [toast]);
  return null;
}

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return <PageSkeleton />;
}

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

function AdminRouter() {
  const path = useRoute();
  const { session, profile, adminBootstrap, adminDenied, checking, error, refresh, actions, mfaRequired } = useStore();
  const seg = path.split('/').filter(Boolean);

  useEffect(() => {
    document.title = `${seg[1] ? seg[1].replaceAll('-', ' ') : 'Admin Console'} · SproutSync Admin`;
  }, [path]);

  if (seg[0] === 'accept-invite') return <AdminAcceptInvitePage />;

  if (checking) return <PageSkeleton />;
  if (!session) return <AdminSignInPage />;

  if (adminDenied) return <AdminAccessDeniedBarrier />;
  if (error && !adminBootstrap && !profile) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas p-6">
        <Callout
          tone="red"
          title="Could not verify administrator session"
          action={
            <div className="flex gap-2">
              <Button size="sm" icon={RefreshCw} onClick={refresh}>Try again</Button>
              <Button size="sm" variant="outline" onClick={async () => { await actions.signOut('user'); navigate('/'); }}>
                Sign out
              </Button>
            </div>
          }
        >
          {error}
        </Callout>
      </main>
    );
  }

  if (!adminBootstrap) return <PageSkeleton />;

  // Mandatory TOTP enrollment gate before ANY operational Admin page opens.
  if (!adminBootstrap.mfa_enrolled) return <AdminMandatoryMfaGate />;

  // Enrolled admin with aal1 session must complete 6-digit TOTP challenge.
  if (mfaRequired || adminBootstrap.aal !== 'aal2') return <AdminSignInPage />;

  if (!profile) return <PageSkeleton />;

  if (seg[0] !== 'admin' || !seg[1]) return <Redirect to="/admin/overview" />;

  return <Workspace page={seg[1]} sub={seg[2]} renderCustomPage={renderAdminPage} />;
}

export function AdminApp() {
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider adminMode>
        <TelemetryProvider>
          <ToastProvider>
            <ConfirmProvider>
              <Feedback />
              <Suspense fallback={<PageSkeleton />}>
                <LazyCheck />
                <AdminRouter />
              </Suspense>
            </ConfirmProvider>
          </ToastProvider>
        </TelemetryProvider>
      </StoreProvider>
    </MotionConfig>
  );
}

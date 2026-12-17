import { lazy, Suspense, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import { StoreProvider, useStore } from '@shared/design/lib/store';
import { TelemetryProvider } from '@shared/design/lib/telemetry';
import { navigate, useRoute } from '@shared/design/lib/hooks';
import type { Role } from '@shared/design/lib/core';
import { Button, Callout, ConfirmProvider, PageSkeleton, ToastProvider, useToast } from '@shared/design/components/kit';
import {
  AdminAcceptInvitePage,
  AdminAccessDeniedBarrier,
  AdminMandatoryMfaGate,
  AdminSignInPage,
} from './AdminAuth';

// Route-level code-splitting: Admin login never downloads workspace pages or Recharts.
const Workspace = lazy(() => import('@shared/design/workspace/Workspace').then((m) => ({ default: m.Workspace })));
const AccessManagement = lazy(() => import('@shared/design/workspace/AccessManagement').then((m) => ({ default: m.AccessManagement })));
const RecordedEvidence = lazy(() => import('@shared/design/workspace/RecordedEvidence').then((m) => ({ default: m.RecordedEvidence })));
const AdminOverview = lazy(() => import('@shared/design/workspace/pages/Overview').then((m) => ({ default: m.AdminOverview })));
const AlertsPage = lazy(() => import('@shared/design/workspace/pages/Monitoring').then((m) => ({ default: m.AlertsPage })));
const DevicesPage = lazy(() => import('@shared/design/workspace/pages/Monitoring').then((m) => ({ default: m.DevicesPage })));
const IrrigationPage = lazy(() => import('@shared/design/workspace/pages/Monitoring').then((m) => ({ default: m.IrrigationPage })));
const ReadingsPage = lazy(() => import('@shared/design/workspace/pages/Monitoring').then((m) => ({ default: m.ReadingsPage })));
const BatchesPage = lazy(() => import('@shared/design/workspace/pages/Production').then((m) => ({ default: m.BatchesPage })));
const EvaluationsPage = lazy(() => import('@shared/design/workspace/pages/Production').then((m) => ({ default: m.EvaluationsPage })));
const ListingPage = lazy(() => import('@shared/design/workspace/pages/Production').then((m) => ({ default: m.ListingPage })));
const ProducersPage = lazy(() => import('@shared/design/workspace/pages/Production').then((m) => ({ default: m.ProducersPage })));
const AuditPage = lazy(() => import('@shared/design/workspace/pages/Records').then((m) => ({ default: m.AuditPage })));
const EvidencePage = lazy(() => import('@shared/design/workspace/pages/Records').then((m) => ({ default: m.EvidencePage })));
const LogsPage = lazy(() => import('@shared/design/workspace/pages/Records').then((m) => ({ default: m.LogsPage })));
const ReportsPage = lazy(() => import('@shared/design/workspace/pages/Records').then((m) => ({ default: m.ReportsPage })));
const AccountsPage = lazy(() => import('@shared/design/workspace/pages/Admin').then((m) => ({ default: m.AccountsPage })));
const AccreditationPage = lazy(() => import('@shared/design/workspace/pages/Admin').then((m) => ({ default: m.AccreditationPage })));
const ChambersPage = lazy(() => import('@shared/design/workspace/pages/Admin').then((m) => ({ default: m.ChambersPage })));
const ModerationPage = lazy(() => import('@shared/design/workspace/pages/Admin').then((m) => ({ default: m.ModerationPage })));
const RolesPage = lazy(() => import('@shared/design/workspace/pages/Admin').then((m) => ({ default: m.RolesPage })));
const VerificationPage = lazy(() => import('@shared/design/workspace/pages/Admin').then((m) => ({ default: m.VerificationPage })));
const ServicesPage = lazy(() => import('@shared/design/workspace/pages/Services').then((m) => ({ default: m.ServicesPage })));
const ConfigPage = lazy(() => import('@shared/design/workspace/pages/Configuration').then((m) => ({ default: m.ConfigPage })));
const HelpPage = lazy(() => import('@shared/design/workspace/pages/Account').then((m) => ({ default: m.HelpPage })));
const ProfilePage = lazy(() => import('@shared/design/workspace/pages/Account').then((m) => ({ default: m.ProfilePage })));
const BatchDetailPage = lazy(() => import('@shared/design/workspace/pages/BatchDetail').then((m) => ({ default: m.BatchDetailPage })));
const SupportPage = lazy(() => import('@shared/design/workspace/pages/Support').then((m) => ({ default: m.SupportPage })));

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
      <main className="grid min-h-dvh place-items-center bg-[#091C15] p-6">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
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
        </div>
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

  return (
    <TelemetryProvider>
      <Suspense fallback={<PageSkeleton />}>
        <Workspace page={seg[1]} sub={seg[2]} renderCustomPage={renderAdminPage} />
      </Suspense>
    </TelemetryProvider>
  );
}

export function AdminApp() {
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider adminMode>
        <ToastProvider>
          <ConfirmProvider>
            <Feedback />
            <Suspense fallback={<PageSkeleton />}>
              <AdminRouter />
            </Suspense>
          </ConfirmProvider>
        </ToastProvider>
      </StoreProvider>
    </MotionConfig>
  );
}

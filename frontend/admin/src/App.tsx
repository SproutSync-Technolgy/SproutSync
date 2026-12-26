import { lazy, Suspense, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import { StoreProvider, useStore } from '@shared/design/lib/store';
import { TelemetryProvider } from '@shared/design/lib/telemetry';
import { navigate, useRoute } from '@shared/design/lib/hooks';
import { Button, Callout, ConfirmProvider, PageSkeleton, ToastProvider, useToast } from '@shared/design/components/kit';
import {
  AdminAcceptInvitePage,
  AdminAccessDeniedBarrier,
  AdminForgotPasswordPage,
  AdminMandatoryMfaGate,
  AdminSignInPage,
} from './AdminAuth';

const AdminWorkspace = lazy(() =>
  import('./AdminWorkspace').catch(() => ({
    default: () => (
      <main className="mx-auto max-w-lg p-6">
        <Callout
          tone="red"
          title="Could not load the admin workspace"
          action={<Button icon={RefreshCw} onClick={() => window.location.reload()}>Reload</Button>}
        >
          Check your connection and reload to try again.
        </Callout>
      </main>
    ),
  })),
);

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

function AdminRouter() {
  const path = useRoute();
  const { session, profile, adminBootstrap, adminDenied, checking, error, refresh, actions, mfaRequired } = useStore();
  const seg = path.split('/').filter(Boolean);

  useEffect(() => {
    document.title = `${seg[1] ? seg[1].replaceAll('-', ' ') : 'Admin Console'} · SproutSync Admin`;
  }, [path]);

  if (seg[0] === 'accept-invite') return <AdminAcceptInvitePage />;
  if (seg[0] === 'forgot' || seg[0] === 'reset-password') {
    return <AdminForgotPasswordPage recovery={seg[0] === 'reset-password'} />;
  }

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

  return <AdminWorkspace page={seg[1]} sub={seg[2]} />;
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
                <AdminRouter />
              </Suspense>
            </ConfirmProvider>
          </ToastProvider>
        </TelemetryProvider>
      </StoreProvider>
    </MotionConfig>
  );
}

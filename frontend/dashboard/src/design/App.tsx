import { lazy, Suspense, useEffect } from "react";
import { MotionConfig } from "motion/react";
import { ArrowLeft, RefreshCw, ShieldCheck } from "lucide-react";
import { StoreProvider, useStore, decodeSegment } from "./lib/store";
import { TelemetryProvider } from "./lib/telemetry";
import { navigate, useRoute } from "./lib/hooks";
import { Button, Callout, ConfirmProvider, Logo, PageSkeleton, ToastProvider, useToast } from "./components/kit";
import { Landing } from "./public/Landing";
import { ProductsPage } from "./public/Products";
const StorefrontPage = lazy(() => import("./public/Storefront").then(m => ({ default: m.StorefrontPage })));
const SignInPage = lazy(() => import("./auth/Auth").then(m => ({ default: m.SignInPage })));
const RegisterPage = lazy(() => import("./auth/Auth").then(m => ({ default: m.RegisterPage })));
const ForgotPage = lazy(() => import("./auth/Auth").then(m => ({ default: m.ForgotPage })));
const CompleteProfile = lazy(() => import("./auth/Auth").then(m => ({ default: m.CompleteProfile })));
const PendingAccess = lazy(() => import("./auth/PendingAccess").then(m => ({ default: m.PendingAccess })));
const Workspace = lazy(() => import("./workspace/Workspace").then((m) => ({ default: m.Workspace })));
const Mobile = lazy(() => import("./mobile/MobileApp").then((m) => ({ default: m.MobilePage })));
const MobileDownload=lazy(()=>import("../components/MobileDownload").then(m=>({default:m.MobileDownload})));

function Feedback() {
  const toast = useToast();
  useEffect(() => { const show = (event: Event) => toast({ title: "Could not complete this action", description: (event as CustomEvent<string>).detail, tone: "error" }); window.addEventListener("sproutsync:failure", show); return () => window.removeEventListener("sproutsync:failure", show); }, [toast]);
  return null;
}
function Redirect({ to }: { to: string }) { useEffect(() => navigate(to, { replace: true }), [to]); return <PageSkeleton />; }
function Router() {
  const path = useRoute();
  const { session, profile, checking, error, refresh, actions,mfaRequired } = useStore();
  const seg = path.split("/").filter(Boolean);
  const admin = profile && ["admin", "superadmin"].includes(profile.role);
  const staff = profile && ["admin", "superadmin", "operator", "evaluator"].includes(profile.role);
  const legacy = seg[0] === "operator" || seg[0] === "superadmin" || seg[0] === "dashboard";
  useEffect(() => { document.title = `${seg[1] ? seg[1].replaceAll("-", " ") : seg[0] || "Smart sprout growing"} · SproutSync`; }, [path]);
  if (legacy) {const aliases:Record<string,string>={home:"overview",production:"batches",system:"devices",registry:"chambers",settings:"profile",approvals:"verification"};const destination=seg[1]?`${aliases[seg[1]]??seg[1]}${seg[2]?`/${seg[2]}`:''}`:'overview';return <Redirect to={`${seg[0] === "superadmin" || admin ? "/admin" : "/workspace"}/${destination}`} />;}
  if (!seg[0]) return <Landing />;
  if (seg[0] === "products") return seg[1] ? <StorefrontPage serial={decodeSegment(seg[1])} /> : <ProductsPage />;
  if (seg[0] === "system") return <Redirect to="/" />;
  if (seg[0]==="download")return <MobileDownload/>;
  if (["app", "mobile"].includes(seg[0])) {
    if(checking || session && !profile && !error && !mfaRequired)return <PageSkeleton/>;
    if(session && (mfaRequired || !profile?.profile_complete || !staff))return <Redirect to="/workspace/overview"/>;
    return <Mobile />;
  }
  if (seg[0] === "forgot" || seg[0] === "reset-password") return <ForgotPage recovery={seg[0] === "reset-password"} />;
  if (seg[0] === "register") return <RegisterPage />;
  if (seg[0] === "login") return checking?<PageSkeleton/>:mfaRequired?<SignInPage admin={Boolean(admin)}/>:profile && staff ? <Redirect to={admin ? "/admin/overview" : "/workspace/overview"} /> : <SignInPage />;
  if (["workspace", "admin"].includes(seg[0])) {
    if (checking || session && !profile && !error && !mfaRequired) return <PageSkeleton />;
    if (!session) return seg[0] === "admin" ? <SignInPage admin /> : <Redirect to="/login" />;
    if(mfaRequired)return <SignInPage admin={Boolean(admin)}/>;
    if (error && !profile) return <main className="grid min-h-screen place-items-center bg-canvas p-6"><Callout tone="red" title="We couldn’t open your workspace" action={<Button icon={RefreshCw} onClick={refresh}>Try again</Button>}>{error}</Callout></main>;
    if (profile && !profile.profile_complete) return <CompleteProfile />;
    if (!staff) return <PendingAccess/>;
    if (seg[0] === "admin" && !admin) return <main className="grid min-h-screen place-items-center bg-canvas p-6"><section className="max-w-md rounded-[28px] border border-line bg-white p-8 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-amber-600" /><h1 className="mt-4 text-xl font-bold">Administrator access required</h1><p className="mt-2 text-sm text-stone-500">Your account cannot open the administrator console.</p><Button className="mt-6" onClick={() => navigate("/workspace/overview")}>Open my workspace</Button></section></main>;
    if (seg[0] === "workspace" && admin) return <Redirect to={`/admin/${seg.slice(1).join("/") || "overview"}`} />;
    if (!seg[1]) return <Redirect to={admin ? "/admin/overview" : "/workspace/overview"} />;
    return <Workspace page={seg[1]} sub={seg[2]} />;
  }
  return <main className="grid min-h-screen place-items-center bg-canvas px-6"><section className="max-w-md text-center"><Logo /><p className="mt-6 font-display text-6xl font-semibold text-emerald-700">404</p><h1 className="mt-2 text-2xl font-bold text-forest-900">This page doesn’t exist</h1><p className="mt-2 text-sm text-stone-500">The link may be old or mistyped.</p><div className="mt-6 flex justify-center gap-2"><Button variant="outline" icon={ArrowLeft} onClick={() => history.back()}>Go back</Button><Button onClick={() => navigate("/")}>SproutSync home</Button></div></section></main>;
}
export function App() {
  return <MotionConfig reducedMotion="user"><StoreProvider><TelemetryProvider><ToastProvider><ConfirmProvider><Feedback /><Suspense fallback={<PageSkeleton />}><Router /></Suspense></ConfirmProvider></ToastProvider></TelemetryProvider></StoreProvider></MotionConfig>;
}

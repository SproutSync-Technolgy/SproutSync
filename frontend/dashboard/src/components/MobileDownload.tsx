import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, Smartphone } from "lucide-react";
import { Button } from "../design/components/kit";
import { navigate } from "../design/lib/hooks";

type Release = {
  available: true;
  version: string;
  url: string;
  size_bytes: number;
  sha256: string;
  channel: string;
  platform: string;
};

function validRelease(value: unknown): value is Release {
  if (!value || typeof value !== "object") return false;
  const file = value as Partial<Release>;
  return file.available === true &&
    typeof file.url === "string" && /^\/downloads\/[a-z0-9_-][a-z0-9_.-]*\.apk$/i.test(file.url) &&
    typeof file.sha256 === "string" && /^[a-f0-9]{64}$/i.test(file.sha256) &&
    typeof file.size_bytes === "number" && Number.isSafeInteger(file.size_bytes) && file.size_bytes > 0 &&
    typeof file.channel === "string" && typeof file.platform === "string" && typeof file.version === "string";
}

class MissingPackage extends Error {}

async function getRelease(signal: AbortSignal) {
  const options = { signal, cache: "no-store", redirect: "error" } as const;
  const metadata = await fetch("/downloads/mobile-release.json", options);
  if (metadata.status === 404 || metadata.headers.get("content-type")?.includes("text/html")) throw new MissingPackage();
  if (!metadata.ok) throw new Error();
  const file: unknown = await metadata.json();
  if (!validRelease(file)) throw new MissingPackage();

  // Some hosts do not implement HEAD. Request only the ZIP signature in
  // that case, and cancel the stream if the server ignores the range.
  const check = await fetch(file.url, { ...options, method: "HEAD" });
  if ([403, 405, 501].includes(check.status)) {
    const probe = await fetch(file.url, { ...options, headers: { Range: "bytes=0-3" } });
    try {
      if (!probe.ok || probe.headers.get("content-type")?.includes("text/html")) throw new MissingPackage();
      const size = probe.status === 206
        ? probe.headers.get("content-range")?.split("/")[1]
        : probe.headers.get("content-length");
      if (size && Number(size) !== file.size_bytes) throw new MissingPackage();
      if (probe.status === 206) {
        const bytes = new Uint8Array(await probe.arrayBuffer());
        if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 3 || bytes[3] !== 4) throw new MissingPackage();
      }
    } finally {
      if (!probe.bodyUsed) await probe.body?.cancel();
    }
  } else {
    const size = check.headers.get("content-length");
    if (check.status === 404 || check.headers.get("content-type")?.includes("text/html") ||
        (check.ok && size !== null && Number(size) !== file.size_bytes)) throw new MissingPackage();
    if (!check.ok) throw new Error();
  }
  return file;
}

export function MobileDownload() {
  const [release, setRelease] = useState<Release | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [requested, setRequested] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    let active = true;
    setLoading(true);
    getRelease(controller.signal)
      .then(file => { if (active) setRelease(file); })
      .catch(error => { if (active) { setRelease(null); setMissing(error instanceof MissingPackage); } })
      .finally(() => {
        clearTimeout(timer);
        if (active) setLoading(false);
      });
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [attempt]);

  useEffect(() => {
    if (loading || !release || !link.current || new URLSearchParams(location.search).get("start") !== "1") return;
    history.replaceState(history.state, "", "/download");
    link.current.click();
  }, [loading, release]);

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4 py-8">
      <section className="w-full max-w-md rounded-[28px] border border-line bg-white p-6 shadow-sm sm:p-8">
        <button onClick={() => navigate("/")} className="mb-7 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">
          <ArrowLeft size={16} aria-hidden/> Back to home
        </button>
        <h1 className="font-display text-3xl font-semibold text-forest-900">SproutSync for Android</h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">
          Browse growers without an account or sign in to check batches and alerts.
        </p>
        {loading ? (
          <p className="mt-6 text-sm" role="status">Checking the Android download…</p>
        ) : release ? (
          <>
            <div className="mt-6 rounded-2xl bg-canvas p-4 text-sm text-forest-900">
              <p className="flex items-center gap-2 font-semibold"><Smartphone size={18} aria-hidden/>{release.platform}</p>
              <p className="mt-2 text-xs text-stone-600">Version {release.version} · {(release.size_bytes / 1024 / 1024).toFixed(1)} MB</p>
              {release.channel === "Internal Android build" && <p className="mt-3">Test build · Use an internet connection to sign in and sync records.</p>}
              {release.channel === "Internal USB build" && <p className="mt-3">This test build needs a USB connection to the SproutSync computer to save staff updates.</p>}
              {release.channel.includes("unavailable") && <p className="mt-3">This build can display records but cannot save staff updates.</p>}
            </div>
            <p className="mt-5 text-sm text-stone-600" role="status">
              {requested ? "Look for SproutSync.apk in Downloads. If it didn’t start, use the button below." : "Open the APK on your Android phone to install the app."}
            </p>
            <a ref={link} href={release.url} download="SproutSync.apk" onClick={() => setRequested(true)}
               className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-700 px-4 py-3 font-semibold text-white hover:bg-emerald-800">
              <Download size={18} aria-hidden/>{requested ? "Download again" : "Download Android app"}
            </a>
            <details className="mt-5 text-xs text-stone-600">
              <summary className="cursor-pointer">Verify the file</summary>
              <p className="mt-2 break-all">SHA-256 {release.sha256}</p>
            </details>
          </>
        ) : (
          <div className="mt-6 space-y-4">
            <p role="alert" className="text-sm text-stone-700">{missing ? "The Android download is unavailable on this site. The app package is missing or out of date." : "Couldn’t reach the download server. Check your connection and try again."}</p>
            <Button block onClick={() => setAttempt(n => n + 1)}>Try again</Button>
          </div>
        )}
      </section>
    </main>
  );
}

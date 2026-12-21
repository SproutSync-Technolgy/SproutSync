import type { Plugin } from "vite";

/** Stamp the actual HTML, including deployments built outside GitHub Actions. */
export function releaseStamp(app: "home" | "admin"): Plugin {
  return {
    name: "sproutsync-release",
    apply: "build",
    transformIndexHtml() {
      const revision = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || "";
      if (!/^[0-9a-f]{40}$/.test(revision)) return [];
      return [{
        tag: "meta",
        attrs: { name: "sproutsync-release", content: `${app}@${revision}` },
        injectTo: "head",
      }];
    },
  };
}

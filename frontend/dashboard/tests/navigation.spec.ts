import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {test,expect} from "@playwright/test";
import {adminOrigin, mock} from "./fixtures/workspace";
test("public layout and every primary destination",async({page})=>{
  await mock(page); const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/");await expect(page.getByRole("heading",{name:"Fresh sprouts, grown on schedule."})).toBeVisible();
  await page.screenshot({path:"../../.tools/design-home-desktop.png",fullPage:true});
  await page.getByRole("button",{name:"Browse fresh sprouts",exact:true}).first().click();await expect(page.getByRole("heading",{name:"Green Valley",exact:true})).toBeVisible();
  await page.getByRole("button",{name:/Fresh mung bean sprouts from Green Valley/}).click();await expect(page.getByRole("heading",{name:"Green Valley",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Sign in",exact:true}).first().click();await expect(page.getByRole("heading",{name:"Welcome back",exact:true})).toBeVisible();
  await page.getByRole("list",{name:"Choose your role"}).getByRole("listitem").filter({hasText:/^Grower/}).click();await expect(page.getByLabel("Email address",{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});
test("Get started and header Sign up open registration, Sign in opens login", async ({ page }) => {
  await mock(page);
  const header = page.getByRole("banner");
  const signIn = header.getByRole("button", { name: "Sign in", exact: true });
  const signUp = header.getByRole("button", { name: "Sign up", exact: true });
  const start = page.getByRole("main").getByRole("button", { name: "Get started", exact: true });
  for (const width of [1280, 390, 360, 320, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(signIn).toBeInViewport({ ratio: 1 });
    await expect(signUp).toBeInViewport({ ratio: 1 });
    await expect(start).toBeVisible();
    expect(await header.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (width !== 1280 && width !== 390) continue;
    for (const action of [start, signUp]) {
      await action.click();
      await expect(page).toHaveURL(/\/register$/);
      await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
      await expect(page.getByLabel("Full name", {exact:true})).toBeVisible();
      await page.goBack();
    }
    await signIn.click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  }
});

for(const [role,base,pages] of [
  ["operator","/workspace",["overview","batches","irrigation","readings","alerts","devices","evaluations","listing","reports","logs","profile","help"]],
  ["evaluator","/workspace",["overview","evaluations","producers","batches","readings","reports","evidence","profile","help"]],
  ["admin",adminOrigin + "/admin",["overview","verification","accreditation","accounts","roles","moderation","support","chambers","batches","readings","alerts","config","services","audit","reports","evidence","profile","help"]],
] as const) {
 test(`${role}: all workspace pages render with scoped records and no runtime errors`,async({page})=>{
   test.setTimeout(120000);
   await mock(page,role);const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
   for (const destination of pages) {
     await page.goto(`${base}/${destination}`);
     await expect(page.getByRole("main")).toBeVisible();
     await expect(page.getByRole("heading").first()).toBeVisible();
     await expect(page.getByRole("complementary", {name: "Workspace navigation"})).toBeVisible();
     await expect(page.getByText("SproutSync could not load")).toHaveCount(0);
     await expect(page.getByRole("heading", {name: /This page doesn.t exist/})).toHaveCount(0);
   }
   expect(errors).toEqual([]);await page.goto(`${base}/overview`);await expect(page.getByRole("heading").first()).toBeVisible();await page.screenshot({path:`../../.tools/design-${role}-desktop.png`,fullPage:true});
 });
}
test("mobile menu, buyer flow and responsive canvas",async({page})=>{
 await mock(page);await page.setViewportSize({width:390,height:844});await page.goto("/");await page.getByRole("button",{name:"Open menu",exact:true}).click();await page.getByRole("navigation",{name:"Mobile",exact:true}).getByRole("button",{name:"Fresh sprouts",exact:true}).click();await expect(page.getByRole("heading",{name:"Green Valley",exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:"../../.tools/design-directory-mobile.png",fullPage:true});
});
test("unknown and protected URLs have a recovery path",async({page})=>{await mock(page);await page.goto("/does-not-exist");await expect(page.getByRole("heading",{name:"This page doesn’t exist"})).toBeVisible();await page.goto("/workspace/batches");await expect(page.getByRole("heading",{name:"Welcome back"})).toBeVisible();});
test("public and staff pages omit design-only banners and navigation",async({page})=>{
 await mock(page); await page.goto("/system"); await expect(page).toHaveURL(/\/$/);
 await expect(page.getByRole("heading",{level:1})).toBeVisible();
 await expect(page.getByText(/thesis prototype|connected growing workspace|system design/i)).toHaveCount(0);
});
const release = {
  available: true, version: "0.3.1", url: "/downloads/SproutSync.apk", size_bytes: 4,
  platform: "Android 7.0+ (ARM64)", channel: "Internal USB build", sha256: "b".repeat(64),
};

test("one download action starts one APK download and never opens a browser app", async ({page}) => {
  test.setTimeout(120000);
  await mock(page);
  let files = 0;
  page.on("download", () => files++);
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.request.get("/downloads/mobile-release.json");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.channel).toBe("Internal Android build");
  await page.goto("/");
  await expect(page.getByText(/Open mobile app|Open the grower workspace|Where do you fit in|No signal|Cycle not reported/)).toHaveCount(0);
  const action = page.getByRole("link", {name:"Download mobile app",exact:true});
  await expect(action).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download", {timeout: 30000}),
    action.click(),
  ]);
  expect(download.suggestedFilename()).toBe("SproutSync.apk");
  expect(await download.failure()).toBeNull();
  const hash = createHash("sha256");
  const stream = createReadStream(await download.path());
  for await (const chunk of stream) hash.update(chunk);
  expect(stream.bytesRead).toBe(manifest.size_bytes);
  expect(hash.digest("hex")).toBe(manifest.sha256);
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(action).toBeVisible();
  expect(files).toBe(1);
});

test("mobile menu and public footer download directly without a metadata request", async ({page}) => {
  await mock(page);
  await page.setViewportSize({width: 375, height: 812});
  const metadata: string[] = [];
  page.on("request", request => {
    if (request.url().endsWith("/mobile-release.json")) metadata.push(request.url());
  });
  await page.route("**/downloads/sproutsync-preview.apk", route => route.fulfill({
    contentType: "application/vnd.android.package-archive", body: "test"
  }));
  await page.goto("/products");
  await page.getByRole("button", {name:"Open menu"}).click();
  for (const link of [
    page.getByRole("navigation", {name:"Mobile"}).getByRole("link", {name:"Download mobile app"}),
    page.getByRole("contentinfo").getByRole("link", {name:"Android download"}),
  ]) {
    const [file] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(file.suggestedFilename()).toBe("SproutSync.apk");
    expect(await file.failure()).toBeNull();
    await expect(page).toHaveURL(/\/products$/);
  }
  expect(metadata).toEqual([]);
});

test("old app bookmarks show the download page and recover from missing files", async ({ page }) => {
  await mock(page,"operator");
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/downloads/mobile-release.json", r => r.fulfill({json:release}));
  let missing = true;
  await page.route("**/downloads/SproutSync.apk", r => r.fulfill(missing ?
    {status:404} : {status:200, headers:{"content-length":"4"},body:""}));
  for (const url of ["/app", "/mobile"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/download$/);
    await expect(page.getByRole("heading",{name:"SproutSync for Android"})).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("unavailable");
    await expect(page.getByText(/Open mobile web|Skip|How will you use/)).toHaveCount(0);
  }
  missing = false;
  await page.getByRole("button",{name:"Try again"}).click();
  await expect(page.getByRole("link",{name:"Download Android app"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole("button",{name:"Back to home"}).click();
  await page.getByRole("button",{name:"Workspace",exact:true}).click();
  await expect(page).toHaveURL(/\/workspace\/overview$/);
  await expect(page.getByRole("heading").first()).toBeVisible();
});

test("Android downloads work on hosts without HEAD but reject a web-page fallback", async ({ page }) => {
  await mock(page);
  let fallback = true;
  await page.route("**/downloads/mobile-release.json", r => r.fulfill({ json: release }));
  await page.route("**/downloads/SproutSync.apk", async route => {
    if (route.request().method() === "HEAD") return route.fulfill({status: 405});
    expect(route.request().headers().range).toBe("bytes=0-3");
    if (fallback) return route.fulfill({ contentType: "text/html", body: "<html></html>" });
    await route.fulfill({status: 206, headers: {"content-range":"bytes 0-3/4"},
      body: Buffer.from([0x50, 0x4b, 3, 4])});
  });
  await page.goto("/download");
  await expect(page.getByRole("alert")).toContainText("package is missing");
  await expect(page.getByRole("link", {name:"Download Android app"})).toHaveCount(0);
  fallback = false;
  await page.getByRole("button", {name:"Try again"}).click();
  await expect(page.getByRole("link", {name:"Download Android app"})).toBeVisible();
});

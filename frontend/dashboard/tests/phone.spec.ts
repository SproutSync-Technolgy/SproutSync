import { expect, test, type Page } from "@playwright/test";
import { adminOrigin, host, mock } from "./fixtures/workspace";

test.use({ hasTouch: true, viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) {
    const elements = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
      .filter(node => node.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 10).map(node => [node.tagName, node.getAttribute("class"), node.getBoundingClientRect().right]));
    expect(overflow, page.url() + " " + JSON.stringify(elements)).toBeLessThanOrEqual(1);
  }
}

test("buyer and registration controls remain reachable on a small phone", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  const start = page.getByRole("button", { name: "Get started", exact: true }).first();
  await expect(start).toBeVisible();
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({width, height: 812});
    await checkWidth(page);
    for (const name of ["Sign up", "Sign in", "Open menu"]) {
      const button = page.getByRole("banner").getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    if (width === 375) await page.screenshot({ path: "../../.tools/polish-home.png" });
  }
  await page.setViewportSize({width: 375, height: 812});
  await start.tap();
  await expect(page.locator("#reg-name")).toBeVisible();
  await checkWidth(page);
  await page.screenshot({ path: "../../.tools/polish-signup.png" });
  for (const field of ["name", "email", "password", "confirm"]) {
    const input = page.locator("#reg-" + field);
    await expect(input).toHaveCSS("font-size", "16px");
  }
  await page.goto("/products");
  await expect(page.getByRole("heading", {name: "Green Valley"})).toBeVisible();
  await checkWidth(page);
  await page.screenshot({ path: "../../.tools/polish-directory.png" });
});

test("admin sign-in does not fetch operational pages before authentication", async ({ page }) => {
  await mock(page);
  const requests: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/AdminWorkspace")) requests.push(request.url());
  });
  await page.goto(adminOrigin + "/admin/overview");
  await expect(page.getByText("Administrator sign-in", { exact: true })).toBeVisible();
  await checkWidth(page);
  expect(requests).toHaveLength(0);
});

test("admin login and recovery stay inside the console on phones and desktop", async ({ page }) => {
  await mock(page);
  await page.goto(adminOrigin + "/admin/overview");
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await expect(page.getByRole("heading", { name: "Administrator sign-in" })).toBeVisible();
    await expect(page.getByText(/public\.admins/)).toHaveCount(0);
    await expect(page.getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /back to home|sproutsync home/i })).toHaveCount(0);
    await checkWidth(page);
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(adminOrigin + "/forgot");
    await expect(page.getByRole("link")).toHaveCount(0);
    await checkWidth(page);
    await page.getByRole("button", { name: "Back to administrator sign in" }).click();
    await expect(page).toHaveURL(adminOrigin + "/");
  }
});

test("an account without admin access can sign out without a public site shortcut", async ({ page }) => {
  await mock(page, "admin");
  await page.route("**/api/v1/admin/me", route => route.fulfill({ status: 403, json: { detail: "Administrator access required" } }));
  await page.goto(adminOrigin + "/admin/overview");
  await expect(page.getByRole("heading", { name: "Administrator access required" })).toBeVisible();
  await expect(page.getByRole("link")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Administrator sign-in" })).toBeVisible();
  expect(new URL(page.url()).origin).toBe(adminOrigin);
});

test("a failed workspace download offers a working reload after admin verification", async ({ page }) => {
  await mock(page, "admin");
  await page.route("**/AdminWorkspace*", route => route.abort(), { times: 1 });
  await page.goto(adminOrigin + "/admin/overview");
  await expect(page.getByText("Could not load the admin workspace")).toBeVisible();
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
});

test("permission cards show every role on phones and keep desktop column headings", async ({ page }) => {
  await mock(page, "admin");
  await page.goto(adminOrigin + "/admin/roles");
  const table = page.locator(".ss-records").first();
  await expect(table).toBeVisible();
  await table.scrollIntoViewIfNeeded();
  const row = table.locator("tbody tr:not(:has([colspan]))").first();
  const headers = await table.locator("th").allTextContents();
  expect(headers.length).toBeGreaterThan(2);
  expect(await row.locator(".ss-column").allTextContents()).toEqual(headers);
  for (const width of [320, 375, 639]) {
    await page.setViewportSize({width, height:812});
    await expect(row.locator(".ss-column").first()).toBeVisible();
    await checkWidth(page);
    expect(await table.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    if (width === 375) {
      await row.evaluate(el => el.scrollIntoView({block:"center"}));
      await page.screenshot({path:"../../.tools/polish-roles.png"});
    }
  }
  await page.setViewportSize({width: 1280, height: 850});
  await expect(row.locator(".ss-column").first()).toBeHidden();
  await expect(table.getByRole("columnheader").first()).toBeVisible();
  await checkWidth(page);
});

test("grower navigation restores focus and keeps invalid store edits above Save", async ({page}) => {
  await mock(page,"operator");
  await page.goto("/workspace/listing");
  const open = page.getByRole("button", {name:"Open navigation"});
  const menu = page.locator("#workspace-menu");
  await expect(open).toBeVisible();
  await expect(menu).toBeHidden();
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", {name:"Close navigation"})).toBeFocused();
  await page.screenshot({path:"../../.tools/polish-menu.png"});
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(menu).toBeHidden();
  const name = page.locator("#ls-name");
  await name.fill("x");
  await expect(page.locator("#ls-phone")).toHaveAttribute("type","tel");
  await expect(page.locator("#ls-price")).toHaveAttribute("inputmode","decimal");
  const bar = page.locator(".ss-save-bar");
  await bar.getByRole("button",{name:"Save", exact:true}).tap();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("x");
  await expect(name).toHaveAttribute("aria-invalid","true");
  await checkWidth(page);
  await page.evaluate(() => window.scrollTo(0,document.body.scrollHeight));
  await page.screenshot({path:"../../.tools/polish-save.png"});
  const last = page.locator("main").getByText("No reports", {exact:true}).last();
  await expect(last).toBeVisible();
  expect((await last.boundingBox())!.y + (await last.boundingBox())!.height).toBeLessThan((await bar.boundingBox())!.y);
  await bar.getByRole("button", {name:"Undo"}).tap();
  await expect(name).toHaveValue("Green Valley");
  await expect(bar).toBeHidden();
});

test("evaluator can reach the request queue and close the current page menu on a phone", async ({page}) => {
  await mock(page,"evaluator");
  await page.goto("/workspace/evaluations");
  await expect(page.getByRole("button", {name:"Open navigation"})).toBeVisible();
  await checkWidth(page);
  await page.screenshot({path:"../../.tools/polish-checker.png"});
  await expect(page.getByRole("heading", {name:"No checks waiting"})).toBeVisible();
  await page.getByRole("button", {name:"Open navigation"}).tap();
  const nav = page.locator("#workspace-menu");
  await expect(nav.getByRole("button", {name:/Check requests/})).toHaveAttribute("aria-current","page");
  await nav.getByRole("button", {name:/Check requests/}).tap();
  await expect(nav).toBeHidden();
  await page.getByRole("button", {name:"View conditions"}).tap();
  await expect(page).toHaveURL(/\/workspace\/readings$/);
});

for (const role of ["operator", "evaluator"]) {
  const grower = role === "operator";
  const channel = grower ? "sms" : "email";
  test(`${role} verification handles phone autofill and rejects incomplete confirmation`, async ({page}) => {
    await mock(page);
    let attempts = 0, signIns = 0;
    await page.route("**/api/v1/auth/register", async route => {
      expect(route.request().postDataJSON()).toMatchObject({requested_role:role});
      await route.fulfill({status:201, json:{
        status:"pending_verification", verification_channel: channel, registration_token:"test-challenge",
        masked_target:grower ? "09•••4567" : "g•••@example.invalid", otp_sent:true, message:"Code sent."
      }});
    });
    await page.route(`**/api/v1/auth/verify/${channel}/confirm`, async route => {
      expect(route.request().postDataJSON()).toEqual({registration_token:"test-challenge", code:"043215"});
      attempts++;
      await route.fulfill({json:{
        status:"verified", verification_channel:channel,
        can_sign_in:true, phone_verified:grower && attempts > 1,
        email_verified:!grower && attempts > 1, message:"Pending approval."
      }});
    });
    await page.route(`https://${host}/auth/v1/token**`, async route => {
      signIns++;
      await route.fulfill({status:400, json:{error:"Sign in separately."}});
    });
    await page.goto("/register?role="+role);
    const next = page.getByRole("button", {name:"Continue",exact:true});
    await next.click();
    await expect(page.locator("#reg-name")).toBeFocused();
    for (const [id, value] of Object.entries({name:"Tester Field", email:"field@example.invalid",
        password:"ExamplePass23",confirm:"ExamplePass23"})) {
      await page.locator("#reg-"+id).fill(value);
    }
    await next.click();
    await page.locator("#reg-org").fill("Example Garden");
    await page.locator("#reg-phone").fill("09171234567");
    await page.locator("#reg-proof").fill(grower ? "ESP32-SS-2026-042" : "FAC-2026-001");
    await page.getByRole("button",{name:grower ? "Send SMS code" : "Send email code"}).click();
    const first = page.getByLabel("Digit 1", {exact:true});
    await first.fill("043215");
    await expect(page.getByLabel("Digit 6", {exact:true})).toHaveValue("5");
    const verify = page.getByRole("button",{name:"Verify and continue"});
    await verify.click();
    await expect(page.getByText(/Verification was not confirmed/)).toBeVisible();
    expect(signIns).toBe(0);
    await verify.click();
    await expect(page.getByRole("heading",{name:"Account verified"})).toBeVisible();
    await expect.poll(() => signIns).toBe(1);
    expect(attempts).toBe(2);
  });
}

import { test, expect, type Page } from "@playwright/test";
import { loadEnv } from "vite";
import { readFile } from "node:fs/promises";
const env = loadEnv("test", "../..", "VITE_");
const authHost = new URL(env.VITE_SUPABASE_URL).hostname;
const key = `sb-${authHost.split(".")[0]}-auth-token`;
const uid = "00000000-0000-4000-a000-000000000001";
const user = {
  id: uid,
  aud: "authenticated",
  role: "authenticated",
  email: "test@example.invalid",
  email_confirmed_at: "2026-10-26T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
  created_at: "2026-10-26T00:00:00Z",
};
const token = `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: uid, role: "authenticated", exp: 4102444800 })).toString("base64url")}.test`;
const session = {
  access_token: token,
  refresh_token: "test-refresh",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: 4102444800,
  user,
};
async function mock(
  page: Page,
  role = "operator",
  signedIn = true,
  googleNew = false,
) {
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 503, json: { detail: "This API integration is not part of the current browser fixture." } }));
  let profile = {
    id: 1,
    email: user.email,
    role,
    display_name: "Test Grower",
    first_name: "Test",
    last_name: "Grower",
    organization: "",
    phone: "",
    avatar_url: null,
    profile_complete: signedIn && !googleNew,
    registration_provider: googleNew ? "google" : "email",
    onboarding_email_verified_at: googleNew ? null : "2026-10-26T00:00:00Z",
  };
  const batches: Record<string, unknown>[] = [
    {
      id: 1,
      owner_id: 1,
      code: "MB-001",
      seed_type: "Mung beans",
      stage: "growing",
      status: "active",
      started_at: "2026-10-26T00:00:00Z",
      target_harvest_at: null,
      notes: "Verified record",
    },
  ];
  if (signedIn)
    await page.addInitScript(
      ({ key, session }) => localStorage.setItem(key, JSON.stringify(session)),
      { key, session },
    );
  await page.route(`https://${authHost}/**`, async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const path = url.pathname;
    let body: unknown = [];
    if (path.endsWith("/signup"))
      body = { user: { ...user, identities: [{ id: uid }] }, session: null };
    else if (path.endsWith("/verify") || path.endsWith("/token")) {
      if (googleNew && request.postDataJSON()?.type === "email")
        profile.onboarding_email_verified_at = "2026-10-26T00:00:00Z";
      body = session;
    } else if (path.endsWith("/user")) body = user;
    else if (path.endsWith("/ensure_profile")) body = profile;
    else if (path.endsWith("/save_profile")) {
      const v = request.postDataJSON();
      profile = {
        ...profile,
        first_name: v.given_name,
        last_name: v.family_name,
        display_name: `${v.given_name} ${v.family_name}`,
        profile_complete: true,
      };
      body = profile;
    } else if (path.endsWith("/notification_preferences")) body = null;
    else if (path.endsWith("/devices") && role === "operator") {
      // An operator needs a device grant before the operational workspace opens.
      body = [{ id: 1, owner_id: 1, name: "Test chamber", serial_number: "TEST-001", status: "offline", last_seen_at: null, created_at: "2026-10-26T00:00:00Z" }];
    } else if (path.endsWith("/batches")) {
      if (request.method() === "POST") {
        const next = {
          id: 2,
          ...request.postDataJSON(),
          stage: "soaking",
          status: "active",
        };
        batches.unshift(next);
        body = next;
      } else body = batches;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await page.route("**/api/v1/devices/discover", (route) => route.fulfill({ json: { devices: [] } }));
  await page.route("**/api/v1/operator/evaluators", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/operator/access-requests", (route) => route.fulfill({ json: [] }));
}

const nearbyIdentity = {
  protocol: "sproutsync-discovery-v1", model: "ESP32", serial_number: "ESP32-A1B2C3",
  name: "SproutSync bench ESP32", topic_prefix: "sproutsync/ESP32-A1B2C3",
};

test("evaluator grants use hosted RPCs, support multiple accounts and tolerate retries", async ({page}) => {
  await mock(page);
  const evaluators = [
    {id:20,name:"First reviewer",first_name:"First",last_name:"Reviewer",email:"first@example.invalid",is_active:true,granted_at:new Date().toISOString()},
    {id:21,name:"Second reviewer",first_name:"Second",last_name:"Reviewer",email:"second@example.invalid",is_active:true,granted_at:new Date().toISOString()},
  ];
  let grants = 0;
  const obsoleteCalls: string[] = [];
  page.on("request",request => {if (/\/api\/v1\/operator\/(evaluators|access-requests)/.test(request.url())) obsoleteCalls.push(request.url());});
  await page.route(`https://${authHost}/rest/v1/rpc/operator_list_evaluators`,route => route.fulfill({json:evaluators}));
  await page.route(`https://${authHost}/rest/v1/rpc/operator_list_access_requests`,route => route.fulfill({json:[]}));
  await page.route(`https://${authHost}/rest/v1/rpc/grant_evaluator_access`,route => {
    expect(route.request().postDataJSON()).toEqual({target_email:"first@example.invalid"});
    grants++;
    return route.fulfill({json:{access:{id:1,owner_id:1,evaluator_email:"first@example.invalid"},already_granted:true}});
  });
  await page.goto("/operator");
  await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Machine & repairs",exact:true}).click();
  await expect(page.getByText("first@example.invalid",{exact:true})).toBeVisible();
  await expect(page.getByText("second@example.invalid",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Grant by Email",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Grant evaluator access",exact:true});
  await dialog.getByLabel("Evaluator’s account email").fill("FIRST@example.invalid");
  await dialog.getByRole("button",{name:"Grant access",exact:true}).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("This evaluator already has access.",{exact:true})).toBeVisible();
  expect(grants).toBe(1);
  expect(obsoleteCalls).toEqual([]);
});

test("hosted live fallback shows six sensors and fresh faulting hardware as connected", async ({page}) => {
  await mock(page);
  await page.setViewportSize({width:390,height:844});
  const now = new Date().toISOString();
  const device={id:1,owner_id:1,name:"Nursery ESP32",serial_number:"ESP32-001",status:"fault",is_demo:false,last_seen_at:now};
  const latest={device_id:1,temperature_c:31.3,humidity_percent:63.94,water_level_percent:null,water_temperature_c:22.2,light_lux:0,wastewater_level_percent:15,sd_ok:false,voltage:5.01,sensor_status:"SD_ERROR",recorded_at:now,received_at:now};
  let polls=0;
  await page.route(`https://${authHost}/rest/v1/devices*`,route => route.fulfill({json:[device]}));
  await page.route(`https://${authHost}/rest/v1/rpc/workspace_live_snapshot`,route => {polls++; return route.fulfill({json:{devices:[device],readings:[],latest_readings:[latest],minute_previews:[],stale_seconds:30,mqtt:null}});});
  await page.goto("/operator");
  const card=page.getByRole("button",{name:"View chamber Nursery ESP32",exact:true});
  await expect(page.getByText("1 connected",{exact:true})).toBeVisible();
  await expect(card.locator(".chamber-metric")).toHaveCount(6);
  await expect(card).toContainText("Connected · Needs attention");
  await expect(card).toContainText("Not reported");
  await expect(card).toContainText("0 lux");
  await expect(card).toContainText("SD card: Error");
  const status=page.getByRole("button",{name:"System status: Chamber needs attention"});
  await status.click();
  await expect(page.getByRole("region",{name:"System status details"})).toContainText("Supabase · every 2 seconds");
  await expect(page.getByRole("region",{name:"System status details"})).toContainText("MQTT broker: Not checked");
  await status.press("Escape");
  await expect.poll(() => polls).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:"test-results/adaptive-chamber-mobile.png",fullPage:true});
});

test("live packets refresh without adding history and averages remain labelled", async ({page}) => {
  await mock(page);
  const now=new Date().toISOString();
  const device={id:1,owner_id:1,name:"Averaging chamber",serial_number:"ESP32-AVG",status:"online",is_demo:false,last_seen_at:now};
  const latest={device_id:1,temperature_c:27.12,humidity_percent:85,water_level_percent:70,water_temperature_c:20,light_lux:0,wastewater_level_percent:10,sensor_status:"NORMAL",recorded_at:now,received_at:now};
  const average={...latest,id:300,temperature_c:24.123456,aggregation:"five_min",sample_count:150,fault_count:0,metric_counts:{temperature_c:150},metric_stats:{temperature_c:{count:150,sum:3618.5184,min:20,max:28}},recorded_at:new Date(Date.now()-300000).toISOString()};
  const preview={...latest,temperature_c:26,aggregation:"minute",provisional:true,sample_count:12,metric_counts:{temperature_c:12}};
  let polls=0;
  await page.route(`https://${authHost}/rest/v1/devices*`,route => route.fulfill({json:[device]}));
  await page.route(`https://${authHost}/rest/v1/telemetry_readings*`,route => route.fulfill({json:[average]}));
  await page.route("**/api/v1/devices/live*",route => {polls++;return route.fulfill({json:{devices:[device],readings:[average],latest_readings:[{...latest,temperature_c:polls===1 ? 27.12 : 28.34}],minute_previews:[preview],stale_seconds:30,mqtt:{connected:false,state:"disconnected",stale_seconds:30}}});});
  await page.goto("/operator");
  await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Conditions",exact:true}).click();
  await expect(page.getByRole("button",{name:/Air Temperature: 28\.34 °C/})).toBeVisible();
  await expect(page.getByText("5-min average",{exact:true})).toBeVisible();
  await expect(page.getByText("1-min average · in progress",{exact:true})).toBeVisible();
  await expect(page.getByRole("row").filter({hasText:"5-min average"})).toContainText("150");
  await expect(page.getByRole("row").filter({hasText:"5-min average"})).toContainText("24.12 °C");
  await page.getByText("5-min average",{exact:true}).click();
  await expect(page.getByText("150 valid samples · 20 °C–28 °C",{exact:true})).toBeVisible();
  await expect(page.getByText("Showing 1-2 of 2 loaded records",{exact:true})).toBeVisible();
  expect(polls).toBeGreaterThanOrEqual(2);
});

test("a stalled backend falls back to hosted live state without losing the first refresh", async ({page}) => {
  await mock(page);
  const now=new Date().toISOString();
  const device={id:1,owner_id:1,name:"Shared collector",serial_number:"ESP32-SHARED",status:"online",is_demo:false,last_seen_at:now};
  await page.route(`https://${authHost}/rest/v1/devices*`,route => route.fulfill({json:[device]}));
  await page.route("**/api/v1/devices/live*",async route => {
    await new Promise(resolve => setTimeout(resolve,4000));
    await route.fulfill({status:504,json:{detail:"Timed out"}}).catch(() => {});
  });
  await page.route(`https://${authHost}/rest/v1/rpc/workspace_live_snapshot`,route => route.fulfill({json:{devices:[device],readings:[],latest_readings:[],minute_previews:[],stale_seconds:30,mqtt:null}}));
  await page.goto("/operator");
  await page.getByRole("button",{name:"System status: Chambers connected"}).click();
  await expect(page.getByRole("region",{name:"System status details"})).toContainText("Supabase · every 2 seconds");
});

async function mockFirstDevice(page: Page) {
  await mock(page);
  const devices: Record<string, unknown>[] = [];
  await page.route(`https://${authHost}/rest/v1/devices*`, (route) => route.fulfill({ json: devices }));
  await page.route("**/api/v1/devices/live*", (route) => route.fulfill({ json: {
    devices, readings: [], mqtt: { state: "connected", connected: true, broker_url: "wss://broker.hivemq.com:8884/mqtt", stale_seconds: 30 },
  } }));
  return devices;
}

test("header search navigates pages by keyboard and finds an older permitted batch", async ({page}) => {
  await mock(page);
  await page.route(`https://${authHost}/rest/v1/rpc/search_workspace`, (route) => route.fulfill({json: route.request().postDataJSON().query_text.includes("older") ? [{kind:"batch",record_id:90,title:"MB-OLDER-090",subtitle:"Mung beans · growing · active",destination:"production",payload:{id:90,owner_id:1,code:"MB-OLDER-090",seed_type:"Mung beans",status:"active",stage:"growing",started_at:"2026-09-01T08:00:00Z",notes:"Older permitted batch"}}] : []}));
  await page.goto("/operator");
  const search=page.getByRole("combobox",{name:"Search workspace",exact:true});
  await expect(search).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill("sensors");
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page.getByRole("heading",{level:1,name:"Conditions",exact:true})).toBeFocused();
  await search.fill("older");
  const result=page.getByRole("option").filter({hasText:"MB-OLDER-090"});
  await expect(result).toBeVisible();
  await result.click();
  await expect(page.getByRole("dialog",{name:"Inspect Batch · MB-OLDER-090",exact:true})).toBeVisible();
  await expect(page.getByText("Older permitted batch",{exact:true})).toBeVisible();
  await page.getByRole("button", {name:"Close dialog",exact:true}).click();
  await search.fill("create batch");
  await page.getByRole("option").filter({hasText:"Create batch"}).click();
  await expect(page.getByRole("dialog",{name:"Create batch",exact:true})).toBeVisible();
  await expect(page.getByLabel("Batch code")).not.toHaveValue("");
});

test("global search handles retries, literal text, empty results and mobile dismissal", async ({page}) => {
  await mock(page);
  let failing=true;
  await page.route(`https://${authHost}/rest/v1/rpc/search_workspace`, async (route) => {
    if (failing) return route.fulfill({status:503,json:{message:"Unavailable"}});
    const query=route.request().postDataJSON().query_text;
    return route.fulfill({json:query === "seal" ? [{kind:"maintenance",record_id:70,title:"Maintenance · Test chamber",subtitle:"Door seal inspected",destination:"system",payload:{id:70,device_id:1,owner_id:1,notes:"Door seal inspected",performed_at:"2026-11-11T08:00:00Z"}}] : []});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto("/operator");
  const search=page.getByRole("combobox",{name:"Search workspace",exact:true});
  await search.fill("seal");
  await expect(page.getByText("Records could not be searched. Page shortcuts still work.")).toBeVisible();
  failing=false;
  await page.locator(".workspace-search-panel").getByRole("button",{name:"Retry",exact:true}).click();
  await page.getByRole("option").filter({hasText:"Maintenance · Test chamber"}).click();
  await expect(page.getByRole("dialog")).toContainText("Door seal inspected");
  await page.getByRole("button",{name:"Close dialog",exact:true}).click();
  await search.fill("<script>window.searchInjected=true</script>");
  await expect(page.getByText("No matches. Try a batch code, chamber name, or a different word.")).toBeVisible();
  expect(await page.evaluate(() => 'searchInjected' in window)).toBe(false);
  await page.getByRole("button",{name:"Clear workspace search"}).click();
  await search.fill("chamber");
  await expect(page.getByRole("option").filter({hasText:"Machine & repairs"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:"test-results/global-search-mobile.png",fullPage:true});
  await search.press("Escape");
  await expect(page.getByRole("listbox",{name:"Workspace search results"})).toBeHidden();
});

test("evaluator search offers permitted pages and an actionable saved alert", async ({page}) => {
  await mock(page,"evaluator");
  await page.route(`https://${authHost}/rest/v1/rpc/search_workspace`, (route) => route.fulfill({json:[{kind:"alert",record_id:88,title:"Inspect shared reservoir",subtitle:"warning · open",destination:"alerts",payload:{id:88,owner_id:20,title:"Inspect shared reservoir",message:"Shared operator observation",recommended_action:"Inspect before relying on the supply",status:"open",severity:"warning",category:"device",created_at:new Date().toISOString()}}]}));
  await page.goto("/dashboard");
  const search=page.getByRole("combobox",{name:"Search workspace",exact:true});
  await search.focus();
  await expect(page.getByRole("option").filter({hasText:"Accounts"})).toHaveCount(0);
  await expect(page.getByRole("option").filter({hasText:"Machine & repairs"})).toHaveCount(0);
  await search.fill("reservoir");
  await page.getByRole("option").filter({hasText:"Inspect shared reservoir"}).click();
  const dialog=page.getByRole("dialog",{name:"Inspect shared reservoir",exact:true});
  await expect(dialog).toContainText("Shared operator observation");
  await expect(dialog.getByRole("button",{name:"Resolve",exact:true})).toHaveCount(0);
});

test("reference chamber cards open that chamber's readings without invented conditions", async ({page}) => {
  await mock(page);
  const device={id:1,owner_id:1,name:"Propagation chamber",serial_number:"ESP32-001",status:"pending",is_demo:false,last_seen_at:null};
  await page.route(`https://${authHost}/rest/v1/devices*`, (route) => route.fulfill({json:[device]}));
  await page.route("**/api/v1/devices/live*", (route) => route.fulfill({json:{devices:[device],readings:[],latest_readings:[],mqtt:{connected:true,state:"connected",stale_seconds:30}}}));
  await page.goto("/operator");
  const card=page.getByRole("button",{name:"View chamber Propagation chamber",exact:true});
  await expect(card).toContainText("Awaiting first packet");
  await expect(card).not.toContainText("0°C");
  await page.screenshot({path:"test-results/reference-chamber-overview.png",fullPage:true});
  await card.click();
  await expect(page.getByLabel("Filter readings by chamber")).toHaveValue("1");
  await expect(page.getByRole("heading",{level:1,name:"Conditions",exact:true})).toBeVisible();
});

test("first device is discovered over Wi-Fi and registered without an administrator grant", async ({ page }) => {
  const devices = await mockFirstDevice(page);
  await page.route("**/api/v1/devices/discover", (route) => route.fulfill({ json: { devices: [{
    ...nearbyIdentity, transport: "wifi", discovery_id: "local-scan-token", addresses: ["192.168.1.42"], available: true,
  }] } }));
  await page.route("**/api/v1/devices/nearby", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ transport: "wifi", discovery_id: "local-scan-token", name: "My ESP32" });
    const device = { id: 3, owner_id: 1, serial_number: nearbyIdentity.serial_number, name: "My ESP32", is_demo: false,
      mqtt_topic_prefix: nearbyIdentity.topic_prefix, connection_requested_at: new Date().toISOString(), last_seen_at: null, status: "pending" };
    devices.push(device);
    await route.fulfill({ status: 202, json: device });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/operator");
  await page.getByRole("button", { name: "Add device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add device", exact: true });
  await expect(dialog.getByText("192.168.1.42", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Use device: SproutSync bench ESP32", exact: true }).click();
  await expect(dialog.getByLabel("Device serial number")).toHaveValue(nearbyIdentity.serial_number);
  await expect(dialog.getByLabel("MQTT topic prefix")).not.toBeEditable();
  await dialog.getByLabel("Device name").fill("My ESP32");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/discovery-mobile.png", fullPage: true });
  await dialog.getByRole("button", { name: "Connect device", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("Waiting for a fresh sensor packet");
  await expect(dialog.getByRole("status")).not.toContainText("Device detected");
  await dialog.getByRole("button", { name: "Keep listening in background" }).click();
  const connectedCard = page.getByRole("button", {name:"View chamber My ESP32",exact:true});
  await expect(connectedCard).toBeVisible();
  await expect(connectedCard).toContainText("Awaiting first packet");
  await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Explore SproutSync" }).getByRole("button", { name: "Machine & repairs", exact: true })).toBeVisible();
});

test("Bluetooth reads the SproutSync identity before allowing registration", async ({ page }) => {
  await mockFirstDevice(page);
  await page.addInitScript((identity) => {
    Object.defineProperty(navigator, "bluetooth", { configurable: true, value: {
      requestDevice: async (options: { filters: { services: string[] }[] }) => {
        if (options.filters[0].services[0] !== "f7b20001-11f9-4c7c-9f23-74c367499f20") throw new Error("Wrong service filter");
        return { gatt: { disconnect() {}, connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => ({
          readValue: async () => new DataView(new TextEncoder().encode(JSON.stringify(identity)).buffer),
        }) }) }) } };
      },
    } });
  }, nearbyIdentity);
  await page.route("**/api/v1/devices/nearby", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ transport: "bluetooth", identity: nearbyIdentity });
    return route.fulfill({ status: 409, json: { detail: "This device is already registered to another workspace." } });
  });
  await page.goto("/operator");
  await page.getByRole("button", { name: "Add device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add device", exact: true });
  await dialog.getByRole("button", { name: "Search Bluetooth", exact: true }).click();
  await expect(dialog.getByLabel("Device serial number")).toHaveValue(nearbyIdentity.serial_number);
  await dialog.getByRole("button", { name: "Connect device", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("another workspace");
  await expect(dialog.getByRole("status")).toHaveCount(0);
});

test("empty Wi-Fi results, Bluetooth cancellation, and invalid identities offer recovery", async ({ page }) => {
  await mockFirstDevice(page);
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperty(navigator, "bluetooth", { configurable: true, value: {
      requestDevice: async () => {
        if (++calls === 1) throw new DOMException("Cancelled", "NotFoundError");
        return { gatt: { disconnect() {}, connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => ({
          readValue: async () => new DataView(new TextEncoder().encode('{"protocol":"unrelated"}').buffer),
        }) }) }) } };
      },
    } });
  });
  await page.goto("/operator");
  await page.getByRole("button", { name: "Add device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add device", exact: true });
  await expect(dialog.getByText("No nearby ESP32 found yet.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Search Bluetooth", exact: true }).click();
  await expect(dialog.getByText("No Bluetooth device was selected.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Search Bluetooth", exact: true }).click();
  await expect(dialog.getByText("The selected device has an invalid SproutSync identity.", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Connect device", exact: true })).toHaveCount(0);
  await page.route("**/api/v1/devices/discover", (route) => route.fulfill({ status: 503, json: { detail: "Allow local network/multicast access for the API, then search again." } }));
  await dialog.getByRole("button", { name: "Search Wi-Fi", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("multicast");
});

test("unsupported Bluetooth gives guidance while keeping Wi-Fi search available", async ({ page }) => {
  await mockFirstDevice(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "bluetooth", { configurable: true, value: undefined }));
  await page.goto("/operator");
  await page.getByRole("button", { name: "Add device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add device", exact: true });
  await expect(dialog.getByRole("button", { name: "Search Bluetooth", exact: true })).toBeDisabled();
  await expect(dialog.getByText("Bluetooth search needs a supported Chrome/Edge browser", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Search Wi-Fi", exact: true })).toBeEnabled();
});
test("signup collects profile details and opens dashboard", async ({
  page,
}) => {
  await mock(page, "evaluator", false);
  await page.goto("/register");
  const dialog = page.locator(".account-card");
  await expect(dialog.getByText("New accounts start")).toHaveCount(0);
  await dialog.getByLabel("Email address").fill(user.email);
  await dialog.getByLabel("Password", { exact: true }).fill("testing-password");
  await dialog.getByLabel("Confirm password").fill("testing-password");
  await dialog
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Let’s get to know you" }),
  ).toBeVisible();
  await page.getByLabel("First name").fill("Pat");
  await page.getByLabel("Last name").fill("Green");
  await page.getByRole("button", { name: "Open dashboard" }).click();
  await expect(page.getByText("Welcome back, Pat.")).toBeVisible();
  await expect(page).toHaveURL(/workspace\/overview/);
  await page.reload();
  await expect(page.getByText("Welcome back, Pat.")).toBeVisible();
  await page.getByRole("button", { name: "Dismiss welcome" }).click();
  await page.reload();
  await expect(page.getByText("Welcome back, Pat.")).toHaveCount(0);
});

test("operator connects a granted device, waits for telemetry, and sees saved live readings", async ({ page }) => {
  await mock(page);
  let device = {
    id: 1, owner_id: 1, name: "Test chamber", serial_number: "TEST-001", is_demo: false,
    status: "pending", last_seen_at: null as string | null,
    mqtt_topic_prefix: null as string | null, connection_requested_at: null as string | null,
  };
  let readings: Record<string, unknown>[] = [];
  let mqttConnected = true;
  let rejected = true;
  const emptyChamber = { ...device, id: 2, serial_number: "TEST-002", name: "Waiting chamber" };
  await page.route("**/api/v1/devices/live*", (route) => {
    const after = Number(new URL(route.request().url()).searchParams.get("after_id") ?? 0);
    return route.fulfill({ json: { devices: [device, emptyChamber], readings: readings.filter((r) => Number(r.id) > after), mqtt: { state: mqttConnected ? "connected" : "reconnecting", connected: mqttConnected, broker_url: "wss://broker.hivemq.com:8884/mqtt", stale_seconds: 30 } } });
  });
  await page.route("**/api/v1/devices/connect", async (route) => {
    if (rejected) return route.fulfill({ status: 409, json: { detail: "This MQTT topic prefix is already connected to another device. Use a unique prefix." } });
    const body = route.request().postDataJSON();
    device = { ...device, name: body.name, mqtt_topic_prefix: body.topic_prefix, status: "pending", connection_requested_at: new Date().toISOString() };
    return route.fulfill({ status: 202, json: device });
  });
  await page.goto("/operator");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Machine & repairs", exact: true }).click();
  await page.getByRole("button", { name: "Add device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add device", exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(dialog.getByLabel("MQTT broker")).toHaveValue("wss://broker.hivemq.com:8884/mqtt");
  await dialog.getByRole("button", { name: "Connect device", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("already connected to another device");
  rejected = false;
  await dialog.getByLabel("MQTT topic prefix").fill("sproutsync/test-001");
  await dialog.getByRole("button", { name: "Connect device", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("Waiting for a fresh sensor packet");
  await expect(dialog.getByText("Device detected", { exact: false })).toHaveCount(0);
  const now = new Date().toISOString();
  device = { ...device, status: "online", last_seen_at: now };
  readings = [{ id: 100, device_id: 1, temperature_c: 26.2, humidity_percent: 87, water_temperature_c: 20.4, light_lux: 0, water_level_percent: null, wastewater_level_percent: null, sensor_status: "NONE", voltage: 5.02, sd_ok: true, recorded_at: now, received_at: now }];
  await expect(dialog.getByRole("status")).toContainText("Device detected", { timeout: 10000 });
  await dialog.getByRole("button", { name: "View live readings" }).click();
  await expect(page.getByRole("button", { name: /Air Temperature: 26\.2 °C/ }).first()).toBeVisible();
  await expect(page.getByText("0 lux", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /no current reading\. No reading\./ })).toHaveCount(2);
  await page.screenshot({ path: "test-results/live-readings-mobile.png", fullPage: true });
  await page.getByLabel("Filter readings by chamber").selectOption("2");
  await expect(page.getByText("No sensor readings recorded for this chamber.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Air Temperature: 26\.2 °C/ })).toHaveCount(0);
  await page.getByLabel("Filter readings by chamber").selectOption("1");
  mqttConnected = false;
  device = { ...device, status: "offline" };
  await expect(page.getByText("Last known reading. The chamber has not supplied fresh data. Check its power and connection.")).toBeVisible({ timeout: 10000 });
  // Saved readings remain visible after the operator reloads.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Conditions", exact: true }).click();
  await expect(page.getByRole("button", { name: /Air Temperature: 26\.2 °C/ }).first()).toBeVisible();
});
test("evaluator cannot enter operator route or see operational controls", async ({
  page,
}) => {
  await mock(page, "evaluator");
  await page.goto("/operator");
  await expect(
    page.getByRole("heading", { name: "Operator access required" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open my dashboard" }).click();
  await page.locator("summary").filter({hasText: "How this workspace works"}).click();
  await expect(
    page.getByText("Review evidence independently; never rewrite machine data"),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }).locator(".workspace-nav-label"),
  ).toHaveText(["Home", "Batch evaluations", "Conditions", "Test checklist", "Reports"]);
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Machine & repairs", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Batch evaluations", exact: true })
    .click();
  await expect(page.getByText("MB-001", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New batch", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "View MB-001 stage: growing" })
    .click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Inspect Batch · MB-001", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Test checklist", exact: true })
    .click();
  await page.getByText("Rating guide", { exact: true }).click();
  await expect(page.getByText("Use the standard five-point rubric for every batch"))
    .toBeVisible();
  await page.getByRole("button", { name: "Evaluate a batch" }).click();
  await expect(page.getByRole("radio")).toHaveCount(5);
  await page.getByRole("radio", { name: "4" }).check();
  await expect(page.getByRole("radio", { name: "4" })).toBeChecked();
});
test("operator real batch form and minimal signout", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/operator");
  await expect(page).toHaveURL(/operator/);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "My trays", exact: true })
    .click();
  await page.getByRole("button", { name: "New batch", exact: true }).click();
  await page.getByLabel("Batch code").fill("MB-002");
  await page.getByRole("dialog").getByLabel("Start date", { exact: true }).fill("2026-10-26T10:00");
  await page.getByRole("button", { name: "Create batch", exact: true }).click();
  await expect(page.getByText("MB-002", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New batch", exact: true }).click();
  await page.getByLabel("Batch code").fill("mb-002");
  await page.getByRole("dialog").getByLabel("Start date", { exact: true }).fill("2026-10-26T11:00");
  await page.getByRole("button", { name: "Create batch", exact: true }).click();
  await expect(
    page.getByText(
      "That batch code already exists. Use a unique code before saving.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Alerts", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Report current situation" })
    .click();
  const incidentDialog = page.getByRole("dialog", {
    name: "Report current situation",
  });
  await expect(
    incidentDialog.getByRole("textbox", { name: "What is happening?" }),
  ).toBeEditable();
  await expect(
    incidentDialog.getByRole("button", { name: "Save issue" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Sign out", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Are you sure you want to sign out?" }),
  ).toBeVisible();
  await expect(dialog.getByText("You will return")).toHaveCount(0);
  await dialog.getByRole("button", { name: "No", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Machine & repairs", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Sensors & chamber equipment" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Register equipment" }))
    .toHaveCount(0);
  await page.screenshot({
    path: "test-results/operator-desktop.png",
    fullPage: true,
  });
});

test("task forms supply defaults, explain errors and preserve input on retry", async ({ page }) => {
  await mock(page);
  await page.goto("/operator");
  const nav = page.getByRole("navigation", {name: "Main navigation"});
  await nav.getByRole("button", {name: "My trays", exact: true}).click();
  await page.getByRole("button", {name: "New batch", exact: true}).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Batch code")).toHaveValue("MB-002");
  await expect(dialog.getByLabel("Batch code")).toBeFocused();
  await expect(dialog.getByLabel("Start date", {exact: true})).not.toHaveValue("");
  await dialog.getByLabel("Batch code").fill("  ");
  await dialog.getByRole("button", {name: "Create batch", exact: true}).click();
  await expect(dialog.getByRole("alert")).toBeFocused();
  await dialog.getByRole("link", {name: "Enter batch code."}).click();
  await expect(dialog.getByLabel("Batch code")).toBeFocused();
  await dialog.getByLabel("Batch code").fill("MB-002");
  await dialog.getByLabel("Start date", {exact: true}).fill("2026-11-11T10:00");
  await dialog.getByLabel("Target harvest").fill("2026-11-10T10:00");
  await dialog.getByRole("button", {name: "Create batch", exact: true}).click();
  await expect(dialog.getByRole("alert")).toContainText("Choose a harvest date after the batch starts.");
  await expect(dialog.getByLabel("Batch code")).toHaveValue("MB-002");
  await dialog.getByRole("button", {name: "Cancel", exact: true}).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", {name: "New batch", exact: true})).toBeFocused();
  await nav.getByRole("button", {name: "Watering", exact: true}).click();
  await page.getByRole("button", {name: "Add schedule", exact: true}).click();
  await expect(dialog.getByLabel("Chamber", {exact: true})).toHaveValue("1");
  await expect(dialog.getByText("Save a plan for the operator. This does not send a pump command.")).toBeVisible();
  await dialog.getByLabel("Duration (seconds)").fill("0");
  await dialog.getByRole("button", {name: "Save irrigation plan"}).click();
  await expect(dialog.getByLabel("Duration (seconds)")).toHaveAttribute("aria-invalid", "true");
  await page.setViewportSize({width: 390, height: 844});
  await page.screenshot({path: "test-results/field-form-mobile.png", fullPage: true});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("header status works by keyboard and touch, and off measurements are unavailable", async ({ page }) => {
  await mock(page);
  const now = new Date().toISOString();
  const devices = [{id: 1, owner_id: 1, name: "Growing chamber", serial_number: "ESP32-001", is_demo: false, status: "fault", last_seen_at: now}];
  const reading = {device_id: 1, temperature_c: 0, humidity_percent: 0, water_temperature_c: 0, light_lux: 0, water_level_percent: null, wastewater_level_percent: null, sensor_status: "SYSTEM OFF", recorded_at: now, received_at: now};
  await page.route(`https://${authHost}/rest/v1/devices*`, (route) => route.fulfill({json: devices}));
  await page.route("**/api/v1/devices/live*", (route) => route.fulfill({json: {devices, readings: [], latest_readings: [reading], mqtt: {state: "connected", connected: true, stale_seconds: 30, history_sample_seconds: 60}}}));
  await page.goto("/operator");
  const status = page.getByRole("button", {name: "System status: Chamber needs attention"});
  await status.focus();
  const details = page.getByRole("region", {name: "System status details"});
  await expect(details.getByText("Connected · Controller off", {exact: true})).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(details.getByRole("button", {name: "Check connection"})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(status).toBeFocused();
  await status.click();
  await expect(details).toBeVisible();
  await page.setViewportSize({width: 390, height: 844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path: "test-results/chamber-status-mobile.png", fullPage: true});
  await page.getByRole("heading", {level: 1}).click();
  await expect(page.locator(".chamber-card-conditions")).not.toContainText("0°C");
  await expect(page.getByText("Controller off. Measurements are unavailable until the chamber resumes reporting.")).toBeVisible();
  await expect(page.getByText(/recovery checks run/)).toHaveCount(0);
});

test("history pagination stays compact with thousands of readings", async ({ page }) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await mock(page);
  const readings = Array.from({length: 2000}, (_, index) => ({id: index + 1, device_id: 1, temperature_c: 25, humidity_percent: 85, water_temperature_c: null, light_lux: 0, water_level_percent: null, wastewater_level_percent: null, aggregation: "raw", recorded_at: new Date(Date.now() - index * 60000).toISOString()}));
  await page.route(`https://${authHost}/rest/v1/telemetry_readings*`, (route) => route.fulfill({json: readings}));
  await page.goto("/operator");
  await page.getByRole("navigation", {name: "Main navigation"}).getByRole("button", {name: "Conditions", exact: true}).click();
  const pages = page.getByRole("navigation", {name: "Table pages"}).first();
  await expect(pages.getByRole("button")).toHaveCount(6);
  await expect(pages).toContainText("Page 1 of 200");
  await pages.getByRole("button", {name: "Next", exact: true}).click();
  await expect(pages).toContainText("Page 2 of 200");
  await expect(page.getByText("Showing 11-20 of 2000 loaded records")).toBeVisible();
});

test("issue reports retry with the same identifier and notifications keep a saved read state", async ({ page }) => {
  await mock(page);
  let saved: Record<string, unknown> | null = null;
  let requestId: string | undefined;
  let seenAt: string | null = null;
  let attempts = 0;
  await page.route(`https://${authHost}/rest/v1/alerts*`, (route) => route.fulfill({json: saved ? [saved] : []}));
  await page.route(`https://${authHost}/rest/v1/notification_preferences*`, async (route) => {
    if (route.request().method() === "POST") seenAt = route.request().postDataJSON().last_alert_seen_at;
    await route.fulfill({json: {alerts_enabled: true, harvest_enabled: true, last_alert_seen_at: seenAt}});
  });
  await page.route("**/api/v1/devices/1/issues", async (route) => {
    const body = route.request().postDataJSON();
    if (!requestId) requestId = body.request_id;
    expect(body.request_id).toBe(requestId);
    if (++attempts === 1) return route.fulfill({status: 503, json: {detail: "Could not save. Try again."}});
    saved = {id: 75, owner_id: 1, device_id: 1, title: "Inspection needed: Door seal", message: body.situation, recommended_action: body.safe_action, severity: "warning", status: "open", category: "device", created_at: new Date().toISOString()};
    return route.fulfill({status: 201, json: saved});
  });
  await page.goto("/operator");
  await page.getByRole("navigation", {name: "Main navigation"}).getByRole("button", {name: "Alerts", exact: true}).click();
  await page.getByRole("button", {name: "Report current situation"}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What is happening?").fill("Water is leaking near the door.");
  await dialog.getByLabel("Affected part or location").fill("Door seal");
  await dialog.getByLabel("Type of issue").selectOption("equipment");
  await dialog.getByLabel("Action already taken").fill("Notified the operator.");
  await dialog.getByRole("button", {name: "Save issue", exact: true}).click();
  await expect(dialog.getByRole("alert")).toContainText("Could not save. Try again.");
  await expect(dialog.getByLabel("What is happening?")).toHaveValue("Water is leaking near the door.");
  await dialog.getByRole("button", {name: "Save issue", exact: true}).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", {name: "Notifications, 1 unread alerts"}).click();
  await dialog.getByRole("button", {name: "Mark all as read"}).click();
  await expect(page.getByRole("button", {name: "Notifications, 0 unread alerts"})).toBeVisible();
  expect(seenAt).toBeTruthy();
  await expect(dialog.getByText("Reading a notification does not resolve the issue.", {exact: false})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", {name: "Notifications, 0 unread alerts"})).toBeVisible();
});
test("mobile bottom navigation and records fit 390px without overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page, "evaluator");
  await page.goto("/mobile");
  const mobile = page.getByRole("navigation", { name: "Mobile navigation" });
  await mobile.getByRole("button", { name: "Batch evaluations", exact: true }).click();
  await expect(page.getByText("MB-001", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await mobile.getByRole("button", { name: "More", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Profile & settings")).toHaveCount(0);
  await expect(dialog.getByText("Sign out", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.screenshot({
    path: "test-results/mobile-batches.png",
    fullPage: true,
  });
});

test("new Google account reviews prefilled details and can correct them", async ({
  page,
}) => {
  await mock(page, "evaluator", true, true);
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Is this information correct?" }),
  ).toBeVisible();
  await expect(page.getByText("Grower", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit information" }).click();
  await page.getByLabel("First name").fill("Pat");
  await page.getByRole("button", { name: "Confirm & continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Your account is ready" }),
  ).toBeVisible();
  await expect(page.getByText("Welcome back, Pat.")).toBeVisible();
});
test("avatar menu keeps one profile and settings destination", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/operator");
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByText("Profile & settings"),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await menu
    .getByRole("menuitem", { name: "Profile & settings", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Personal details", exact: true }),
  ).toBeVisible();
  const personalDetails = page.locator("section").filter({
    has: page.getByRole("heading", {
      name: "Personal details",
      exact: true,
    }),
  });
  await expect(personalDetails.getByLabel("First name")).toHaveCount(0);
  await expect(personalDetails.getByLabel("Last name")).toHaveCount(0);
  await expect(
    personalDetails.getByText("Test Grower", { exact: true }),
  ).toBeVisible();
  await expect(
    personalDetails.getByText("test@example.invalid", { exact: true }),
  ).toBeVisible();
  await expect(
    personalDetails.getByRole("button", { name: "Change email" }),
  ).toBeDisabled();
  await expect(
    personalDetails.getByText(
      "Changing your email requires verification. This option is unavailable until email verification is added.",
    ),
  ).toBeVisible();
  await expect(
    personalDetails.getByLabel("Organization (optional)"),
  ).toBeEditable();
  await page.getByRole("button", { name: "Request support" }).click();
  const supportDialog = page.getByRole("dialog");
  await expect(
    supportDialog.getByRole("heading", { name: "Request support" }),
  ).toBeVisible();
  await expect(
    supportDialog.getByRole("button", { name: "Send support request" }),
  ).toBeDisabled();
});
test("landing download opens an APK download instead of the mobile simulator", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page, "evaluator", false);
  await page.route("**/downloads/mobile-release.json", (r) =>
    r.fulfill({
      json: {
        available: true,
        version: "0.1.0",
        url: "/downloads/sproutsync-preview.apk",
        size_bytes: 1024,
        sha256: "abc",
        channel: "Development preview",
      },
    }),
  );
  await page.route("**/downloads/sproutsync-preview.apk", (route) =>
    route.fulfill({
      contentType: "application/vnd.android.package-archive",
      body: Buffer.from("APK test fixture"),
    }),
  );
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByText("System ready", { exact: true })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Get the mobile app", exact: true })
    .first()
    .click();
  expect((await download).suggestedFilename()).toBe("sproutsync-preview.apk");
  await expect(page).toHaveURL(/download/);
  await expect(
    page.getByRole("link", { name: "Download Android APK", exact: true }),
  ).toHaveAttribute("href", "/downloads/sproutsync-preview.apk");
});

test("Amaro telemetry exports respect Josh's chamber filter and preserve zero readings", async ({ page }) => {
  await mock(page);
  const now = new Date().toISOString();
  const name = '=1+2, 🌱 <script>window.reportInjected=true</script>';
  const devices = [
    { id: 1, owner_id: 1, name, serial_number: "TEST-001", status: "online", is_demo: false, last_seen_at: now },
    { id: 2, owner_id: 1, name: "Other chamber", serial_number: "TEST-002", status: "online", is_demo: false, last_seen_at: now },
    { id: 3, owner_id: 1, name: "Empty chamber", serial_number: "TEST-003", status: "pending", is_demo: false, last_seen_at: null },
  ];
  const readings = [1, 2].map((device_id) => ({
    id: device_id, device_id, temperature_c: device_id === 1 ? 26.2 : 29,
    humidity_percent: 87, water_temperature_c: null, light_lux: 0,
    water_level_percent: null, wastewater_level_percent: null,
    sensor_status: "NONE", recorded_at: now, received_at: now,
  }));
  await page.route(`https://${authHost}/rest/v1/devices*`, (route) => route.fulfill({ json: devices }));
  await page.route(`https://${authHost}/rest/v1/telemetry_readings*`, (route) => route.fulfill({ json: readings }));
  await page.route("**/api/v1/devices/live*", (route) => route.fulfill({ json: {
    devices, readings, mqtt: { state: "connected", connected: true, stale_seconds: 30 },
  } }));
  await page.context().addInitScript(() => { window.print = () => {}; });
  await page.goto("/operator");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Conditions", exact: true }).click();
  await page.getByLabel("Filter readings by chamber").selectOption("1");
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV", exact: true }).click();
  const download = await downloadReady;
  expect(download.suggestedFilename()).toBe("sproutsync-sensor-readings.csv");
  const bytes = await readFile((await download.path())!);
  expect(bytes.subarray(0, 3).toString("hex")).toBe("efbbbf");
  const csv = bytes.toString("utf8");
  expect(csv).toContain("Air Temperature (°C)");
  expect(csv).toContain(`"'${name}"`);
  expect(csv).toContain('"26.2","87","","","0"');
  expect(csv).not.toContain("Other chamber");
  const reportReady = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Branded report", exact: true }).click();
  const report = await reportReady;
  await expect(report.getByRole("heading", { name: "Historical Sensor Telemetry", exact: true })).toBeVisible();
  await expect(report.getByRole("row")).toHaveCount(2);
  await expect(report.getByRole("cell", { name, exact: true })).toBeVisible();
  await expect(report.getByRole("cell", { name: "0", exact: true })).toBeVisible();
  await expect(report.locator("script")).toHaveCount(0);
  expect(await report.evaluate(() => "reportInjected" in window)).toBe(false);
  await report.close();
  await page.getByLabel("Filter readings by chamber").selectOption("3");
  await expect(page.getByRole("button", { name: "Download CSV", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Branded report", exact: true })).toBeDisabled();
  await expect(page.getByText("No sensor readings recorded for this chamber.")).toBeVisible();
});

test("telemetry history pagination stays compact, readable, and usable on mobile", async ({ page }) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await mock(page);
  const now = Date.now();
  const device = { id: 1, owner_id: 1, name: "Test chamber", serial_number: "TEST-001", status: "online", is_demo: false, last_seen_at: new Date(now).toISOString() };
  const readings = Array.from({ length: 180 }, (_, index) => {
    const recordedAt = new Date(now - index * 300_000).toISOString();
    return {
      id: 180 - index, device_id: 1, temperature_c: 20 + index / 10,
      humidity_percent: 55, water_temperature_c: null, light_lux: 12.5,
      water_level_percent: null, wastewater_level_percent: null,
      sensor_status: "NONE", aggregation: "five_minute", sample_count: 150,
      recorded_at: recordedAt, received_at: recordedAt,
    };
  });
  await page.route(`https://${authHost}/rest/v1/devices*`, (route) => route.fulfill({ json: [device] }));
  await page.route(`https://${authHost}/rest/v1/telemetry_readings*`, (route) => route.fulfill({ json: readings }));
  await page.route("**/api/v1/devices/live*", (route) => route.fulfill({ json: {
    devices: [device], readings: readings.slice(0, 1),
    mqtt: { state: "connected", connected: true, stale_seconds: 30 },
  } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/operator");
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Conditions", exact: true }).click();

  const pagination = page.getByRole("navigation", { name: "Table pages" });
  await expect(page.getByText("Showing 1-10 of 180 loaded records", { exact: true })).toBeVisible();
  await expect(pagination.getByRole("button")).toHaveCount(6);
  await expect(pagination.getByText("…")).toHaveCount(1);
  await pagination.getByRole("button", { name: "Go to page 18" }).click();
  await pagination.getByRole("button", { name: "Go to page 16" }).click();
  await pagination.getByRole("button", { name: "Go to page 15" }).click();
  await expect(page.getByText("Showing 141-150 of 180 loaded records", { exact: true })).toBeVisible();
  await expect(pagination.getByRole("button")).toHaveCount(7);
  await expect(pagination.getByRole("button",{name:"Go to page 15"})).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("row").filter({hasText:"5-min average"})).toHaveCount(10);

  const table = page.locator(".record-table-wrap").last();
  const tableBox = await table.boundingBox();
  const paginationBox = await page.locator(".table-pagination").boundingBox();
  expect(paginationBox!.y).toBeGreaterThanOrEqual(tableBox!.y + tableBox!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Amaro notification details and Help FAQ work on a narrow screen", async ({ page }) => {
  await mock(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(`https://${authHost}/rest/v1/alerts*`, (route) => route.fulfill({ json: [{
    id: 1, severity: "critical", title: "Check the water tank", message: "Operator noted a blocked outlet.",
    acknowledged_at: null, resolved_at: null, created_at: new Date().toISOString(),
  }] }));
  await page.goto("/operator");
  await page.getByRole("button", { name: "Notifications, 1 unread alerts", exact: true }).click();
  const notifications = page.getByRole("dialog");
  await expect(notifications.getByText("Operator noted a blocked outlet.")).toBeVisible();
  await expect(notifications.getByText("Critical", { exact: true })).toBeVisible();
  await notifications.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Help & FAQ", exact: true }).click();
  const help = page.getByRole("dialog");
  await expect(help.getByRole("heading", { name: "Grow with confidence.", exact: true })).toBeVisible();
  await expect(help.locator(".help-area-card")).toHaveCount(5);
  await help.locator("summary").filter({ hasText: "Where do chamber readings come from?" }).click();
  await expect(help.getByText("Readings are shown when a connected chamber reports them.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/amaro-help-mobile.png", fullPage: true });
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
});

test("Amaro account and audit layouts keep search, event order, and mobile reflow", async ({ page }) => {
  await mock(page, "superadmin");
  await page.route("**/api/v1/superadmin/accounts", (route) => route.fulfill({ json: [
    { id: 1, display_name: "Test Admin", first_name: "Test", last_name: "Admin", email: "admin@example.invalid", role: "superadmin", is_active: true, granted_serial_count: 0, evaluator_grant_count: 0 },
    { id: 2, display_name: "Test Operator", first_name: "Test", last_name: "Operator", email: "operator@example.invalid", role: "operator", is_active: true, granted_serial_count: 0, evaluator_grant_count: 0 },
  ] }));
  await page.route(`https://${authHost}/rest/v1/activity_logs*`, (route) => route.fulfill({ json: [
    { id: 2, action: "register_nearby_device", resource: "devices:ESP32-1:wifi", created_at: "2026-10-29T02:00:00Z" },
    { id: 1, action: "update_account", resource: "users:5", created_at: "2026-10-28T02:00:00Z" },
  ] }));
  await page.goto("/superadmin");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "Accounts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Accounts Directory & Governance", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/amaro-accounts-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const accountRow = page.locator(".accounts-directory-table tbody tr").first();
  const accountCard = await accountRow.boundingBox();
  const accountCell = await accountRow.getByRole("cell").first().boundingBox();
  expect(accountCell!.width / accountCard!.width).toBeGreaterThan(0.8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/amaro-accounts-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await nav.getByRole("button", { name: "Audit Log", exact: true }).click();
  await expect(page.getByText("2 events recorded", { exact: true })).toBeVisible();
  await expect(page.getByRole("row").nth(1)).toContainText("devices:ESP32-1:wifi");
  const search = page.getByRole("searchbox", { name: "Search audit events", exact: true });
  await search.fill("esp32-1");
  await expect(page.getByRole("searchbox")).toHaveAccessibleName("Search audit events");
  await expect(page.getByText("1 event found", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "users:5", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear audit search", exact: true }).click();
  await expect(page.getByText("2 events recorded", { exact: true })).toBeVisible();
  await search.fill("unknown");
  await expect(page.getByText("No audit events match your search. Try another action, target, or date.")).toBeVisible();
  await search.fill("");
  await page.setViewportSize({ width: 390, height: 844 });
  const auditRow = page.locator(".audit-log tbody tr").first();
  const auditCard = await auditRow.boundingBox();
  const auditCell = await auditRow.getByRole("cell").first().boundingBox();
  expect(auditCell!.width / auditCard!.width).toBeGreaterThan(0.8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/amaro-audit-mobile.png", fullPage: true });
});

test("IoT fault status and aggregated history stay distinct from live sensor values", async ({ page }) => {
  await mock(page);
  const now = new Date().toISOString();
  const device = { id: 1, owner_id: 1, name: "Live ESP32", serial_number: "ESP32-SPROUT-01", status: "fault", is_demo: false, mqtt_topic_prefix: "sproutsync", last_seen_at: now };
  const raw = { id: 10, device_id: 1, temperature_c: 26.2, humidity_percent: 87, water_temperature_c: null, light_lux: 0,
    water_level_percent: null, wastewater_level_percent: null, sensor_status: "SENSOR_FAULT",
    aggregation: "raw", sample_count: 1, fault_count: 1, recorded_at: now, received_at: now };
  const average = { ...raw, id: 11, temperature_c: 99, aggregation: "hourly", sample_count: 60,
    recorded_at: new Date(Date.now() + 1000).toISOString() };
  await page.route(`https://${authHost}/rest/v1/devices*`, (route) => route.fulfill({ json: [device] }));
  await page.route(`https://${authHost}/rest/v1/telemetry_readings*`, (route) => route.fulfill({ json: [average, raw] }));
  await page.route("**/api/v1/devices/live*", (route) => route.fulfill({ json: {
    devices: [device], readings: [raw], mqtt: { state: "connected", connected: true, stale_seconds: 30 },
  } }));
  await page.goto("/operator");
  await expect(page.getByText("1 linked device · 1 reporting a sensor fault", { exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Conditions", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Hourly average" })).toContainText("60");
  const temperature = page.getByRole("button", { name: /^Air Temperature:/ });
  await expect(temperature.locator(".telemetry-reading-value").filter({hasText: "26.2"})).toBeVisible();
  await expect(temperature.getByText("99 °C", { exact: true })).toHaveCount(0);
  await expect(page.getByText("The chamber reports SENSOR_FAULT. Unavailable measurements appear as a dash.")).toBeVisible();
  await page.screenshot({ path: "test-results/iot-archive-live-history.png", fullPage: true });
});

test("reference sidebar supports keyboard sections and keeps shortcut navigation visible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await mock(page);
  await page.goto("/operator");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const production = nav.getByRole("button", { name: "Growing", exact: true });
  await expect(production).toHaveAttribute("aria-expanded", "true");
  await production.click();
  await expect(nav.getByRole("button", { name: "My trays", exact: true })).toBeHidden();
  await production.press("Enter");
  await nav.getByRole("button", { name: "My trays", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "My trays" })).toBeFocused();
  await expect(nav.getByRole("button", { name: "My trays", exact: true })).toHaveAttribute("aria-current", "page");
  await production.click();
  await expect(nav.getByLabel("Contains current page")).toBeVisible();
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await page.locator("summary").filter({hasText: "How this workspace works"}).click();
  await page.getByRole("button", { name: /^Step 1: Batch / }).click();
  await expect(production).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("MB-001", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Conditions", exact: true }).click();
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeFocused();
  await page.screenshot({ path: "test-results/reference-sidebar-desktop.png", fullPage: true });
});

test("reference navigation exposes every page on mobile and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await page.goto("/operator");
  await page.getByRole("button", { name: "Open navigation", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Explore SproutSync" });
  const nav = dialog.getByRole("navigation", { name: "All workspace pages" });
  await expect(nav.getByRole("button", { name: "Home", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/reference-sidebar-mobile.png", fullPage: true });
  await nav.getByRole("button", { name: "Conditions", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Conditions" })).toBeFocused();
  await expect(page.locator(".workspace-page")).toHaveCSS("opacity", "1");
  await expect(page.locator(".workspace-page")).toHaveCSS("filter", "blur(0px)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const more = page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "More", exact: true });
  await more.click();
  await expect(nav.getByRole("button", { name: "Machine & repairs", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();
});

test("clicking a batch star opens a preselected rating and saves comments only on submit", async ({ page }) => {
  await mock(page, "evaluator");
  const evaluations: Record<string, unknown>[] = [];
  await page.route(`https://${authHost}/rest/v1/evaluations*`, async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ batch_id: 1, evaluator_id: 1, rating: 4, comments: "Fresh, even sprouts with no visible discoloration." });
      expect(body).not.toHaveProperty("owner_id");
      const saved = { ...body, id: 25, created_at: new Date().toISOString() };
      evaluations.push(saved);
      await route.fulfill({ status: 201, json: saved });
    } else await route.fulfill({ json: evaluations });
  });
  await page.goto("/dashboard");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Batch evaluations", exact: true }).click();
  await page.getByRole("button", { name: "Rate MB-001 4 out of 5", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: "4", exact: true })).toBeChecked();
  await expect(dialog.getByRole("combobox", { name: "Batch", exact: true })).toHaveValue("1");
  expect(evaluations).toHaveLength(0);
  await dialog.getByLabel("Observations or disagreement with machine data").fill("Fresh, even sprouts with no visible discoloration.");
  await page.screenshot({ path: "test-results/rating-comments-form.png", fullPage: true });
  await dialog.getByRole("button", { name: "Save assessment", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(evaluations).toHaveLength(1);
});

test("welcome handles missing first names and is dismissed only by the user", async ({ page }) => {
  await mock(page);
  await page.route(`https://${authHost}/rest/v1/rpc/ensure_profile`, (route) => route.fulfill({ json: {
    id: 1, email: user.email, role: "operator", first_name: "", last_name: "", display_name: "JABONETE, CHRISTIAN JOSH", profile_complete: true,
  } }));
  await page.goto("/operator");
  const welcome = page.getByRole("heading", { name: "Welcome back, Christian Josh.", exact: true });
  await expect(welcome).toBeVisible();
  await page.reload();
  await expect(welcome).toBeVisible();
  await page.getByRole("button", { name: "Dismiss welcome" }).click();
  await page.reload();
  await expect(welcome).toHaveCount(0);
});

test("superadmin grant action persists and closes while failed account edits stay visible", async ({ page }) => {
  await mock(page, "superadmin");
  const accounts = [
    { id: 1, role: "superadmin", display_name: "Test Admin", first_name: "Test", last_name: "Admin", email: "admin@example.invalid", is_active: true, granted_serial_count: 0, evaluator_grant_count: 0 },
    { id: 2, role: "operator", display_name: "Test Operator", first_name: "Test", last_name: "Operator", email: "operator@example.invalid", is_active: true, granted_serial_count: 0, evaluator_grant_count: 0, organization: "", phone: "" },
  ];
  await page.route("**/api/v1/superadmin/accounts", (route) => route.fulfill({ json: accounts }));
  await page.route("**/api/v1/superadmin/accounts/2", (route) => route.fulfill({ status: 403, json: { detail: "Account update denied by server." } }));
  let grants = 0;
  await page.route("**/api/v1/superadmin/device-grants", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ operator_id: 2, serial_number: "SS-TEST-02", name: "Test chamber" });
    grants++;
    await route.fulfill({ status: 201, json: { id: 10, owner_id: 2, serial_number: "SS-TEST-02" } });
  });
  await page.goto("/superadmin");
  await expect(page.getByRole("heading", { name: "Needs attention", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/superadmin-overview-polish.png", fullPage: true });
  await page.getByRole("button", { name: "Grant serial ID", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Assign to Operator").selectOption("2");
  await dialog.getByLabel("Printed Hardware Serial Number").fill("SS-TEST-02");
  await dialog.getByLabel("Chamber Name / Equipment Label").fill("Test chamber");
  await dialog.getByRole("button", { name: "Grant Serial ID", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(grants).toBe(1);
  await page.getByRole("button", { name: "Manage accounts", exact: true }).click();
  await page.getByRole("row").filter({ hasText: "operator@example.invalid" }).getByRole("button", { name: "Edit Account", exact: true }).click();
  await dialog.getByLabel("First Name", { exact: true }).fill("Changed");
  await dialog.getByRole("button", { name: "Update Account", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Account update denied by server.");
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.getByRole("row").filter({ hasText: "operator@example.invalid" })).toContainText("Test Operator");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Home", exact: true }).click();
  const toast = page.locator(".app-toast");
  if (await toast.isVisible()) {
    const bounds = await toast.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/superadmin-overview-mobile.png", fullPage: true });
});

test("empty or unavailable account APIs never fabricate accounts or successful changes", async ({ page }) => {
  await mock(page, "superadmin");
  let unavailable = true;
  await page.route("**/api/v1/superadmin/accounts", (route) => route.fulfill(unavailable
    ? { status: 503, json: { detail: "Accounts are temporarily unavailable." } }
    : { json: [] }));
  await page.goto("/superadmin");
  await expect(page.getByRole("alert")).toContainText("Accounts are temporarily unavailable.");
  await expect(page.getByRole("button", { name: /Registered accounts/ })).toContainText("Unavailable");
  await page.getByRole("button", { name: "Manage accounts", exact: true }).click();
  unavailable = false;
  await page.locator(".accounts-directory-table").getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.locator(".accounts-directory-table").getByRole("row")).toHaveCount(0);
  await expect(page.getByText("No accounts match the current search query or filter.")).toBeVisible();
});

test("grower store saves explicit public contacts and preserves inputs after failure", async ({ page }) => {
  await mock(page);
  let saved: Record<string, unknown> | null = null;
  let fail = true;
  await page.route(`https://${authHost}/rest/v1/rpc/own_store_listing`, (route) => route.fulfill({ json: null }));
  await page.route(`https://${authHost}/rest/v1/rpc/save_store_listing`, (route) => {
    saved = route.request().postDataJSON().listing;
    return route.fulfill(fail ? { status: 503, json: { message: "Unavailable" } } : { json: { ...saved, id: "store-1", owner_id: 1, moderation: "visible", updated_at: new Date().toISOString() } });
  });
  await page.goto("/workspace/listing");
  await page.getByLabel("Store name", { exact: true }).fill("Fresh Valley");
  await page.getByLabel("City or municipality").fill("Manila");
  await page.getByLabel("Pickup instructions").fill("Farm gate pickup");
  await page.getByLabel("Public email", { exact: true }).fill("shop@example.invalid");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save store", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("store service is unavailable");
  await expect(page.getByLabel("Store name", { exact: true })).toHaveValue("Fresh Valley");
  fail = false;
  await page.getByRole("button", { name: "Save store", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("published to the buyer directory");
  expect(saved).toMatchObject({ contact_email: "shop@example.invalid", published: true });
  expect(saved).not.toHaveProperty("owner_id");
  expect(saved).not.toHaveProperty("moderation");
  await page.screenshot({ path: "../../.tools/prototype-grower-store.png", fullPage: true });
});

test("administrator moderation requires an explanation and never publishes a draft", async ({ page }) => {
  await mock(page, "superadmin");
  let store = { id: "store-1", owner_id: 1, store_name: "Private grower draft", city: "Manila", published: false, moderation: "visible", updated_at: new Date().toISOString() };
  await page.route(`https://${authHost}/rest/v1/rpc/admin_store_listings`, (route) => route.fulfill({ json: [store] }));
  await page.route(`https://${authHost}/rest/v1/rpc/moderate_store_listing`, (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ store_id: "store-1", new_moderation: "hidden", decision_reason: "Pickup details need verification" });
    store = { ...store, moderation: "hidden" };
    return route.fulfill({ json: store });
  });
  await page.goto("/admin/moderation");
  await page.getByRole("button", { name: "Hide store", exact: true }).click();
  await page.getByLabel("Decision reason").fill("Pickup details need verification");
  await page.getByRole("button", { name: "Save moderation decision" }).click();
  await expect(page.getByRole("button", { name: "Restore eligibility", exact: true })).toBeVisible();
  await expect(page.getByText(/Private draft · Hidden by administrator/)).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Roles & access", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Four roles, clear access" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Guest buyer" })).toBeVisible();
  await expect(page.locator(".app-sidebar .workspace-nav-section-content").first()).toHaveCSS("opacity", "1");
  await expect(page.locator(".app-sidebar").getByRole("button", { name: "Roles & access", exact: true })).toHaveCSS("color", "rgb(212, 242, 122)");
  await page.screenshot({ path: "../../.tools/prototype-admin-roles.png", fullPage: true });
});

test("role denied deep links never open store management", async ({ page }) => {
  await mock(page, "evaluator");
  const managementCalls: string[] = [];
  page.on("request", (request) => { if (/own_store_listing|save_store_listing|admin_store_listings/.test(request.url())) managementCalls.push(request.url()); });
  await page.goto("/workspace/listing");
  await expect(page.getByRole("heading", { name: "This page isn’t available for your role" })).toBeVisible();
  await expect(page.getByLabel("Store name", { exact: true })).toHaveCount(0);
  expect(managementCalls).toEqual([]);
  await page.getByRole("button", { name: "Back to home" }).click();
  await expect(page).toHaveURL(/workspace\/overview/);
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Reports", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workspace report" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Home", exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Workspace report" })).toBeVisible();
});

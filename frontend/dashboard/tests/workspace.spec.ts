import {test,expect,type Page} from "@playwright/test";
import {adminOrigin,mock,host,store,user} from "./fixtures/workspace";
for(const mobile of [false,true])test(`${mobile?"phone":"desktop"} sanitation sends the actual checklist and preserves it after failure`,async({page})=>{
 await mock(page,"operator");await page.route(`https://${host}/rest/v1/batches*`,r=>r.fulfill({json:[{id:1,owner_id:1,code:"MB-001",stage:"harvested",status:"active",started_at:new Date(Date.now()-432000000).toISOString(),notes:"Actual recorded batch"}]}));await page.route("**/api/v1/workflow/state",r=>r.fulfill({json:{batchDetails:[{batchId:"1",tray:1,chamberId:"1"}],evaluations:[],applications:[],nameRequests:[],tickets:[],reports:[],maintenance:[],profiles:[],people:[]}}));
 const checklist=["Tray washed and rinsed","Spray nozzles flushed","Drain line cleared","Approved sanitizing cycle finished","Looked clean and smelled fresh"];let calls=0;await page.route("**/api/v1/workflow/actions/recordSanitation",async r=>{calls++;expect(r.request().postDataJSON().args).toEqual(["1",checklist]);await r.fulfill({status:503,json:{detail:"Cleaning record unavailable"}});});
 if(mobile) await page.setViewportSize({width:390,height:844});
 await page.goto("/workspace/batches/1");
 await page.getByRole("button",{name:"Clean tray",exact:true}).click();
 const dialog=page.getByRole("dialog");for(const check of checklist)await dialog.getByRole("checkbox",{name:check,exact:true}).check();await dialog.getByRole("button",{name:"Tray is clean"}).click();await expect(page.getByText("Cleaning record unavailable",{exact:true}).first()).toBeVisible();await expect(dialog).toBeVisible();for(const check of checklist)await expect(dialog.getByRole("checkbox",{name:check,exact:true})).toBeChecked();expect(calls).toBe(1);
});
const nearbyIdentity = {"protocol":"sproutsync-discovery-v1","model":"ESP32","serial_number":"ESP32-A1B2C3","name":"SproutSync bench ESP32","topic_prefix":"sproutsync/ESP32-A1B2C3"};
async function telemetry(page:Page, overrides:Record<string,unknown>={}, hosted=false){
 const now=new Date().toISOString();const device={id:1,owner_id:1,name:"Test chamber",serial_number:"TEST-001",status:"online",is_demo:false,last_seen_at:now};
 const reading={device_id:1,temperature_c:27.12,humidity_percent:84,water_level_percent:70,water_temperature_c:21.2,light_lux:0,wastewater_level_percent:12,sensor_status:"NORMAL",recorded_at:now,received_at:now,...overrides};
 await page.route(`https://${host}/rest/v1/devices*`,r=>r.fulfill({json:[device]}));
 const result={devices:[device],readings:[],latest_readings:[reading],minute_previews:[],stale_seconds:30,mqtt:null};
 if(hosted)await page.route(`https://${host}/rest/v1/rpc/workspace_live_snapshot`,r=>r.fulfill({json:result}));else await page.route("**/api/v1/devices/live*",r=>r.fulfill({json:result}));return reading;
}
test("six real conditions preserve zero and missing values through hosted fallback",async({page})=>{
 await mock(page,"operator");await telemetry(page,{water_level_percent:null,sensor_status:"SD_ERROR",sd_ok:false},true);await page.goto("/workspace/readings");
 for(const label of ["Air warmth: 27.12","Air moisture: 84","Water coolness: 21.2","Darkness: 0","Used water: 12","Clean water: no reading"])await expect(page.getByRole("button",{name:new RegExp(`^${label}`)})).toBeVisible();
 await expect(page.getByText("This chamber is offline",{exact:true})).toHaveCount(0);
});
test("controller off never presents old measurements as current",async({page})=>{
 await mock(page,"operator");await telemetry(page,{sensor_status:"POWER_OFF"});await page.goto("/workspace/readings");await expect(page.getByRole("button",{name:/^Air warmth: no reading/})).toBeVisible();await expect(page.getByRole("button",{name:/^Darkness: no reading/})).toBeVisible();
});
test("averaged history stays distinct from live values and chamber CSV is scoped",async({page})=>{
 await mock(page,"admin");const current=await telemetry(page);const devices=[{id:1,owner_id:1,name:"Chamber A",serial_number:"A",status:"online"},{id:2,owner_id:2,name:"Chamber B",serial_number:"B",status:"online"}];
 const rows=[{...current,id:1,aggregation:"five_min",temperature_c:24.12,recorded_at:new Date(Date.now()-300000).toISOString()},{...current,id:2,device_id:2,aggregation:"five_min",temperature_c:19,light_lux:0,recorded_at:new Date(Date.now()-300000).toISOString()}];
 await page.route(`https://${host}/rest/v1/devices*`,r=>r.fulfill({json:devices}));await page.route(`https://${host}/rest/v1/telemetry_readings*`,r=>r.fulfill({json:rows}));await page.route("**/api/v1/devices/live*",r=>r.fulfill({json:{devices,readings:rows,latest_readings:[current],minute_previews:[],stale_seconds:30,mqtt:null}}));
 await page.goto(adminOrigin + "/admin/readings");await expect(page.getByRole("button",{name:/^Air warmth: 27.12/})).toBeVisible();await expect(page.getByRole("row").filter({hasText:"5-min average"})).toContainText("24.12");
 await page.getByLabel("Chamber",{exact:true}).selectOption("2");const download=page.waitForEvent("download");await page.getByRole("button",{name:"Spreadsheet",exact:true}).click();const file=await download;const stream=await file.createReadStream();let csv="";for await(const chunk of stream!)csv+=chunk.toString();expect(csv).toContain('B,5-min average,19');expect(csv).toContain(',0,12,');expect(csv).not.toContain("24.12");
});
test("new batch validates, keeps failed input, and submits one real tray assignment",async({page})=>{
 await mock(page,"operator");let calls=0;await page.route("**/api/v1/workflow/actions/startBatch",async r=>{calls++;expect(r.request().postDataJSON().args[0]).toMatchObject({tray:1,seedLot:"LOT-2026",seedKg:1.5});await r.fulfill({status:503,json:{detail:"Save failed. Retry your batch."}});});
 await page.goto("/workspace/batches");await page.getByRole("button",{name:"Start a batch",exact:true}).first().click();const dialog=page.getByRole("dialog",{name:"Start a new batch"});await dialog.getByRole("button",{name:"Next",exact:true}).click();await dialog.getByRole("button",{name:"Next",exact:true}).click();await expect(dialog.getByText("Seed pack code is required.",{exact:true})).toBeVisible();await dialog.getByLabel("Seed pack code").fill("LOT-2026");await dialog.getByRole("button",{name:"Next",exact:true}).click();await dialog.getByRole("checkbox").check();await dialog.getByRole("button",{name:"Start batch",exact:true}).click();await expect(page.getByText("Save failed. Retry your batch.",{exact:true}).first()).toBeVisible();await expect(dialog).toBeVisible();expect(calls).toBe(1);await dialog.getByRole("button",{name:"Back",exact:true}).click();await expect(dialog.getByLabel("Seed pack code")).toHaveValue("LOT-2026");
});
test("private store retry preserves explicit contact and publication choice",async({page})=>{
 await mock(page,"operator");let calls=0;await page.route(`https://${host}/rest/v1/rpc/save_store_listing`,async r=>{calls++;expect(r.request().postDataJSON().listing).toMatchObject({store_name:"Updated farm",published:false,contact_email:store.contact_email});await r.fulfill({status:503,json:{message:"Store save unavailable"}});});await page.goto("/workspace/listing");await page.getByLabel("Store or farm name").fill("Updated farm");await page.getByRole("button",{name:"Save",exact:true}).click();await expect(page.getByText("The store service is unavailable. Try again later or contact the administrator.",{exact:true}).first()).toBeVisible();await expect(page.getByLabel("Store or farm name")).toHaveValue("Updated farm");expect(calls).toBe(1);
});
test("evaluator cannot open grower actions or administrator records",async({page})=>{
 await mock(page,"evaluator");await page.goto("/workspace/listing");await expect(page.getByRole("heading",{name:/isn.t part of your role/i})).toBeVisible();await expect(page.getByLabel("Store or farm name")).toHaveCount(0);await page.goto("/admin/accounts");
 await expect(page.getByRole("heading", {name: /This page doesn.t exist/})).toBeVisible();
 await page.goto(adminOrigin + "/admin/accounts");
 await expect(page.getByRole("heading", {name: "Administrator sign-in"})).toBeVisible();
 await expect(page.getByRole("complementary", {name:"Workspace navigation"})).toHaveCount(0);
});
test("Wi-Fi registration remains pending until a fresh controller packet arrives",async({page})=>{
 await mock(page,"operator");await page.route("**/api/v1/devices/discover",r=>r.fulfill({json:{devices:[{...nearbyIdentity,transport:"wifi",discovery_id:"local-scan-token",addresses:["192.168.1.42"],available:true}]}}));await page.route("**/api/v1/devices/nearby",r=>r.fulfill({status:202,json:{id:3,owner_id:1,serial_number:nearbyIdentity.serial_number,name:"My ESP32",connection_requested_at:new Date().toISOString(),status:"pending",last_seen_at:null}}));
 await page.goto("/workspace/devices");await page.getByRole("button",{name:"Connect device",exact:true}).click();const dialog=page.getByRole("dialog",{name:"Connect a chamber"});await dialog.getByRole("button",{name:"Use device: SproutSync bench ESP32",exact:true}).click();await dialog.getByLabel("Device name").fill("My ESP32");await dialog.getByRole("button",{name:"Connect device",exact:true}).click();await expect(dialog.getByRole("status")).toContainText("Waiting for a fresh sensor packet");await expect(dialog.getByRole("status")).not.toContainText("Device detected");
});
test("operator grant failures stay visible and allow retry",async({page})=>{
 await mock(page,"operator");await page.route("**/api/v1/operator/evaluators",r=>r.fulfill({json:[]}));let calls=0;await page.route(`https://${host}/rest/v1/rpc/grant_evaluator_access`,async r=>{calls++;await r.fulfill(calls===1?{status:503,json:{message:"Grant unavailable"}}:{json:{ok:true}});});await page.goto("/workspace/profile");await page.getByLabel("Evaluator email").fill("qa@example.invalid");await page.getByRole("button",{name:"Grant evaluator access"}).click();await expect(page.getByRole("alert").first()).toContainText("Grant unavailable");await expect(page.getByLabel("Evaluator email")).toHaveValue("qa@example.invalid");await page.getByRole("button",{name:"Grant evaluator access"}).click();await expect(page.getByLabel("Evaluator email")).toHaveValue("");expect(calls).toBe(2);
});
test("quality check requires inspection and all criteria before its one submission",async({page})=>{
 await mock(page,"evaluator");const evaluation={id:"qa-1",batchId:"1",operatorId:"2",evaluatorId:"1",requestedBy:"Grower",requestedAt:new Date().toISOString(),claimedAt:new Date().toISOString(),status:"in_progress",notes:"Ready sample"};await page.route("**/api/v1/workflow/state",r=>r.fulfill({json:{batchDetails:[],evaluations:[evaluation],applications:[],nameRequests:[],tickets:[],reports:[],maintenance:[],profiles:[],people:[{id:"2",name:"Sample Grower",org:"Sample farm",role:"operator",status:"active"}]}}));let calls=0;await page.route("**/api/v1/workflow/actions/submitEvaluation",async r=>{calls++;expect(r.request().postDataJSON().args[1]).toMatchObject({rating:4,photo:false,criteria:{"Appearance & color":4,"Length & uniformity":4,"Freshness & odor":4,"Texture & crispness":4}});await r.fulfill({status:503,json:{detail:"Quality save unavailable"}});});
 await page.goto("/workspace/evaluations");await page.getByRole("button",{name:"Score it",exact:true}).click();const dialog=page.getByRole("dialog",{name:/Quality check/});await dialog.getByRole("button",{name:"Next",exact:true}).click();await expect(dialog.getByText("Please confirm you looked at a real sample.",{exact:true})).toBeVisible();await dialog.getByRole("checkbox").check();await dialog.getByRole("button",{name:"Next",exact:true}).click();for(const criterion of ["Appearance & color","Length & uniformity","Freshness & odor","Texture & crispness"])await dialog.getByRole("radiogroup",{name:criterion,exact:true}).getByRole("radio").nth(3).click();await dialog.getByRole("button",{name:"Next",exact:true}).click();await dialog.getByRole("radiogroup",{name:"Overall rating"}).getByRole("radio").nth(3).click();await dialog.getByLabel("Your notes").fill("Crisp white stems with even length and a fresh smell.");await expect(dialog.getByRole("button",{name:"Add a photo"})).toHaveCount(0);await dialog.getByRole("button",{name:"Next",exact:true}).click();await dialog.getByRole("button",{name:"Submit rating",exact:true}).click();await expect(page.getByText("Quality save unavailable",{exact:true}).first()).toBeVisible();await expect(dialog).toBeVisible();expect(calls).toBe(1);
});
test("Bluetooth reads the SproutSync identity before allowing registration", async ({ page }) => {
  await mock(page,"operator");
  await page.route(`https://${host}/rest/v1/devices*`,route=>route.fulfill({json:[]}));
  await page.route("**/api/v1/devices/discover",route=>route.fulfill({json:{devices:[]}}));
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
  await page.goto("/workspace/devices");
  await page.getByRole("button", { name: "Connect device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Connect a chamber", exact: true });
  await dialog.getByRole("button", { name: "Search Bluetooth", exact: true }).click();
  await expect(dialog.getByLabel("Device serial number")).toHaveValue(nearbyIdentity.serial_number);
  await dialog.getByRole("button", { name: "Connect device", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("another workspace");
  await expect(dialog.getByRole("status")).toHaveCount(0);
});

test("empty Wi-Fi results, Bluetooth cancellation, and invalid identities offer recovery", async ({ page }) => {
  await mock(page,"operator");
  await page.route(`https://${host}/rest/v1/devices*`,route=>route.fulfill({json:[]}));
  await page.route("**/api/v1/devices/discover",route=>route.fulfill({json:{devices:[]}}));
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
  await page.goto("/workspace/devices");
  await page.getByRole("button", { name: "Connect device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Connect a chamber", exact: true });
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
  await mock(page,"operator");
  await page.route(`https://${host}/rest/v1/devices*`,route=>route.fulfill({json:[]}));
  await page.route("**/api/v1/devices/discover",route=>route.fulfill({json:{devices:[]}}));
  await page.addInitScript(() => Object.defineProperty(navigator, "bluetooth", { configurable: true, value: undefined }));
  await page.goto("/workspace/devices");
  await page.getByRole("button", { name: "Connect device", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Connect a chamber", exact: true });
  await expect(dialog.getByRole("button", { name: "Search Bluetooth", exact: true })).toBeDisabled();
  await expect(dialog.getByText("Bluetooth search needs a supported Chrome/Edge browser", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Search Wi-Fi", exact: true })).toBeEnabled();
});

test("enrolled administrators stay outside the console until the second factor succeeds", async ({ page }) => {
  await mock(page, "admin", "aal1");
  const factor = { id: "22e335d4-23ce-48e3-af76-2d172f42ea07", factor_type: "totp", status: "verified" };
  await page.route(`https://${host}/auth/v1/user`, route => route.fulfill({ json: { ...user, factors: [factor] } }));
  let profileRequests = 0;
  let workflowRequests = 0;
  await page.route("**/api/v1/workflow/state", route => {
    workflowRequests++;
    return route.fallback();
  });
  await page.route("**/rpc/ensure_profile", route => {
    profileRequests++;
    return route.fallback();
  });
  await page.route("**/auth/v1/factors/*/challenge", route => route.fulfill({ json: { id: "challenge" } }));
  await page.route("**/auth/v1/factors/*/verify", route => route.fulfill({
    status: 422, json: { message: "Code expired", code: "mfa_verification_failed" },
  }));
  await page.goto(adminOrigin + "/admin/overview");
  const code = page.getByRole("group", {name: "One-time verification code"});
  await expect(code).toBeVisible();
  await code.getByLabel("Digit 1").pressSequentially("12");
  const verify = page.getByRole("button", { name: "Verify and open console" });
  await expect(verify).toBeDisabled();
  await code.getByLabel("Digit 3").pressSequentially("3456");
  await verify.click();
  await expect(page.getByText("Code expired")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Workspace navigation" })).toHaveCount(0);
  expect(profileRequests).toBe(0);
  expect(workflowRequests).toBe(0);
  await page.getByRole("button", { name: "Switch account" }).click();
  await expect(page.getByRole("heading", {name:"Administrator sign-in"})).toBeVisible();
  await expect(code).toHaveCount(0);
});

import type { Page } from "@playwright/test";
import { loadEnv } from "vite";
const host = new URL(loadEnv("test", "../..", "VITE_").VITE_SUPABASE_URL).hostname;
const key = `sb-${host.split(".")[0]}-auth-token`;
const user = { id: "00000000-0000-4000-a000-000000000001", aud: "authenticated", role: "authenticated", email: "review@example.invalid", email_confirmed_at: new Date().toISOString(), app_metadata: {provider:"email",providers:["email"]}, user_metadata: {}, identities: [], created_at: "2026-10-26T00:00:00Z" };
const tokenFor = (aal: "aal1" | "aal2") => `${Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")}.${Buffer.from(JSON.stringify({sub:user.id,role:"authenticated",exp:4102444800,aal,amr:[{method:"password",timestamp:1790000000}]})).toString("base64url")}.test`;
const session = {access_token:tokenFor("aal1"),refresh_token:"test-refresh",token_type:"bearer",expires_in:3600,expires_at:4102444800,user};
const store = {id:"11111111-1111-4111-a111-111111111111",store_name:"Green Valley",city:"Quezon City",pickup:"Market gate",hours:"8 AM–5 PM",price_per_kg:100,min_order_kg:1,availability:"available",next_harvest_at:"2026-12-15T08:00:00Z",contact_phone:"09171234567",contact_email:"grower@example.invalid",description:"Fresh mung bean sprouts for local pickup.",photo_key:"harvest",updated_at:"2026-12-13T08:00:00Z",rating_average:4.5,rating_count:2};
export const adminOrigin = "http://127.0.0.1:4175";
async function mock(page:Page,role?:string,adminLevel: "aal1" | "aal2" = "aal2") {
  if (role === "admin") {
    // The admin app uses a separate host, session key and profile endpoint.
    await page.addInitScript(({origin, adminSession}) => {
      if (location.origin === origin) {
        localStorage.setItem("sb-sproutsync-admin-auth", JSON.stringify(adminSession));
      }
    }, { origin: adminOrigin, adminSession: {...session, access_token: tokenFor(adminLevel)} });
  } else if(role) {
    await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key,session});
  }
  await page.route(`https://${host}/**`,async route=>{
    const path=new URL(route.request().url()).pathname;
    let body:unknown=[];
    if(path.endsWith("/user"))body=user;
    else if(path.endsWith("/ensure_profile"))body={id:1,email:user.email,role,display_name:"Test Grower",first_name:"Test",last_name:"Grower",organization:"Green Valley",phone:"09171234567",profile_complete:true,avatar_url:null,registration_provider:"email",onboarding_email_verified_at:"2026-10-26T00:00:00Z"};
    else if(path.endsWith("/public_store_directory"))body=[store];
    else if(path.endsWith("/public_store_details"))body=route.request().postDataJSON()?.target_store_id===store.id ? store:null;
    else if(path.endsWith("/own_store_listing"))body={...store,owner_id:1,published:false,moderation:"visible"};
    else if(path.endsWith("/admin_store_listings"))body=[{...store,owner_id:1,published:true,moderation:"visible"}];
    else if(path.endsWith("/notification_preferences"))body={alerts_enabled:true,harvest_enabled:true};
    else if(path.endsWith("/devices"))body=[{id:1,owner_id:1,name:"Test chamber",serial_number:"TEST-001",status:"offline",last_seen_at:null}];
    else if(path.endsWith("/batches"))body=[{id:1,owner_id:1,code:"MB-001",seed_type:"Mung beans",stage:"growing",status:"active",started_at:"2026-12-12T00:00:00Z",target_harvest_at:null,notes:"Verified record"}];
    await route.fulfill({json:body});
  });
  await page.route("**/api/v1/**",route=>route.fulfill({status:503,json:{detail:"Service is unavailable in this isolated test."}}));
  if (role === "admin") {
    const admin = { id: 1, email: user.email, admin_level: "admin", display_name: "Test Admin",
      first_name: "Test", last_name: "Admin", mfa_enrolled: true, aal: adminLevel, is_active: true };
    await page.route("**/api/v1/admin/me", r => r.fulfill({ json: admin }));
    await page.route("**/api/v1/admin/admins", r => r.fulfill({ json: [admin] }));
  }
  await page.route("**/api/v1/workflow/state",route=>route.fulfill({json:{batchDetails:[],evaluations:[],applications:[],nameRequests:[],tickets:[],reports:[],maintenance:[],profiles:[],people:[]}}));
  await page.route("**/api/v1/superadmin/accounts",route=>route.fulfill({json:[{id:1,email:user.email,role:"admin",display_name:"Test Admin",first_name:"Test",last_name:"Admin",organization:"SproutSync",phone:"",is_active:true,created_at:"2026-10-26T00:00:00Z"}]}));
}

export {mock,host,key,user,session,store};

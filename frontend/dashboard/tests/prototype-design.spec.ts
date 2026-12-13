import {test,expect} from "@playwright/test";
import {mock} from "./fixtures/prototype";
test("prototype public layout and every primary destination",async({page})=>{
  await mock(page); const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/");await expect(page.getByRole("heading",{name:"Fresh sprouts, grown on schedule."})).toBeVisible();
  await page.screenshot({path:"../../.tools/design-home-desktop.png",fullPage:true});
  await page.getByRole("button",{name:"Browse fresh sprouts",exact:true}).first().click();await expect(page.getByRole("heading",{name:"Green Valley",exact:true})).toBeVisible();
  await page.getByRole("button",{name:/Fresh mung bean sprouts from Green Valley/}).click();await expect(page.getByRole("heading",{name:"Green Valley",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Sign in",exact:true}).first().click();await expect(page.getByRole("heading",{name:"Welcome back",exact:true})).toBeVisible();
  await page.getByRole("list",{name:"Choose your role"}).getByRole("listitem").filter({hasText:/^Grower/}).click();await expect(page.getByLabel("Email address",{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});
for(const [role,base,pages] of [
  ["operator","/workspace",["overview","batches","irrigation","readings","alerts","devices","evaluations","listing","reports","logs","profile","help"]],
  ["evaluator","/workspace",["overview","evaluations","producers","batches","readings","reports","evidence","profile","help"]],
  ["admin","/admin",["overview","verification","accreditation","accounts","roles","moderation","support","chambers","batches","readings","alerts","config","services","audit","reports","evidence","profile","help"]],
] as const) {
 test(`${role}: all prototype pages render with scoped records and no runtime errors`,async({page})=>{
   test.setTimeout(120000);
   await mock(page,role);const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
   for(const destination of pages){await page.goto(`${base}/${destination}`);await expect(page.getByRole("main")).toBeVisible();await expect(page.getByRole("heading").first()).toBeVisible();await expect(page.getByText("SproutSync could not load")).toHaveCount(0);}
   expect(errors).toEqual([]);await page.goto(`${base}/overview`);await expect(page.getByRole("heading").first()).toBeVisible();await page.screenshot({path:`../../.tools/design-${role}-desktop.png`,fullPage:true});
 });
}
test("mobile menu, buyer flow and responsive canvas",async({page})=>{
 await mock(page);await page.setViewportSize({width:390,height:844});await page.goto("/");await page.getByRole("button",{name:"Open menu",exact:true}).click();await page.getByRole("navigation",{name:"Mobile",exact:true}).getByRole("button",{name:"Fresh sprouts",exact:true}).click();await expect(page.getByRole("heading",{name:"Green Valley",exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:"../../.tools/design-directory-mobile.png",fullPage:true});await page.goto("/app");await page.getByRole("button",{name:"Skip",exact:true}).click();await expect(page.getByRole("button",{name:/buying sprouts/i})).toBeVisible();
});
test("unknown and protected URLs have a recovery path",async({page})=>{await mock(page);await page.goto("/does-not-exist");await expect(page.getByRole("heading",{name:"This page doesn’t exist"})).toBeVisible();await page.goto("/workspace/batches");await expect(page.getByRole("heading",{name:"Welcome back"})).toBeVisible();});
test("system design tabs and the original multi-view diagram are reachable",async({page})=>{
 await mock(page);await page.goto("/system");for(const tab of await page.getByRole("tab").all()){await tab.click();await expect(page.getByRole("main")).toBeVisible();}await page.getByRole("tab",{name:"Concept",exact:true}).click();const diagram=page.getByAltText("Multi-view drawings of the proposed SproutSync chamber");await diagram.scrollIntoViewIfNeeded();await expect.poll(()=>diagram.evaluate((node:HTMLImageElement)=>node.complete&&node.naturalWidth>0)).toBe(true);
});
test("mobile staff destinations use the shared role and fit the phone",async({page})=>{
 await mock(page,"operator");const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await page.setViewportSize({width:390,height:844});await page.goto("/app");await page.getByRole("tab",{name:"History",exact:true}).click();await page.getByRole("tab",{name:"Today",exact:true}).click();for(const label of ["Trays","Machine","Account","Home"]){await page.getByRole("navigation",{name:"App",exact:true}).getByRole("button",{name:label,exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}expect(errors).toEqual([]);await page.screenshot({path:"../../.tools/design-mobile-staff.png",fullPage:true});
});

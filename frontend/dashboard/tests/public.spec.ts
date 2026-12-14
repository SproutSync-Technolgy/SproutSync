import { expect, test, type Page } from "@playwright/test";
import { loadEnv } from "vite";

const authHost = new URL(loadEnv("test", "../..", "VITE_").VITE_SUPABASE_URL).hostname;
const sample = {
  id: "store-0001", store_name: "Green Valley", city: "Manila", pickup: "Farm gate", hours: "8–5",
  price_per_kg: 60, min_order_kg: 1, availability: "available", next_harvest_at: null,
  contact_phone: "+639123456789", contact_email: "public@example.invalid", description: "Fresh sprouts for local pickup.",
  photo_key: "harvest", updated_at: "2026-12-12T00:00:00Z", rating_average: 4.5, rating_count: 2,
};
async function directory(page: Page, data: unknown = [sample], status = 200) {
  await page.route(`https://${authHost}/**`, (route) => {
    const details = route.request().url().includes("public_store_details");
    const listing = route.request().url().includes("public_store_directory");
    const target = details ? route.request().postDataJSON().target_store_id : null;
    return route.fulfill({ status: details || listing ? status : 200, json: details && Array.isArray(data) ? data.find((row) => row.id === target) ?? null : listing ? data : {} });
  });
}
test("public home offers Android download and public entry points with local nonempty images", async ({ page }) => {
  await directory(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Fresh sprouts, grown on schedule." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download mobile app", exact: true })).toBeVisible();
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(footer.getByRole("button", { name: "Create account", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Administrator console", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Browse fresh sprouts", exact: true }).first()).toBeVisible();
  if (process.env.SPROUTSYNC_TEST_BUILD === "1") {
    const scripts = await page.evaluate(() => performance.getEntriesByType("resource").map(entry => entry.name));
    expect(scripts.filter(path => /assets\/(charts|Workspace)-.*\.js/.test(path))).toEqual([]);
  }
  for (const image of await page.locator("img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
  }
  await expect(page.getByText(/simulated live|Live demo data|concept model|Tray 2 is ready to harvest|connected growing workspace|chamber concept/i)).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "../../.tools/public-home-desktop.png", fullPage: true });
});
test("guest directory filters stores and opens explicitly published contacts", async ({ page }) => {
  await directory(page);
  await page.goto("/products");
  await expect(page.getByRole("heading", { name: "Green Valley" })).toBeVisible();
  await page.getByPlaceholder("Search grower, city or pickup point…").fill("Cebu");
  await expect(page.getByRole("heading", { name: "No growers match your filters" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: /Fresh mung bean sprouts from Green Valley/ }).click();
  await expect(page.getByRole("heading", { name: "Green Valley", exact: true })).toBeVisible();
  await page.getByRole("button", {name:"Call grower",exact:true}).click();
  await expect(page.getByRole("link", { name: "Open dialer" })).toHaveAttribute("href", "tel:+639123456789");
  await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
  await expect(page.getByRole("link", { name: "Email the grower" })).toHaveAttribute("href", "mailto:public%40example.invalid");
});
test("empty, unavailable and hidden stores remain distinct", async ({ page }) => {
  await directory(page, []);
  await page.goto("/products");
  await expect(page.getByRole("heading", { name: "No stores published yet" })).toBeVisible();
  await page.goto("/products/store-hidden");
  await expect(page.getByRole("heading", { name: "This store isn't available right now" })).toBeVisible();
  await directory(page, { message: "Unavailable" }, 503);
  await page.goto("/products");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
test("buyer mobile layout and keyboard navigation fit a narrow screen", async ({ page }) => {
  await directory(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Fresh sprouts, grown on schedule." })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Mobile",exact:true }).getByRole("button", { name: "Fresh sprouts" }).click();
  await expect(page.getByRole("heading", { name: "Green Valley" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "../../.tools/prototype-directory-mobile.png", fullPage: true });
});

test("direct storefront lookup works beyond the directory page and pagination keeps later growers reachable", async ({ page }) => {
  const stores = Array.from({ length: 101 }, (_, i) => ({ ...sample, id: `store-${i}`, store_name: `Grower ${String(i).padStart(3, "0")}` }));
  await directory(page, stores);
  await page.route(`https://${authHost}/rest/v1/rpc/public_store_directory`, (route) => {
    const { page_limit, page_offset } = route.request().postDataJSON();
    return route.fulfill({ json: stores.slice(page_offset, page_offset + page_limit) });
  });
  await page.goto("/products/store-100");
  await expect(page.getByRole("heading", { name: "Grower 100", exact: true })).toBeVisible();
  await page.goto("/products");
  await page.getByPlaceholder("Search grower, city or pickup point…").fill("Grower 100");
  await expect(page.getByRole("heading", { name: "No growers match your filters" })).toBeVisible();
  await page.getByRole("button", { name: "Load more growers" }).click();
  await expect(page.getByRole("heading", { name: "Grower 100", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more growers" })).toHaveCount(0);
});

test("role entry is separate from grants and real sign-in keeps password form labels", async ({ page }) => {
  await directory(page);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByRole("list",{name:"Choose your role"}).getByRole("button",{name:/^Quality checker/}).click();
  await expect(page.getByLabel("Email address",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await page.screenshot({ path: "../../.tools/prototype-sign-in-desktop.png", fullPage: true });
});

import {expect,test} from "@playwright/test";

// SCRUM-124: public release acceptance, without production TV data.
const locales=["fr","en","de","es","pt","it","ru","nl"] as const;
const widths=[320,360,390,768,1024,1440] as const;
test.describe("SCRUM-124 Guide TV public release",()=>{
 for(const locale of locales){
  test(`public TV search works in ${locale} at all viewports`,async({page})=>{
   // Deterministic browser fixture: no production EPG or backend needed.
   await page.route("**/api/public/tv/search?*",async route=>{
    const q=new URL(route.request().url()).searchParams.get("q")??"";
    await route.fulfill({json:{query:q,status:"OK",channels:{status:"OK",items:[],hasNext:false},programmes:{status:"OK",items:[],hasNext:false}}});
   });
   for(const width of widths){
    await page.setViewportSize({width,height:800});
    const response=await page.goto(`/${locale}/tv/search?q=2`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading",{name:/worldwide TV search|recherche TV mondiale/i})).toBeVisible();
    await expect(page.locator("#tv-world-query")).toHaveValue("2");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content",/noindex/);
    await expect(page.getByText(/aucun résultat|no results/i)).toHaveCount(2);
   }
   expect((await page.goto(`/${locale}/tv`))?.status()).toBe(200);
   for(const path of [
    `/${locale}/tv/channels/invalid-id`,
    `/${locale}/tv/airings/invalid-id`,
    `/${locale}/tv-preview`,
   ]){
    const response=await page.goto(path);
    expect(response?.status(),path).toBe(404);
   }
  });
 }
 test("public TV API fails safely without backend and rejects unsupported resources",async({request})=>{
  for(const path of [
   "/api/public/tv/countries","/api/public/tv/schedule?country=FR",
   "/api/public/tv/search?q=2","/api/public/tv/channels/f1000000-0000-4000-8000-000000000001",
  ]){
   const result=await request.get(path,{maxRedirects:0});
   expect(result.status(),path).toBe(503);
   expect(result.headers()["cache-control"],path).toContain("no-store");
   expect(result.headers()["x-robots-tag"],path).toContain("noindex");
   expect(await result.json()).toEqual({message:"TV_API_UNAVAILABLE"});
  }
  const rejected=await request.get("/api/public/tv/admin");
  expect(rejected.status()).toBe(404);
  expect(rejected.headers()["cache-control"]).toContain("no-store");
  expect(rejected.headers()["x-robots-tag"]).toContain("noindex");
 });
 for(const theme of ["light","dark"] as const){
  test(`public TV navigation and static sitemap policy in ${theme} theme`,async({page,request})=>{
   await page.emulateMedia({colorScheme:theme});
   await page.goto("/fr");
   await expect(page.locator("a[href='/fr/tv']")).toHaveCount(1);
   await expect(page.locator("a[href^='/fr/tv-preview']")).toHaveCount(0);
   const robots=await request.get("/robots.txt");
   expect(robots.status()).toBe(200);
   const staticSitemap=await request.get("/sitemaps/static.xml");
   expect(staticSitemap.status()).toBe(200);
   expect(await staticSitemap.text()).not.toMatch(/<loc>[^<]*\/(tv|programme-tv)(?:\/|<)/);
  });
 }
});

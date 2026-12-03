import {afterEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {GET} from "./route";

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe("SCRUM-124 Next.js TV API after owner-approved release",()=>{
 it.each([
  [undefined,undefined],[undefined,"true"],["true",undefined],["TRUE","true"],
  ["true","false"],["false","true"],
 ])("proxies public read-only search independently of obsolete release flags %s/%s",async(enabled,approved)=>{
  vi.stubEnv("TV_PUBLIC_ENABLED",enabled);vi.stubEnv("TV_PUBLIC_RELEASE_APPROVED",approved);
  const upstream=vi.fn().mockResolvedValue(new Response(JSON.stringify({items:[]})));
  vi.stubGlobal("fetch",upstream);
  const result=await GET(new NextRequest("https://www.lmn24.com/api/public/tv/search?q=2"),{params:Promise.resolve({path:["search"]})});
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(result.headers.get("x-robots-tag")).toContain("noindex");
  expect(await result.json()).toEqual({items:[]});
  expect(upstream).toHaveBeenCalledOnce();
  expect(upstream.mock.calls[0]?.[0]).toMatch(/\/public\/tv\/search\?q=2$/);
  expect(upstream.mock.calls[0]?.[1]).toMatchObject({cache:"no-store"});
  expect(upstream.mock.calls[0]?.[1]).not.toHaveProperty("headers");
 });
 it("returns a sanitized 503 when upstream fails",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("private upstream error")));
  const r=await GET(new NextRequest("https://www.lmn24.com/api/public/tv/countries"),{params:Promise.resolve({path:["countries"]})});
  expect(r.status).toBe(503);
  expect(r.headers.get("cache-control")).toBe("no-store");
  expect(await r.json()).toEqual({message:"TV_API_UNAVAILABLE"});
 });
 it.each([["admin"],[".."],["channels","a/b"]])("rejects unapproved path %s before upstream",async(...args)=>{
  const path=args.filter((x):x is string=>typeof x==="string");
  const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
  const r=await GET(new NextRequest("https://www.lmn24.com/api/public/tv/invalid"),{params:Promise.resolve({path})});
  expect(r.status).toBe(404);expect(upstream).not.toHaveBeenCalled();
 });
});

import { afterEach, expect, it, vi } from "vitest";
import { checkRelease, newerVersion, pendingReleaseNotes } from "./release";

afterEach(() => vi.unstubAllGlobals());

it("compares stable maintenance versions numerically including legacy tags", () => {
  expect(newerVersion("v1.0", "1.0.0")).toBe(false);
  expect(newerVersion("v1.10.0", "1.9.0")).toBe(true);
  expect(newerVersion("1.0.0", "1.1.0")).toBe(false);
  expect(() => newerVersion("garbage", "1.0.0")).toThrow();
});

it.each([[404, "unpublished"], [429, "limited"]])("reports release status %i", async (status, kind) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
  expect(await checkRelease("1.0.0", new AbortController().signal)).toEqual({ kind });
});

it("uses the selected fork’s release URL and notes", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ tag_name: "v1.1.0", body: "Notes", published_at: "2026-12-03T00:00:00Z" })));
  expect(await checkRelease("1.0.0", new AbortController().signal)).toEqual({
    kind: "available", tag: "v1.1.0", date: "2026-12-03", notes: "Notes",
    url: "https://github.com/Zhong0118/copy-and-paste/releases/tag/v1.1.0",
  });
});


it("shows notes for an upgrade and respects an already acknowledged newer version", () => {
  expect(pendingReleaseNotes("1.1.0", "1.0.0")).toBe(true);
  expect(pendingReleaseNotes("1.1.0", "1.1.0")).toBe(false);
  expect(pendingReleaseNotes("1.1.0", "2.0.0")).toBe(false);
  expect(pendingReleaseNotes("1.1.0", undefined)).toBe(false);
  expect(pendingReleaseNotes("1.1.0", "broken")).toBe(true);
});

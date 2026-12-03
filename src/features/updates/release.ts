import { GITHUB_URL } from "../../shared/config";

/** The maintenance channel publishes stable releases. Legacy tags used v1.0. */
function versionParts(tag: string): number[] | null {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\+[0-9A-Za-z.-]+)?$/.exec(tag);
  if (!match) return null;
  const parts = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
  return parts.every(Number.isSafeInteger) ? parts : null;
}

export function newerVersion(candidate: string, installed: string): boolean {
  const next = versionParts(candidate);
  const old = versionParts(installed);
  if (!next || !old) throw new Error("invalid release version");
  return (next[0] - old[0] || next[1] - old[1] || next[2] - old[2]) > 0;
}

export function pendingReleaseNotes(version: string, seen?: string): boolean {
  if (!version || !seen || !versionParts(version)) return false;
  return newerVersion(version, versionParts(seen) ? seen : "1.0.0");
}

export type UpdateResult =
  | { kind: "current" | "unpublished" | "limited" }
  | { kind: "available"; tag: string; notes: string; date: string; url: string };

export async function checkRelease(installed: string, signal: AbortSignal): Promise<UpdateResult> {
  const response = await fetch("https://api.github.com/repos/Zhong0118/copy-and-paste/releases/latest", {
    headers: { Accept: "application/vnd.github+json" }, signal, cache: "no-store",
  });
  if (response.status === 404) return { kind: "unpublished" };
  if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    return { kind: "limited" };
  }
  if (!response.ok) throw new Error("release lookup failed");
  const release = await response.json();
  if (release.draft || release.prerelease || typeof release.tag_name !== "string") throw new Error("invalid release");
  if (!newerVersion(release.tag_name, installed)) return { kind: "current" };
  return {
    kind: "available", tag: release.tag_name,
    notes: typeof release.body === "string" ? release.body.trim() : "",
    date: typeof release.published_at === "string" ? release.published_at.slice(0, 10) : "",
    url: GITHUB_URL + "/releases/tag/" + encodeURIComponent(release.tag_name),
  };
}

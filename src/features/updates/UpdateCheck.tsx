import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Translate } from "../../shared/types";
import { checkRelease, type UpdateResult } from "./release";

export function UpdateCheck({ version, t, onNotes }: { version: string; t: Translate; onNotes: () => void }) {
  const [result, setResult] = useState<UpdateResult | "loading" | "failed" | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  const check = async () => {
    if (!version || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setResult("loading");
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await checkRelease(version, controller.signal);
      if (active.current === controller) setResult(response);
    } catch {
      if (active.current === controller) setResult("failed");
    } finally {
      window.clearTimeout(timer);
      if (active.current === controller) active.current = null;
    }
  };
  return <div className="release-check">
    <p>{t("release_installed")} {version}</p>
    <button type="button" className="glass-button" disabled={!version || result === "loading"} onClick={() => void check()}>{t("release_check")}</button>
    <button type="button" className="link-button" onClick={onNotes}>{t("release_notes")}</button>
    <div aria-live="polite">
      {result && (typeof result === "string" ? t("release_" + result) :
        result.kind === "available" ? <>
          <strong>{result.tag} · {result.date}</strong><p className="release-summary">{result.notes || t("release_no_summary")}</p>
          <button type="button" className="glass-button" onClick={() => void openUrl(result.url)}>{t("release_download")}</button>
        </> : t("release_" + result.kind))}
    </div>
  </div>;
}

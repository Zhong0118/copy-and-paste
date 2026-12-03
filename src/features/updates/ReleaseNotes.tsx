import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppModal from "../../shared/components/AppModal";
import { isTauriRuntime } from "../../shared/lib/tauriRuntime";
import { GITHUB_URL } from "../../shared/config";
import type { SettingsStore } from "../app/useSettings";
import { pendingReleaseNotes } from "./release";

export function useInstalledVersion() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    if (isTauriRuntime()) void getVersion().then(setVersion).catch(console.error);
  }, []);
  return version;
}

export function ReleaseNotes({ settings, version, manual, onClose, onboardingOpen }: {
  settings: SettingsStore; version: string; manual: boolean; onClose: () => void; onboardingOpen: boolean;
}) {
  const { t, values, flag, remember } = settings;
  const [shown, setShown] = useState(false);
  const [error, setError] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const seen = values["app.release_notes_seen"];
  const pending = pendingReleaseNotes(version, seen);
  useEffect(() => {
    if (!pending || !isTauriRuntime()) return;
    let alive = true;
    const subscription = listen("clipboard-shown", () => { if (alive) setShown(true); });
    void subscription.then(() => getCurrentWindow().isVisible()).then((visible) => {
      if (alive && visible) setShown(true);
    }).catch(console.error);
    return () => { alive = false; void subscription.then((off) => off()); };
  }, [pending]);
  const close = async () => {
    if (saving) return;
    if (pending) {
      setSaving(true);
      try {
        await invoke("save_setting", { key: "app.release_notes_seen", value: version });
        remember("app.release_notes_seen", version);
      } catch {
        setError(true);
        return;
      } finally {
        setSaving(false);
      }
    }
    setError(false);
    onClose();
  };
  return (
    <AppModal open={!onboardingOpen && (manual || (pending && !dismissed && shown && flag("app.onboarding_done")))}
      onClose={() => void close()} ariaLabel={t("release_notes")} panelClassName="modal-panel glass-popover">
      <h3 className="modal-title">{t("release_notes")} · {version}</h3>
      <ul className="release-notes-list">
        <li>{t("release_note_history")}</li><li>{t("release_note_memory")}</li><li>{t("release_note_settings")}</li>
      </ul>
      {error && <div role="alert"><p>{t("release_ack_failed")}</p>
        <button type="button" className="link-button" onClick={() => { setError(false); setDismissed(true); onClose(); }}>{t("release_later")}</button>
      </div>}
      <div className="modal-actions">
        <button type="button" className="glass-button" onClick={() => void openUrl(GITHUB_URL + "/releases")}>{t("release_history")}</button>
        <button type="button" className="glass-button is-primary" disabled={saving} onClick={() => void close()}>{t("release_got_it")}</button>
      </div>
    </AppModal>
  );
}

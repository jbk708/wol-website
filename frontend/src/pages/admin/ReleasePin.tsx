import { useCallback, useEffect, useState } from "react";
import type { ReleaseSettings } from "../../admin.ts";
import { fetchJson, sendJson } from "../../api.ts";

const NEWEST = "";

export default function ReleasePin({ csrfToken }: { csrfToken: string }) {
  const [settings, setSettings] = useState<ReleaseSettings | null>(null);
  const [choice, setChoice] = useState(NEWEST);
  const [message, setMessage] = useState("");

  const loadSettings = useCallback(
    () =>
      fetchJson<ReleaseSettings>("/api/admin/release")
        .then((data) => {
          setSettings(data);
          setChoice(data.pinned ?? NEWEST);
        })
        .catch((e: Error) => setMessage(e.message)),
    [],
  );

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  function save() {
    sendJson(
      "PUT",
      "/api/admin/release",
      { release: choice || null },
      csrfToken,
    )
      .then(() => {
        setMessage(
          choice
            ? `Pinned ${choice}.`
            : "Removed the pin. The site uses the newest release.",
        );
        return loadSettings();
      })
      .catch((e: Error) => setMessage(e.message));
  }

  return (
    <section className="admin-section">
      <h2>Default release</h2>
      <p className="help">
        The genome search and the taxonomy browser use one release. By default
        this is the newest release. Pin a release to keep the site on it, for
        example to roll back after a bad release. A pin also stops new releases
        from becoming the default.
      </p>
      {settings && (
        <p>
          The site now uses <strong>{settings.live ?? "no release"}</strong>
          {settings.pinned ? " (pinned)." : " (newest release)."}
        </p>
      )}
      <div className="admin-row">
        <label htmlFor="release-choice">Release</label>
        <select
          id="release-choice"
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
        >
          <option value={NEWEST}>Newest release (no pin)</option>
          {settings?.releases.map((release) => (
            <option key={release} value={release}>
              {release}
            </option>
          ))}
        </select>
        <button type="button" onClick={save}>
          Save release
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {/* T13 shows the last release check, the last rebuild, and any error here. */}
    </section>
  );
}

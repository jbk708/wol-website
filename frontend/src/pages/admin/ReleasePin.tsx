import { useCallback, useEffect, useState } from "react";
import {
  type ReleaseCheck,
  type ReleaseSettings,
  type ReleaseStatus,
  formatTime,
} from "../../admin.ts";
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
      <ReleaseCheckStatus />
    </section>
  );
}

function ReleaseCheckStatus() {
  const [status, setStatus] = useState<ReleaseStatus | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchJson<ReleaseStatus>("/api/admin/release-status")
      .then(setStatus)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!status) return null;
  const releases = Object.entries(status.releases);
  return (
    <>
      <h3>Release check</h3>
      <p className="help">
        Every 6 hours the server looks for new releases on the FTP site. It
        rebuilds the site data for a release that is new or whose{" "}
        <code>version.txt</code> changed. The newest release becomes the
        default, unless you pinned a release.
      </p>
      <p>
        {status.checked_at
          ? `Last check: ${formatTime(status.checked_at)}.`
          : "No check has run yet."}
      </p>
      {status.error && (
        <p role="alert">
          The last check failed: {status.error}. The site still uses the data it
          had before.
        </p>
      )}
      {releases.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Release</th>
              <th>Last rebuild</th>
              <th>Problem</th>
            </tr>
          </thead>
          <tbody>
            {releases.map(([name, check]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>
                  {check.rebuilt_at ? formatTime(check.rebuilt_at) : "Never"}
                </td>
                <td>{describeProblem(check)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function describeProblem(check: ReleaseCheck): string {
  if (!check.error) return "None";
  const when = check.failed_at ? ` on ${formatTime(check.failed_at)}` : "";
  const fallback = check.rebuilt_at
    ? "The site still uses the data from the last rebuild."
    : "The site has no data for this release.";
  return `The rebuild failed${when}: ${check.error}. ${fallback} The next check tries again.`;
}

import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { PageVersion } from "../../admin.ts";
import { fetchJson, sendJson } from "../../api.ts";
import type { ContentPage, ContentSummary } from "../../content.ts";

const PREVIEW_DELAY_MS = 300;

const NEW_PAGE_TEXT = `---
title: New page
description: One sentence about this page.
---

# New page
`;

export default function PageEditor({ csrfToken }: { csrfToken: string }) {
  const [pages, setPages] = useState<ContentSummary[]>([]);
  const [path, setPath] = useState("");
  const [text, setText] = useState("");
  const [versions, setVersions] = useState<PageVersion[]>([]);
  const [previewHtml, setPreviewHtml] = useState("");
  const [newPath, setNewPath] = useState("");
  const [message, setMessage] = useState("");

  const loadPages = useCallback(
    () =>
      fetchJson<{ pages: ContentSummary[] }>("/api/content")
        .then((data) => setPages(data.pages))
        .catch((e: Error) => setMessage(e.message)),
    [],
  );

  const loadVersions = useCallback(
    (pagePath: string) =>
      fetchJson<{ versions: PageVersion[] }>(
        `/api/admin/history?path=${encodeURIComponent(pagePath)}`,
      )
        .then((data) => setVersions(data.versions))
        .catch((e: Error) => setMessage(e.message)),
    [],
  );

  const openPage = useCallback(
    (pagePath: string) =>
      fetchJson<{ text: string }>(`/api/admin/pages/${pagePath}`)
        .then((data) => {
          setPath(pagePath);
          setText(data.text);
          setMessage("");
          return loadVersions(pagePath);
        })
        .catch((e: Error) => setMessage(e.message)),
    [loadVersions],
  );

  useEffect(() => {
    loadPages();
  }, [loadPages]);

  useEffect(() => {
    if (!text) return;
    let current = true;
    const timer = setTimeout(() => {
      sendJson<ContentPage>("POST", "/api/admin/preview", { text }, csrfToken)
        .then((page) => current && setPreviewHtml(page.html))
        .catch((e: Error) => current && setMessage(e.message));
    }, PREVIEW_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, csrfToken]);

  function startNewPage(event: FormEvent) {
    event.preventDefault();
    setPath(newPath.trim());
    setText(NEW_PAGE_TEXT);
    setVersions([]);
    setMessage(`Edit the new page ${newPath.trim()}, then save it.`);
  }

  function save() {
    sendJson("PUT", `/api/admin/pages/${path}`, { text }, csrfToken)
      .then(() => {
        setMessage(`Saved ${path}.`);
        return Promise.all([loadVersions(path), loadPages()]);
      })
      .catch((e: Error) => setMessage(e.message));
  }

  function restore(version: PageVersion) {
    sendJson(
      "POST",
      "/api/admin/history/restore",
      { path, version: version.version },
      csrfToken,
    )
      .then(() => openPage(path))
      .then(() =>
        setMessage(
          `Restored the version from ${formatTime(version.replaced_at)}.`,
        ),
      )
      .catch((e: Error) => setMessage(e.message));
  }

  return (
    <section className="admin-section">
      <h2>Content pages</h2>
      <p className="help">
        Pages are markdown files. Each page starts with front matter: a line{" "}
        <code>---</code>, a line <code>title: ...</code>, and a line{" "}
        <code>---</code>. Each save keeps the old text in the history below.
      </p>
      <div className="admin-row">
        <label htmlFor="page-choice">Page</label>
        <select
          id="page-choice"
          value={pages.some((page) => page.path === path) ? path : ""}
          onChange={(event) => openPage(event.target.value)}
        >
          <option value="" disabled>
            Choose a page
          </option>
          {pages.map((page) => (
            <option key={page.path} value={page.path}>
              {page.path}: {page.title}
            </option>
          ))}
        </select>
      </div>
      <form className="admin-row" onSubmit={startNewPage}>
        <label htmlFor="new-page-path">New page path</label>
        <input
          id="new-page-path"
          value={newPath}
          placeholder="manuals/new-tool"
          pattern="[a-z0-9][a-z0-9\-]*(/[a-z0-9][a-z0-9\-]*)*"
          required
          onChange={(event) => setNewPath(event.target.value)}
        />
        <button type="submit">New page</button>
      </form>
      <p className="help">
        Use lowercase letters, digits, and hyphens in a path. Pages in{" "}
        <code>manuals/</code> show in the list on the Manuals page.
      </p>
      {message && <p role="status">{message}</p>}
      {path && (
        <>
          <div className="admin-editor">
            <div>
              <label htmlFor="page-text">Markdown for {path}</label>
              <textarea
                id="page-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div>
              <p>Preview</p>
              <div
                className="markdown admin-preview"
                aria-label="Preview"
                // The server renderer drops raw HTML, as on the public pages.
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          </div>
          <div className="admin-row">
            <button type="button" onClick={save}>
              Save page
            </button>
          </div>
          <History versions={versions} onRestore={restore} />
        </>
      )}
    </section>
  );
}

function formatTime(isoTime: string): string {
  return new Date(isoTime).toLocaleString();
}

function History({
  versions,
  onRestore,
}: {
  versions: PageVersion[];
  onRestore: (version: PageVersion) => void;
}) {
  if (versions.length === 0) {
    return <p>This page has no older versions.</p>;
  }
  return (
    <table>
      <caption>Older versions, newest first</caption>
      <thead>
        <tr>
          <th>Replaced at</th>
          <th>Replaced by</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {versions.map((version) => (
          <tr key={version.version}>
            <td>{formatTime(version.replaced_at)}</td>
            <td>{version.replaced_by}</td>
            <td>
              <button type="button" onClick={() => onRestore(version)}>
                Restore
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

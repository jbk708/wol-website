import { useEffect, useState } from "react";
import {
  type FileEntry,
  type FileListing,
  type Section,
  downloadRows,
  entryUrl,
  findEntry,
  formatBytes,
  lftpMirror,
  sectionsFor,
  wgetDir,
  wgetFile,
} from "../downloads.ts";

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export default function Downloads() {
  const [releases, setReleases] = useState<string[]>([]);
  const [release, setRelease] = useState("");
  const [listing, setListing] = useState<FileListing | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchJson<{ releases: string[] }>("/api/releases")
      .then((data) => {
        setReleases(data.releases);
        setRelease(data.releases.at(-1) ?? "");
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!release) return;
    let current = true;
    fetchJson<FileListing>(`/api/releases/${release}/files`)
      .then((data) => current && setListing(data))
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [release]);

  function selectRelease(name: string) {
    setListing(null);
    setError("");
    setRelease(name);
  }

  return (
    <>
      <h1>Downloads</h1>
      <p>
        All WoL3 data files are on the WoL3 FTP site. The site supports HTTPS
        and FTP. It does not support rsync.
      </p>
      <p>
        Use <code>wget</code> to download one file. To download a whole
        directory, use <code>wget -r</code> or <code>lftp mirror</code>.{" "}
        <code>lftp mirror --continue</code> can resume an interrupted download.
        Each command has a Copy button.
      </p>
      {releases.length > 0 && (
        <label>
          Release{" "}
          <select
            value={release}
            onChange={(e) => selectRelease(e.target.value)}
          >
            {releases.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert">Could not load the file list: {error}</p>}
      {listing && <ReleaseFiles listing={listing} />}
    </>
  );
}

function ReleaseFiles({ listing }: { listing: FileListing }) {
  const releaseFiles = downloadRows(listing, null);
  return (
    <>
      <p>
        File list checked on {listing.crawled_at.slice(0, 10)}. Browse the
        release on the FTP site:{" "}
        <a href={listing.base_url}>{listing.base_url}</a>
      </p>
      {sectionsFor(listing).map((section) => (
        <DirectorySection
          key={section.dir}
          listing={listing}
          section={section}
        />
      ))}
      {releaseFiles.length > 0 && (
        <section aria-labelledby="files-release-notes">
          <h2 id="files-release-notes">Release notes</h2>
          <p>
            README.md describes the release. version.txt gives the version,
            date, and genome count.
          </p>
          <FileTable listing={listing} rows={releaseFiles} prefix="" />
        </section>
      )}
    </>
  );
}

function DirectorySection({
  listing,
  section,
}: {
  listing: FileListing;
  section: Section;
}) {
  const dir = findEntry(listing, section.dir);
  const url = dir ? entryUrl(listing.base_url, dir) : "";
  return (
    <section aria-labelledby={`files-${section.dir}`}>
      <h2 id={`files-${section.dir}`}>{section.title}</h2>
      {dir && (
        <p>
          {dir.file_count.toLocaleString("en-US")} files,{" "}
          {formatBytes(dir.size_bytes)} in total.
        </p>
      )}
      {section.description && <p>{section.description}</p>}
      <p>Download the whole directory with one of these commands:</p>
      <Command text={wgetDir(url, listing.base_url)} />
      <Command text={lftpMirror(url)} />
      <FileTable
        listing={listing}
        rows={downloadRows(listing, section.dir)}
        prefix={section.dir + "/"}
      />
    </section>
  );
}

function FileTable({
  listing,
  rows,
  prefix,
}: {
  listing: FileListing;
  rows: FileEntry[];
  prefix: string;
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>Size</th>
          <th>Date</th>
          <th>Command</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((entry) => (
          <FileRow
            key={entry.path}
            entry={entry}
            name={entry.path.slice(prefix.length)}
            baseUrl={listing.base_url}
          />
        ))}
      </tbody>
    </table>
  );
}

function FileRow({
  entry,
  name,
  baseUrl,
}: {
  entry: FileEntry;
  name: string;
  baseUrl: string;
}) {
  const url = entryUrl(baseUrl, entry);
  return (
    <tr>
      <td>
        <a href={url}>{entry.is_dir ? name + "/" : name}</a>
        {entry.summarized &&
          ` (directory with ${entry.file_count.toLocaleString("en-US")} files)`}
      </td>
      <td>{formatBytes(entry.size_bytes)}</td>
      <td>{entry.modified.slice(0, 10)}</td>
      <td>
        <CopyButton
          label={`Copy wget command for ${entry.path}`}
          text={entry.is_dir ? wgetDir(url, baseUrl) : wgetFile(url)}
        />
      </td>
    </tr>
  );
}

function Command({ text }: { text: string }) {
  return (
    <div className="command">
      <pre>
        <code>{text}</code>
      </pre>
      <CopyButton label={`Copy command: ${text}`} text={text} />
    </div>
  );
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(text).then(() => setCopied(true));
  }

  return (
    <button type="button" aria-label={label} title={text} onClick={copy}>
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

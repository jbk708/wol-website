import { describe, expect, it } from "vitest";
import {
  type FileEntry,
  type FileListing,
  downloadRows,
  entryUrl,
  formatBytes,
  lftpMirror,
  sectionsFor,
  wgetDir,
  wgetFile,
} from "./downloads.ts";

const BASE = "https://ftp.microbio.me/wol3/wol3_rc4_ftp/";

function entry(path: string, overrides: Partial<FileEntry> = {}): FileEntry {
  return {
    path,
    is_dir: false,
    size_bytes: 1,
    modified: "2026-09-10 02:14",
    file_count: 1,
    summarized: false,
    ...overrides,
  };
}

function listing(entries: FileEntry[]): FileListing {
  return {
    release: "wol3_rc4_ftp",
    base_url: BASE,
    crawled_at: "2026-12-18T19:30:00+00:00",
    max_listed_entries: 100,
    entries,
  };
}

describe("formatBytes", () => {
  it("uses decimal units", () => {
    expect(formatBytes(71)).toBe("71 B");
    expect(formatBytes(10260)).toBe("10 KB");
    expect(formatBytes(3_500_000)).toBe("3.5 MB");
    expect(formatBytes(225_000_000_000)).toBe("225 GB");
    expect(formatBytes(4_200_000_000_000_000)).toBe("4200 TB");
  });
});

describe("entryUrl", () => {
  it("encodes names and marks directories with a slash", () => {
    expect(entryUrl(BASE, entry("genomes/genome list.txt"))).toBe(
      BASE + "genomes/genome%20list.txt",
    );
    expect(entryUrl(BASE, entry("databases/bowtie2", { is_dir: true }))).toBe(
      BASE + "databases/bowtie2/",
    );
  });
});

describe("sectionsFor", () => {
  it("keeps the known order and appends unknown directories", () => {
    const sections = sectionsFor(
      listing([
        entry("taxonomy", { is_dir: true }),
        entry("extras", { is_dir: true }),
        entry("genomes", { is_dir: true }),
        entry("genomes/sub", { is_dir: true }),
      ]),
    );
    expect(sections.map((s) => s.dir)).toEqual([
      "genomes",
      "taxonomy",
      "extras",
    ]);
  });
});

describe("downloadRows", () => {
  const files = listing([
    entry("README.md"),
    entry("databases", { is_dir: true }),
    entry("databases/bowtie2", { is_dir: true }),
    entry("databases/bowtie2/wol3_rc4", { is_dir: true, summarized: true }),
    entry("databases/manifests/assignments.tsv"),
  ]);

  it("lists files and summarized directories under a section", () => {
    expect(downloadRows(files, "databases").map((e) => e.path)).toEqual([
      "databases/bowtie2/wol3_rc4",
      "databases/manifests/assignments.tsv",
    ]);
  });

  it("lists top-level files for a null section", () => {
    expect(downloadRows(files, null).map((e) => e.path)).toEqual(["README.md"]);
  });
});

describe("commands", () => {
  it("builds wget and lftp commands", () => {
    expect(wgetFile(BASE + "taxonomy/taxonomy.txt")).toBe(
      `wget ${BASE}taxonomy/taxonomy.txt`,
    );
    expect(wgetDir(BASE + "genomes/", BASE)).toBe(
      `wget -r -np -nH --cut-dirs=2 -R "index.html*" ${BASE}genomes/`,
    );
    expect(lftpMirror(BASE + "genomes/")).toBe(
      'lftp -c "mirror --continue ftp://ftp.microbio.me/wol3/wol3_rc4_ftp/genomes/"',
    );
  });
});

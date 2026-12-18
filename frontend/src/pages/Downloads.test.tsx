import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Downloads from "./Downloads.tsx";
import type { FileListing } from "../downloads.ts";

function listingFor(release: string): FileListing {
  const base = `https://ftp.microbio.me/wol3/${release}/`;
  return {
    release,
    base_url: base,
    crawled_at: "2026-12-18T19:30:00+00:00",
    max_listed_entries: 100,
    entries: [
      ...["README.md", "genomes/all.fna.xz"].map((path) => ({
        path,
        is_dir: false,
        size_bytes: path === "README.md" ? 10260 : 225_000_000_000,
        modified: "2026-09-10 02:14",
        file_count: 1,
        summarized: false,
      })),
      {
        path: "genomes",
        is_dir: true,
        size_bytes: 225_000_000_000,
        modified: "2026-09-10 02:14",
        file_count: 1,
        summarized: false,
      },
      {
        path: "databases",
        is_dir: true,
        size_bytes: 9_000_000_000,
        modified: "2026-10-05 09:34",
        file_count: 6000,
        summarized: false,
      },
      {
        path: "databases/bowtie2",
        is_dir: true,
        size_bytes: 9_000_000_000,
        modified: "2026-09-14 17:22",
        file_count: 6000,
        summarized: true,
      },
    ],
  };
}

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const fetchMock = vi.fn((url: string) => {
  if (url === "/api/releases") {
    return respond({ releases: ["wol3_rc4_ftp", "wol3_rc5_ftp"] });
  }
  const release = url.split("/")[3];
  return respond(listingFor(release));
});

const writeText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Downloads", () => {
  it("shows the latest release by default", async () => {
    render(<Downloads />);
    const genomes = await screen.findByRole("region", { name: "Genomes" });
    expect(screen.getByRole("combobox")).toHaveValue("wol3_rc5_ftp");
    const link = within(genomes).getByRole("link", { name: "all.fna.xz" });
    expect(link).toHaveAttribute(
      "href",
      "https://ftp.microbio.me/wol3/wol3_rc5_ftp/genomes/all.fna.xz",
    );
    expect(within(genomes).getByText("225 GB")).toBeInTheDocument();
    expect(within(genomes).getByText("2026-09-10")).toBeInTheDocument();
  });

  it("loads the files of the selected release", async () => {
    render(<Downloads />);
    await screen.findByRole("heading", { name: "Genomes" });
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "wol3_rc4_ftp" },
    });
    expect(
      await screen.findByRole("link", { name: "all.fna.xz" }),
    ).toHaveAttribute(
      "href",
      "https://ftp.microbio.me/wol3/wol3_rc4_ftp/genomes/all.fna.xz",
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/releases/wol3_rc4_ftp/files");
  });

  it("shows a large directory as one row with its file count", async () => {
    render(<Downloads />);
    const databases = await screen.findByRole("region", { name: "Databases" });
    expect(
      within(databases).getByText(/directory with 6,000 files/),
    ).toBeInTheDocument();
  });

  it("copies the wget command for a file", async () => {
    render(<Downloads />);
    const button = await screen.findByRole("button", {
      name: "Copy wget command for genomes/all.fna.xz",
    });
    fireEvent.click(button);
    expect(writeText).toHaveBeenCalledWith(
      "wget https://ftp.microbio.me/wol3/wol3_rc5_ftp/genomes/all.fna.xz",
    );
    expect(await screen.findByText("Copied")).toBeInTheDocument();
  });

  it("shows whole-directory commands", async () => {
    render(<Downloads />);
    const genomes = await screen.findByRole("region", { name: "Genomes" });
    expect(
      within(genomes).getByText(
        'lftp -c "mirror --continue ftp://ftp.microbio.me/wol3/wol3_rc5_ftp/genomes/"',
      ),
    ).toBeInTheDocument();
    expect(
      within(genomes).getByText(/wget -r -np -nH --cut-dirs=2/),
    ).toBeInTheDocument();
  });

  it("shows an error when the file list fails to load", async () => {
    fetchMock.mockImplementationOnce(() => respond({}, 500));
    render(<Downloads />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "/api/releases returned 500",
    );
  });
});

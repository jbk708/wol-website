import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GenomeDetail from "./GenomeDetail.tsx";

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const ranks = [
  ["domain", "Bacteria"],
  ["phylum", "Bacillota"],
  ["class", "Bacilli"],
  ["order", "Bacillales"],
  ["family", "Bacillaceae"],
  ["genus", "Alkalihalophilus"],
  ["species", null],
];

const detail = {
  genome: {
    genome_id: "G000005825",
    assembly_accession: "GCF_000005825.2",
    organism_name: "Alkalihalophilus pseudofirmus OF4",
    taxid: 398511,
    checkm2_completeness: 99.99,
    checkm2_contamination: null,
    genome_length: 4249288,
    total_gene_count: 4318,
    in_wol2: true,
    n_wol3_99ani_representatives: 1406,
    version_status: "latest",
    pubmed_id: "12345",
  },
  lineage: ranks.map(([rank, name]) => ({ rank, name })),
  links: {
    ncbi_assembly:
      "https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000005825.2/",
    release_files: [
      {
        name: "metadata/metadata.txt",
        url: "https://ftp.microbio.me/wol3/wol3_rc4_ftp/metadata/metadata.txt",
      },
    ],
  },
};

const fetchMock = vi.fn((url: string) =>
  url === "/api/genomes/G000005825"
    ? respond(detail)
    : respond({ detail: "unknown genome" }, 404),
);

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/genomes/:id" element={<GenomeDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("GenomeDetail", () => {
  it("shows the genome fields, lineage, and links", async () => {
    renderAt("/genomes/G000005825");
    expect(
      await screen.findByRole("heading", {
        name: "G000005825 Alkalihalophilus pseudofirmus OF4",
      }),
    ).toBeInTheDocument();

    const lineage = screen.getByRole("navigation", { name: "Lineage" });
    expect(
      within(lineage).getByRole("link", { name: "Bacillota" }),
    ).toHaveAttribute("href", "/taxonomy/phylum/Bacillota");
    expect(
      within(lineage).getByRole("link", {
        name: "Search genomes in Bacillota",
      }),
    ).toHaveAttribute("href", "/genomes?phylum=Bacillota");
    expect(within(lineage).getAllByRole("link")).toHaveLength(12);

    const quality = screen.getByRole("region", { name: "Quality" });
    expect(within(quality).getByText("99.99")).toBeInTheDocument();
    expect(within(quality).getByText("No value")).toBeInTheDocument();
    expect(
      within(quality).getByText("99% ANI genomes in species").nextSibling,
    ).toHaveTextContent("1,406");
    expect(screen.queryByText("Version status")).not.toBeInTheDocument();
    expect(screen.queryByText("PubMed ID")).not.toBeInTheDocument();
    expect(screen.queryByText("latest")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Genome metadata columns" }),
    ).toHaveAttribute("href", "/manuals/metadata-columns");
    const identity = screen.getByRole("region", { name: "Identity" });
    expect(within(identity).getByText("398511")).toBeInTheDocument();
    expect(screen.getByText("4,249,288")).toBeInTheDocument();
    expect(screen.getByText("4,249,288 bp")).toBeInTheDocument();
    expect(screen.getByText("99.99%")).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "View GCF_000005825.2 at NCBI" }),
    ).toHaveAttribute(
      "href",
      "https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000005825.2/",
    );
    expect(
      screen.getByRole("link", { name: "metadata/metadata.txt" }),
    ).toHaveAttribute(
      "href",
      "https://ftp.microbio.me/wol3/wol3_rc4_ftp/metadata/metadata.txt",
    );
  });

  it("shows a not found page for an unknown genome", async () => {
    renderAt("/genomes/G999999999");
    expect(
      await screen.findByRole("heading", { name: "Genome not found" }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/genomes/G999999999");
  });

  it("shows an error when the API fails", async () => {
    fetchMock.mockImplementationOnce(() => respond({}, 500));
    renderAt("/genomes/G000005825");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load the genome",
    );
  });
});

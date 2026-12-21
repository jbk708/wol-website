import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "./Home.tsx";

const release = {
  name: "wol3_rc4_ftp",
  version: "3.0.0-rc.4",
  release: "wol3_rc4",
  date: "2026-09-14",
  genome_count: 196062,
};

const breakdown = {
  genome_count: 196062,
  ranks: [
    { rank: "phylum", count: 119 },
    { rank: "class", count: 398 },
    { rank: "order", count: 1323 },
    { rank: "family", count: 3534 },
    { rank: "genus", count: 14697 },
    { rank: "species", count: 56501 },
  ],
  top_phyla: [
    {
      name: "Pseudomonadota",
      genome_count: 59049,
      genus_count: 2569,
      species_count: 13653,
    },
  ],
  other_phyla: { phylum_count: 118, genome_count: 137013 },
  assembly_level: [
    { value: "Complete Genome", count: 15800 },
    { value: "Contig", count: 180262 },
  ],
  source: [
    { value: "refseq", count: 87230 },
    { value: "genbank", count: 108822 },
  ],
  checkm2_completeness: {
    bins: [
      { min: null, max: 90, count: 0 },
      { min: 90, max: 95, count: 37996 },
      { min: 95, max: 99, count: 158066 },
      { min: 99, max: null, count: 0 },
    ],
    no_value: 0,
  },
  checkm2_contamination: {
    bins: [
      { min: null, max: 1, count: 196062 },
      { min: 1, max: 2, count: 0 },
      { min: 2, max: 5, count: 0 },
      { min: 5, max: null, count: 0 },
    ],
    no_value: 0,
  },
};

const home = {
  title: "Web of Life 3",
  description: "WoL3.",
  html: "<h2>About Web of Life 3</h2>",
  toc: [],
};

function stubFetch(releaseStatus: number, breakdownStatus = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url === "/api/release"
          ? new Response(JSON.stringify(release), { status: releaseStatus })
          : url === "/api/release/breakdown"
            ? new Response(JSON.stringify(breakdown), {
                status: breakdownStatus,
              })
            : new Response(JSON.stringify(home)),
      ),
    ),
  );
}

function renderHome() {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Home", () => {
  it("shows home.md and the live release stats", async () => {
    stubFetch(200);
    renderHome();
    expect(
      await screen.findByRole("heading", { name: "About Web of Life 3" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Release 3.0.0 · 2026-09-14"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^196,062 high-quality bacterial/),
    ).toHaveTextContent(
      "196,062 high-quality bacterial and archaeal genomes, dereplicated at 99% ANI",
    );
    expect(screen.getByTitle("average nucleotide identity")).toHaveTextContent(
      "ANI",
    );
    expect(document.title).toBe("Web of Life 3");
  });

  it("shows the release breakdown without a domain split", async () => {
    stubFetch(200);
    renderHome();
    const overview = screen.getByRole("region", {
      name: "Overview of this release",
    });
    const table = await within(overview).findByRole("table", {
      name: "Genomes and taxa",
    });
    expect(
      within(table).getByRole("row", { name: /^Species/ }),
    ).toHaveTextContent("Species56,501");
    expect(
      screen.getByRole("link", {
        name: "Pseudomonadota: 59,049 genomes, 2,569 genera, 13,653 species",
      }),
    ).toHaveAttribute("href", "/taxonomy/phylum/Pseudomonadota");
    expect(screen.getByText("Other phyla")).toBeVisible();
    expect(screen.getByText("137,013")).toBeVisible();
    expect(screen.getByText("Complete Genome")).toBeVisible();
    expect(screen.getByText("RefSeq")).toBeVisible();
    expect(screen.getByText("95–99%")).toBeVisible();
    expect(screen.queryByText("Below 90%")).not.toBeInTheDocument();
    expect(screen.queryByText(/Archaea|WoL2/)).not.toBeInTheDocument();
  });

  it("keeps the rest of the page when the breakdown fails", async () => {
    stubFetch(200, 500);
    renderHome();
    expect(
      await screen.findByText(
        "The release breakdown is not available right now.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^Browse the taxonomy/ }),
    ).toBeInTheDocument();
  });

  it("links to the main tasks", async () => {
    stubFetch(200);
    renderHome();
    await screen.findByRole("heading", { name: "About Web of Life 3" });
    expect(
      screen.getByRole("link", { name: /^Browse the taxonomy/ }),
    ).toHaveAttribute("href", "/taxonomy");
    expect(
      screen.getByRole("combobox", { name: /Search by/ }),
    ).toBeInTheDocument();
  });

  it("searches the genomes from the search box", async () => {
    stubFetch(200);
    function Location() {
      const { pathname, search } = useLocation();
      return <p data-testid="location">{pathname + search}</p>;
    }
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/genomes" element={<Location />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByRole("combobox", { name: /Search by/ }), {
      target: { value: " Escherichia coli " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByTestId("location")).toHaveTextContent(
      "/genomes?q=Escherichia+coli",
    );
  });

  it("leaves the release numbers out when the release is unavailable", async () => {
    stubFetch(503);
    renderHome();
    await screen.findByRole("heading", { name: "About Web of Life 3" });
    expect(screen.queryByText(/^Release /)).not.toBeInTheDocument();
    expect(
      screen.getByText(/^High-quality bacterial and archaeal genomes/),
    ).toBeInTheDocument();
  });
});

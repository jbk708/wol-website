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
  rank_counts: {
    domain: 2,
    phylum: 120,
    family: 3535,
    genus: 14698,
    species: 56502,
  },
  domain_genome_counts: { Archaea: 3918, Bacteria: 192144 },
};

function counts(archaea: number, bacteria: number) {
  return { Archaea: archaea, Bacteria: bacteria, total: archaea + bacteria };
}

const breakdown = {
  domains: ["Archaea", "Bacteria"],
  genome_counts: counts(3918, 192144),
  ranks: [
    { rank: "phylum", counts: counts(18, 101) },
    { rank: "class", counts: counts(46, 352) },
    { rank: "order", counts: counts(92, 1231) },
    { rank: "family", counts: counts(240, 3294) },
    { rank: "genus", counts: counts(640, 14057) },
    { rank: "species", counts: counts(1652, 54849) },
  ],
  top_phyla: [
    {
      name: "Pseudomonadota",
      domain: "Bacteria",
      genome_count: 59049,
      genus_count: 2569,
      species_count: 13653,
    },
  ],
  other_phyla: [{ domain: "Archaea", phylum_count: 18, genome_count: 3918 }],
  assembly_level: [
    { value: "Complete Genome", counts: counts(508, 15292) },
    { value: "Contig", counts: counts(3410, 176852) },
  ],
  source: [
    { value: "refseq", counts: counts(1266, 85964) },
    { value: "genbank", counts: counts(2642, 106180) },
  ],
  checkm2_completeness: {
    bins: [
      { min: null, max: 90, counts: counts(0, 0) },
      { min: 90, max: 95, counts: counts(1320, 36676) },
      { min: 95, max: 99, counts: counts(2598, 155468) },
      { min: 99, max: null, counts: counts(0, 0) },
    ],
    no_value: counts(0, 0),
  },
  checkm2_contamination: {
    bins: [
      { min: null, max: 1, counts: counts(3918, 192144) },
      { min: 1, max: 2, counts: counts(0, 0) },
      { min: 2, max: 5, counts: counts(0, 0) },
      { min: 5, max: null, counts: counts(0, 0) },
    ],
    no_value: counts(0, 0),
  },
  in_wol2: counts(500, 10253),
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
      await screen.findByText("Release 3.0.0-rc.4 · 2026-09-14"),
    ).toBeInTheDocument();
    expect(screen.getByText(/^196,062 bacterial and archaeal/)).toBeVisible();
    const stats = screen.getByRole("region", {
      name: "What is in this release",
    });
    expect(
      within(stats).getByRole("img", {
        name: "Archaea 3,918 genomes, 2 percent; Bacteria 192,144 genomes, 98 percent",
      }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Web of Life 3");
  });

  it("shows the release breakdown", async () => {
    stubFetch(200);
    renderHome();
    const table = await screen.findByRole("table", {
      name: "Genomes and taxa per domain",
    });
    const species = within(table).getByRole("row", { name: /^Species/ });
    expect(species).toHaveTextContent("Species1,65254,84956,501");
    expect(
      screen.getByRole("link", {
        name: "Pseudomonadota (Bacteria): 59,049 genomes, 2,569 genera, 13,653 species",
      }),
    ).toHaveAttribute("href", "/taxonomy/phylum/Pseudomonadota");
    expect(
      screen.getByRole("link", {
        name: "18 other Archaea phyla: 3,918 genomes",
      }),
    ).toHaveAttribute("href", "/taxonomy/domain/Archaea");
    expect(screen.getByText("Complete Genome")).toBeVisible();
    expect(screen.getByText("RefSeq")).toBeVisible();
    expect(screen.getByText("95–99%")).toBeVisible();
    expect(screen.queryByText("Below 90%")).not.toBeInTheDocument();
    expect(
      screen.getByText(/^10,753 genomes \(5\.5%\) are also in WoL2/),
    ).toBeVisible();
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
      screen.getByRole("img", { name: /^Archaea 3,918 genomes/ }),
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

  it("leaves the stats out when the release is unavailable", async () => {
    stubFetch(503);
    renderHome();
    await screen.findByRole("heading", { name: "About Web of Life 3" });
    expect(
      screen.queryByRole("region", { name: "What is in this release" }),
    ).not.toBeInTheDocument();
  });
});

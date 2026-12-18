import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Taxonomy from "./Taxonomy.tsx";
import type { Domains, Taxon } from "../taxonomy.ts";

const domains: Domains = {
  genome_count: 19,
  children: [
    { rank: "domain", name: "Bacteria", genome_count: 15, child_count: 4 },
    { rank: "domain", name: "Archaea", genome_count: 4, child_count: 3 },
  ],
};

const genus: Taxon = {
  rank: "genus",
  name: "Vibrio",
  lineage: [
    { rank: "domain", name: "Bacteria" },
    { rank: "phylum", name: "Pseudomonadota" },
  ],
  genome_count: 1200,
  next_rank: "species",
  children: [
    {
      rank: "species",
      name: "Vibrio cholerae",
      genome_count: 786,
      child_count: null,
    },
  ],
  unclassified_count: 12,
  representatives: null,
};

const species: Taxon = {
  rank: "species",
  name: "Vibrio cholerae",
  lineage: [
    { rank: "domain", name: "Bacteria" },
    { rank: "genus", name: "Vibrio" },
  ],
  genome_count: 786,
  next_rank: null,
  children: [],
  unclassified_count: 0,
  representatives: {
    n_wol3_99ani_representatives: 742,
    genomes: [
      {
        genome_id: "G000006745",
        assembly_accession: "GCF_000006745.1",
        organism_name: "Vibrio cholerae O1",
        assembly_level: "Complete Genome",
        genome_length: 4033464,
        checkm2_completeness: 100,
        checkm2_contamination: 0.15,
        checkm2_quality_score: 99.25,
      },
    ],
  },
};

const responses: Record<string, unknown> = {
  "/api/taxonomy": domains,
  "/api/taxonomy/genus/Vibrio": genus,
  "/api/taxonomy/species/Vibrio%20cholerae": species,
};

const fetchMock = vi.fn((url: string) => {
  const body = responses[url];
  return Promise.resolve(
    new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 }),
  );
});

beforeEach(() => vi.stubGlobal("fetch", fetchMock));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/taxonomy" element={<Taxonomy />} />
        <Route path="/taxonomy/:rank/:name" element={<Taxonomy />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Taxonomy", () => {
  it("lists the domains with links", async () => {
    renderAt("/taxonomy");
    const link = await screen.findByRole("link", { name: "Bacteria" });
    expect(link).toHaveAttribute("href", "/taxonomy/domain/Bacteria");
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByText(/Each genome has a name at 7 ranks/)).toBeVisible();
  });

  it("shows the lineage as breadcrumb links", async () => {
    renderAt("/taxonomy/genus/Vibrio");
    const lineage = await screen.findByRole("navigation", { name: "Lineage" });
    expect(within(lineage).getByRole("link", { name: "All" })).toHaveAttribute(
      "href",
      "/taxonomy",
    );
    expect(
      within(lineage).getByRole("link", { name: "Pseudomonadota" }),
    ).toHaveAttribute("href", "/taxonomy/phylum/Pseudomonadota");
  });

  it("lists the children with encoded links and the unclassified count", async () => {
    renderAt("/taxonomy/genus/Vibrio");
    const child = await screen.findByRole("link", { name: "Vibrio cholerae" });
    expect(child).toHaveAttribute(
      "href",
      "/taxonomy/species/Vibrio%20cholerae",
    );
    expect(screen.getByText("786")).toBeInTheDocument();
    expect(
      screen.getByText("12 genomes have no species name."),
    ).toBeInTheDocument();
  });

  it("links to the genome search for the taxon", async () => {
    renderAt("/taxonomy/genus/Vibrio");
    expect(
      await screen.findByRole("link", { name: "Show these 1,200 genomes" }),
    ).toHaveAttribute("href", "/genomes?genus=Vibrio");
  });

  it("fetches an encoded name and shows representative genomes", async () => {
    renderAt("/taxonomy/species/Vibrio%20cholerae");
    const genome = await screen.findByRole("link", { name: "G000006745" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/taxonomy/species/Vibrio%20cholerae",
    );
    expect(genome).toHaveAttribute("href", "/genomes/G000006745");
    expect(
      screen.getByRole("heading", { level: 1, name: "Vibrio cholerae" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/has 742 representative genomes/)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Show these 786 genomes" }),
    ).toHaveAttribute("href", "/genomes?species=Vibrio+cholerae");
  });

  it("shows an error for an unknown taxon", async () => {
    renderAt("/taxonomy/genus/Nosuchgenus");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "/api/taxonomy/genus/Nosuchgenus returned 404",
    );
  });
});

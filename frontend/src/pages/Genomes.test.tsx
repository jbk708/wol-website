import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Genomes from "./Genomes.tsx";
import { DEBOUNCE_MS } from "./GenomeSearchBox.tsx";

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const row = {
  genome_id: "G000005825",
  organism_name: "Alkalihalophilus pseudofirmus OF4",
  species: "Alkalihalophilus pseudofirmus",
  assembly_level: "Complete Genome",
  checkm2_completeness: 99.99,
  checkm2_contamination: 1.26,
  genome_length: 4249288,
  n_wol3_99ani_representatives: 7,
};

const facets = {
  assembly_level: [
    { value: "Contig", count: 120 },
    { value: "Scaffold", count: 50 },
  ],
  source: [{ value: "refseq", count: 100 }],
  refseq_category: [],
  in_wol2: [{ value: true, count: 10 }],
  domain: [{ value: "Bacteria", count: 190 }],
  phylum: [{ value: "Bacillota", count: 49 }],
  class: [],
  order: [],
  family: [],
  genus: [
    { value: "Escherichia", count: 30 },
    { value: "Bacillus", count: 20 },
  ],
  species: [],
};

const suggestions = [
  { kind: "taxon", value: "Escherichia", rank: "genus", genome_count: 421 },
  {
    kind: "taxon",
    value: "Escherichia coli",
    rank: "species",
    genome_count: 256,
  },
];

const genusSuggestions = [
  { kind: "taxon", value: "Alkalihalophilus", rank: "genus", genome_count: 9 },
  { kind: "taxon", value: "Alkalibacillus", rank: "genus", genome_count: 4 },
];

function fakeApi(url: string): Promise<Response> {
  if (url.startsWith("/api/genomes/facets")) return respond(facets);
  if (url.includes("&rank=genus")) return respond(genusSuggestions);
  if (url.startsWith("/api/genomes/suggest")) return respond(suggestions);
  return respond({ total: 120, page: 1, page_size: 50, rows: [row] });
}

const fetchMock = vi.fn(fakeApi);

function searchCalls(): URLSearchParams[] {
  return fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.startsWith("/api/genomes?"))
    .map((url) => new URLSearchParams(url.split("?")[1]));
}

function filters() {
  return within(screen.getByRole("complementary", { name: "Filters" }));
}

function lastSearch(): URLSearchParams {
  return searchCalls().at(-1) ?? new URLSearchParams();
}

function ShowLocation() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{pathname + search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
    </>
  );
}

function currentLocation(): string {
  return screen.getByTestId("location").textContent ?? "";
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/genomes" element={<Genomes />} />
        <Route path="/genomes/:id" element={<h1>Detail page</h1>} />
      </Routes>
      <ShowLocation />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMock.mockImplementation(fakeApi);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Genomes", () => {
  it("sends the URL state to the API and shows the results", async () => {
    renderAt(
      "/genomes?q=bac&phylum=Bacillota&assembly_level=Contig&assembly_level=Scaffold&min_checkm2_completeness=90&sort=checkm2_completeness&direction=desc&page=2",
    );
    expect(await screen.findByText("120 genomes found")).toBeInTheDocument();
    const query = lastSearch();
    expect(query.get("q")).toBe("bac");
    expect(query.get("phylum")).toBe("Bacillota");
    expect(query.getAll("assembly_level")).toEqual(["Contig", "Scaffold"]);
    expect(query.has("min_checkm2_completeness")).toBe(false);
    expect(query.get("sort")).toBe("checkm2_completeness");
    expect(query.get("direction")).toBe("desc");
    expect(query.get("page")).toBe("2");
    expect(query.getAll("columns")).toContain("organism_name");

    expect(screen.getByRole("combobox", { name: /Search by/ })).toHaveValue(
      "bac",
    );
    expect(filters().getByLabelText("Phylum")).toHaveValue("Bacillota");
    expect(filters().getByRole("checkbox", { name: /Contig/ })).toBeChecked();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /Completeness/ }),
    ).toHaveAttribute("aria-sort", "descending");
    expect(
      screen.queryByRole("columnheader", { name: /Genome length/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "G000005825" })).toHaveAttribute(
      "href",
      "/genomes/G000005825",
    );
  });

  it("restores the search on back navigation", async () => {
    renderAt("/genomes?q=bac");
    await screen.findByText("120 genomes found");
    fireEvent.click(filters().getByRole("checkbox", { name: /Contig/ }));
    await waitFor(() =>
      expect(currentLocation()).toBe("/genomes?q=bac&assembly_level=Contig"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(currentLocation()).toBe("/genomes?q=bac");
    expect(
      filters().getByRole("checkbox", { name: /Contig/ }),
    ).not.toBeChecked();
    await waitFor(() => expect(lastSearch().has("assembly_level")).toBe(false));
    expect(screen.getByRole("combobox", { name: /Search by/ })).toHaveValue(
      "bac",
    );
  });

  it("links the export buttons to the current query and columns", async () => {
    renderAt(
      "/genomes?phylum=Bacillota&sort=gc_percent&page=3&columns=genome_id&columns=gc_percent",
    );
    const tsv = await screen.findByRole("link", { name: "TSV" });
    expect(tsv).toHaveAttribute(
      "href",
      "/api/genomes/export?phylum=Bacillota&sort=gc_percent&format=tsv&columns=genome_id&columns=gc_percent",
    );
    expect(screen.getByRole("link", { name: "CSV" })).toHaveAttribute(
      "href",
      "/api/genomes/export?phylum=Bacillota&sort=gc_percent&format=csv&columns=genome_id&columns=gc_percent",
    );
    expect(
      screen.getByRole("link", { name: "All columns (TSV)" }),
    ).toHaveAttribute(
      "href",
      "/api/genomes/export?phylum=Bacillota&sort=gc_percent&format=tsv",
    );
  });

  it("links to the metadata column manual", async () => {
    renderAt("/genomes");
    expect(
      await screen.findByRole("link", { name: "Genome metadata columns" }),
    ).toHaveAttribute("href", "/manuals/metadata-columns");
  });

  it("has no RefSeq category or range filters", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    expect(filters().queryByText("RefSeq category")).not.toBeInTheDocument();
    expect(filters().queryByText("Quality and size")).not.toBeInTheDocument();
    expect(filters().queryAllByRole("spinbutton")).toHaveLength(0);
  });

  it("changes the request when a filter changes", async () => {
    renderAt("/genomes?page=2");
    await screen.findByText("120 genomes found");
    fireEvent.click(filters().getByRole("checkbox", { name: /Contig/ }));
    await waitFor(() =>
      expect(lastSearch().getAll("assembly_level")).toEqual(["Contig"]),
    );
    expect(lastSearch().get("page")).toBe("1");

    const phylum = filters().getByRole("combobox", { name: "Phylum" });
    fireEvent.focus(phylum);
    fireEvent.mouseDown(filters().getByRole("option", { name: /Bacillota/ }));
    await waitFor(() => expect(lastSearch().get("phylum")).toBe("Bacillota"));
    expect(currentLocation()).toBe(
      "/genomes?assembly_level=Contig&phylum=Bacillota",
    );
    const facetUrl = fetchMock.mock.calls.map(([url]) => url).at(-1);
    expect(facetUrl).toBe(
      "/api/genomes/facets?assembly_level=Contig&phylum=Bacillota",
    );
  });

  it("sorts by a column", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    fireEvent.click(screen.getByRole("button", { name: /Completeness/ }));
    await waitFor(() =>
      expect(lastSearch().get("sort")).toBe("checkm2_completeness"),
    );
    expect(lastSearch().get("direction")).toBe("asc");
    fireEvent.click(screen.getByRole("button", { name: /Completeness/ }));
    await waitFor(() => expect(lastSearch().get("direction")).toBe("desc"));
  });

  it("moves between pages", async () => {
    renderAt("/genomes");
    await screen.findByText("Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(lastSearch().get("page")).toBe("2"));
    expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
    expect(currentLocation()).toBe("/genomes?page=2");
  });

  it("adds a column with the column picker", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    fireEvent.click(screen.getByRole("checkbox", { name: "GC (%)" }));
    await waitFor(() =>
      expect(lastSearch().getAll("columns")).toContain("gc_percent"),
    );
    expect(
      new URLSearchParams(currentLocation().split("?")[1]).getAll("columns"),
    ).toEqual(expect.arrayContaining(["genome_id", "gc_percent"]));
  });

  it("keeps the column picker open while columns change", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    const picker = screen.getByText("Columns").closest("details");
    fireEvent.click(screen.getByText("Columns"));
    await waitFor(() => expect(picker).toHaveAttribute("open"));
    fireEvent.click(screen.getByRole("checkbox", { name: "GC (%)" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Contigs" }));
    await waitFor(() =>
      expect(lastSearch().getAll("columns")).toContain("contig_count"),
    );
    expect(picker).toHaveAttribute("open");
    expect(screen.getByRole("checkbox", { name: "GC (%)" })).toBeChecked();

    fireEvent.click(screen.getByText("Columns"));
    await waitFor(() => expect(picker).not.toHaveAttribute("open"));
    fireEvent.click(screen.getByText("Columns"));
    await waitFor(() => expect(picker).toHaveAttribute("open"));
  });

  it("selects all columns and resets them", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    await waitFor(() =>
      expect(lastSearch().getAll("columns")).toContain("lineage"),
    );
    expect(screen.getByRole("checkbox", { name: "Lineage" })).toBeChecked();
    fireEvent.click(
      screen.getByRole("button", { name: "Reset to default columns" }),
    );
    await waitFor(() => expect(currentLocation()).toBe("/genomes"));
    expect(screen.getByRole("checkbox", { name: "Lineage" })).not.toBeChecked();
  });

  it("does not offer the hidden NCBI columns", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    for (const name of [
      "Version status",
      "PubMed ID",
      "Paired assembly",
      "Paired assembly comparison",
    ]) {
      expect(screen.queryByRole("checkbox", { name })).not.toBeInTheDocument();
    }
  });

  it("shows the 99% ANI count once the rows with that column arrive", async () => {
    let finish = () => {};
    fetchMock.mockImplementation((url: string) => {
      if (url.startsWith("/api/genomes/facets")) return respond(facets);
      const body = { total: 120, page: 1, page_size: 50, rows: [row] };
      if (!url.includes("n_wol3_99ani_representatives")) return respond(body);
      return new Promise((resolve) => {
        finish = () => resolve(new Response(JSON.stringify(body)));
      });
    });
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    fireEvent.click(
      screen.getByRole("checkbox", { name: "99% ANI genomes in species" }),
    );
    expect(
      screen.queryByRole("columnheader", { name: /99% ANI/ }),
    ).not.toBeInTheDocument();
    await act(async () => finish());
    expect(
      await screen.findByRole("columnheader", { name: /99% ANI/ }),
    ).toBeInTheDocument();
    const cells = screen.getAllByRole("cell");
    expect(cells.at(-1)).toHaveTextContent("7");
  });

  it("filters by a typed genus", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    const genus = filters().getByRole("combobox", { name: "Genus" });
    fireEvent.focus(genus);
    expect(
      filters().getByRole("option", { name: /Escherichia/ }),
    ).toBeInTheDocument();
    fireEvent.change(genus, { target: { value: "alkali" } });
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/genomes/suggest?q=alkali&rank=genus",
    );
    expect(
      await filters().findByRole("option", { name: /Alkalihalophilus/ }),
    ).toBeInTheDocument();
    fireEvent.keyDown(genus, { key: "ArrowDown" });
    fireEvent.keyDown(genus, { key: "ArrowDown" });
    expect(
      filters().getByRole("option", { name: /Alkalibacillus/ }),
    ).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(genus, { key: "Enter" });
    expect(currentLocation()).toBe("/genomes?genus=Alkalibacillus");
    expect(genus).toHaveValue("Alkalibacillus");
    expect(filters().queryByRole("listbox")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(lastSearch().get("genus")).toBe("Alkalibacillus"),
    );

    fireEvent.click(
      filters().getByRole("button", { name: "Clear genus filter" }),
    );
    expect(currentLocation()).toBe("/genomes");
    expect(genus).toHaveValue("");
  });

  it("closes the genus list with Escape and keeps the filter", async () => {
    renderAt("/genomes?genus=Bacillus");
    await screen.findByText("120 genomes found");
    const genus = filters().getByRole("combobox", { name: "Genus" });
    expect(genus).toHaveValue("Bacillus");
    fireEvent.focus(genus);
    expect(genus).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(genus, { target: { value: "Esch" } });
    fireEvent.keyDown(genus, { key: "Escape" });
    expect(genus).toHaveAttribute("aria-expanded", "false");
    expect(genus).toHaveValue("Bacillus");
    expect(currentLocation()).toBe("/genomes?genus=Bacillus");
  });

  it("debounces the search text into the URL", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    const input = screen.getByRole("combobox", { name: /Search by/ });
    fireEvent.change(input, { target: { value: "esch" } });
    expect(currentLocation()).toBe("/genomes");
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));
    expect(currentLocation()).toBe("/genomes?q=esch");
    await waitFor(() => expect(lastSearch().get("q")).toBe("esch"));
  });

  it("applies the rank filter when a taxon suggestion is chosen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    const input = screen.getByRole("combobox", { name: /Search by/ });
    fireEvent.change(input, { target: { value: "esch" } });
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getAllByRole("option")).toHaveLength(2);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(
      within(listbox).getByRole("option", { name: /Escherichia coli/ }),
    ).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(currentLocation()).toBe("/genomes?species=Escherichia+coli");
    expect(input).toHaveValue("");
    await waitFor(() =>
      expect(lastSearch().get("species")).toBe("Escherichia coli"),
    );
  });

  it("opens the genome page when a genome suggestion is chosen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchMock.mockImplementation((url: string) =>
      url.startsWith("/api/genomes/suggest")
        ? respond([
            {
              kind: "genome",
              value: "G000005825",
              rank: null,
              genome_count: null,
            },
          ])
        : respond({ total: 0, page: 1, page_size: 50, rows: [] }),
    );
    renderAt("/genomes");
    const input = screen.getByRole("combobox", { name: /Search by/ });
    fireEvent.change(input, { target: { value: "G0000058" } });
    await act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));
    fireEvent.mouseDown(
      await screen.findByRole("option", { name: /G000005825/ }),
    );
    expect(
      await screen.findByRole("heading", { name: "Detail page" }),
    ).toBeInTheDocument();
    expect(currentLocation()).toBe("/genomes/G000005825");
  });

  it("shows an error when the search fails", async () => {
    fetchMock.mockImplementation(() => respond({}, 500));
    renderAt("/genomes");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load the genomes",
    );
  });
});

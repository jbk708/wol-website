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
  genus: [],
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

const fetchMock = vi.fn((url: string) => {
  if (url.startsWith("/api/genomes/facets")) return respond(facets);
  if (url.startsWith("/api/genomes/suggest")) return respond(suggestions);
  return respond({ total: 120, page: 1, page_size: 50, rows: [row] });
});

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
      "/genomes?q=bac&phylum=Bacillota&assembly_level=Contig&assembly_level=Scaffold&min_checkm2_completeness=90&sort=genome_length&direction=desc&page=2",
    );
    expect(await screen.findByText("120 genomes found")).toBeInTheDocument();
    const query = lastSearch();
    expect(query.get("q")).toBe("bac");
    expect(query.get("phylum")).toBe("Bacillota");
    expect(query.getAll("assembly_level")).toEqual(["Contig", "Scaffold"]);
    expect(query.get("min_checkm2_completeness")).toBe("90");
    expect(query.get("sort")).toBe("genome_length");
    expect(query.get("direction")).toBe("desc");
    expect(query.get("page")).toBe("2");
    expect(query.getAll("columns")).toContain("organism_name");

    expect(screen.getByRole("combobox", { name: /Search by/ })).toHaveValue(
      "bac",
    );
    expect(filters().getByLabelText("Phylum")).toHaveValue("Bacillota");
    expect(filters().getByRole("checkbox", { name: /Contig/ })).toBeChecked();
    expect(
      screen.getByLabelText("Minimum CheckM2 completeness (%)"),
    ).toHaveValue(90);
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /Genome length/ }),
    ).toHaveAttribute("aria-sort", "descending");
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

  it("links the export buttons to the current query", async () => {
    renderAt("/genomes?phylum=Bacillota&sort=gc_percent&page=3");
    const tsv = await screen.findByRole("link", { name: "TSV" });
    expect(tsv).toHaveAttribute(
      "href",
      "/api/genomes/export?phylum=Bacillota&sort=gc_percent&format=tsv",
    );
    expect(screen.getByRole("link", { name: "CSV" })).toHaveAttribute(
      "href",
      "/api/genomes/export?phylum=Bacillota&sort=gc_percent&format=csv",
    );
  });

  it("changes the request when a filter changes", async () => {
    renderAt("/genomes?page=2");
    await screen.findByText("120 genomes found");
    fireEvent.click(filters().getByRole("checkbox", { name: /Contig/ }));
    await waitFor(() =>
      expect(lastSearch().getAll("assembly_level")).toEqual(["Contig"]),
    );
    expect(lastSearch().get("page")).toBe("1");

    fireEvent.change(filters().getByLabelText("Phylum"), {
      target: { value: "Bacillota" },
    });
    await waitFor(() => expect(lastSearch().get("phylum")).toBe("Bacillota"));
    expect(currentLocation()).toBe(
      "/genomes?assembly_level=Contig&phylum=Bacillota",
    );
    const facetUrl = fetchMock.mock.calls.map(([url]) => url).at(-1);
    expect(facetUrl).toBe(
      "/api/genomes/facets?assembly_level=Contig&phylum=Bacillota",
    );

    fireEvent.change(screen.getByLabelText("Maximum Contigs"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(lastSearch().get("max_contig_count")).toBe("10"),
    );
  });

  it("sorts by a column", async () => {
    renderAt("/genomes");
    await screen.findByText("120 genomes found");
    fireEvent.click(screen.getByRole("button", { name: /Genome length/ }));
    await waitFor(() => expect(lastSearch().get("sort")).toBe("genome_length"));
    expect(lastSearch().get("direction")).toBe("asc");
    fireEvent.click(screen.getByRole("button", { name: /Genome length/ }));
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

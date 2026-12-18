import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.tsx";
import type { ContentPage, ContentSummary } from "../content.ts";

const alignment: ContentPage = {
  title: "Align reads and make profiles",
  description: "Align reads to WoL3.",
  html: [
    "<h1>Align reads and make profiles</h1>",
    '<h2 id="part-1-prepare">Part 1: Prepare</h2>',
    '<div class="code-block"><pre><code class="language-bash">conda install bowtie2\n</code></pre></div>',
    '<p>See <a href="/manuals/genome-search">Genome search</a>.</p>',
  ].join(""),
  toc: [{ level: 2, id: "part-1-prepare", text: "Part 1: Prepare" }],
};

const genomeSearch: ContentPage = {
  title: "Find WoL3 genomes",
  description: "Use sylph.",
  html: "<h1>Find WoL3 genomes</h1>",
  toc: [],
};

const manualsIndex: ContentPage = {
  title: "Manuals",
  description: "Guides.",
  html: "<h1>Manuals</h1><p>Each manual is a list of numbered steps.</p>",
  toc: [],
};

const summaries: ContentSummary[] = [
  { path: "about", title: "About WoL3", description: "About.", order: 0 },
  { path: "manuals/index", title: "Manuals", description: "", order: 0 },
  {
    path: "manuals/alignment",
    title: alignment.title,
    description: alignment.description,
    order: 1,
  },
  {
    path: "manuals/genome-search",
    title: genomeSearch.title,
    description: genomeSearch.description,
    order: 2,
  },
];

const pages: Record<string, unknown> = {
  "/api/content": { pages: summaries },
  "/api/content/manuals/index": manualsIndex,
  "/api/content/manuals/alignment": alignment,
  "/api/content/manuals/genome-search": genomeSearch,
};

const fetchMock = vi.fn((url: string) => {
  const body = pages[url];
  return Promise.resolve(
    new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 }),
  );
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

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("Manual page", () => {
  it("renders the manual html and sets the title", async () => {
    renderAt("/manuals/alignment");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Align reads and make profiles",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Part 1: Prepare" }),
    ).toHaveAttribute("id", "part-1-prepare");
    expect(document.title).toBe(
      "Align reads and make profiles - Web of Life 3",
    );
  });

  it("links the table of contents to the headings", async () => {
    renderAt("/manuals/alignment");
    const toc = await screen.findByRole("navigation", { name: "On this page" });
    expect(
      within(toc).getByRole("link", { name: "Part 1: Prepare" }),
    ).toHaveAttribute("href", "#part-1-prepare");
  });

  it("copies a code block", async () => {
    renderAt("/manuals/alignment");
    fireEvent.click(await screen.findByRole("button", { name: "Copy code" }));
    expect(writeText).toHaveBeenCalledWith("conda install bowtie2\n");
    expect(await screen.findByText("Copied")).toBeInTheDocument();
  });

  it("follows site links in the markdown without a reload", async () => {
    renderAt("/manuals/alignment");
    fireEvent.click(await screen.findByRole("link", { name: "Genome search" }));
    expect(
      await screen.findByRole("heading", { name: "Find WoL3 genomes" }),
    ).toBeInTheDocument();
  });

  it("shows the 404 page for an unknown manual", async () => {
    renderAt("/manuals/nope");
    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
  });
});

describe("Manuals index", () => {
  it("renders the index text and lists each manual", async () => {
    renderAt("/manuals");
    expect(
      await screen.findByText("Each manual is a list of numbered steps."),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: alignment.title }),
    ).toHaveAttribute("href", "/manuals/alignment");
    expect(
      screen.getByRole("link", { name: genomeSearch.title }),
    ).toHaveAttribute("href", "/manuals/genome-search");
    expect(screen.getByRole("link", { name: "Manuals" })).toHaveAttribute(
      "href",
      "/manuals",
    );
    expect(screen.queryByText("About WoL3")).not.toBeInTheDocument();
  });
});

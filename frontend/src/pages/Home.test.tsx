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

const home = {
  title: "Web of Life 3",
  description: "WoL3.",
  html: "<h2>About Web of Life 3</h2>",
  toc: [],
};

function stubFetch(releaseStatus: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url === "/api/release"
          ? new Response(JSON.stringify(release), { status: releaseStatus })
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
    expect(within(stats).getByText("3,535")).toBeInTheDocument();
    expect(within(stats).getByText("56,502")).toBeInTheDocument();
    expect(document.title).toBe("Web of Life 3");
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

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "./Home.tsx";

const release = {
  name: "wol3_rc4_ftp",
  version: "3.0.0-rc.4",
  release: "wol3_rc4",
  date: "2026-09-14",
  genome_count: 196062,
  rank_counts: { domain: 2, phylum: 120, genus: 14698, species: 56502 },
};

const home = {
  title: "Web of Life 3",
  description: "WoL3.",
  html: "<h1>Web of Life 3 (WoL3)</h1>",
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
      await screen.findByRole("heading", { name: "Web of Life 3 (WoL3)" }),
    ).toBeInTheDocument();
    const stats = await screen.findByRole("region", {
      name: "Current release",
    });
    expect(within(stats).getByText(/3\.0\.0-rc\.4/)).toBeInTheDocument();
    expect(within(stats).getByText("196,062")).toBeInTheDocument();
    expect(within(stats).getByText("56,502")).toBeInTheDocument();
    expect(document.title).toBe("Web of Life 3");
  });

  it("leaves the stats out when the release is unavailable", async () => {
    stubFetch(503);
    renderHome();
    await screen.findByRole("heading", { name: "Web of Life 3 (WoL3)" });
    expect(
      screen.queryByRole("region", { name: "Current release" }),
    ).not.toBeInTheDocument();
  });
});

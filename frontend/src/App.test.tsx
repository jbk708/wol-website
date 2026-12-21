import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("shows a nav link for each page", () => {
    renderAt("/");
    const nav = screen.getByRole("navigation");
    const links = [
      ["Home", "/"],
      ["Genomes", "/genomes"],
      ["Taxonomy", "/taxonomy"],
      ["Downloads", "/downloads"],
      ["Manuals", "/manuals"],
      ["About", "/about"],
      ["Admin", "/admin"],
    ];
    for (const [name, href] of links) {
      expect(within(nav).getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }
  });

  it("shows the page for a known route", () => {
    renderAt("/genomes");
    expect(
      screen.getByRole("heading", { name: "Genomes" }),
    ).toBeInTheDocument();
  });

  it("shows a 404 page for an unknown route", () => {
    renderAt("/no-such-page");
    expect(
      screen.getByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
  });

  it("shows the announcement banner on every page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url === "/api/announcement"
            ? new Response(
                JSON.stringify({
                  text: "Down on **Friday**.",
                  html: "Down on <strong>Friday</strong>.",
                }),
              )
            : new Response("{}", { status: 404 }),
        ),
      ),
    );
    renderAt("/downloads");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Down on Friday.",
    );
  });

  it("shows no banner without an announcement", () => {
    renderAt("/about");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

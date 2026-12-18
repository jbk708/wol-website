import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import App from "./App.tsx";

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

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
});

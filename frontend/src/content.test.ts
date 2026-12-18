import { afterEach, describe, expect, it, vi } from "vitest";

const page = {
  title: "About",
  description: "",
  html: "<h1>About</h1>",
  toc: [],
};

describe("takeInitialPage", () => {
  afterEach(() => {
    document.getElementById("initial-page")?.remove();
    vi.resetModules();
  });

  it("returns the page the server put into index.html for that path", async () => {
    const script = document.createElement("script");
    script.type = "application/json";
    script.id = "initial-page";
    script.textContent = JSON.stringify({ path: "about", page });
    document.head.append(script);
    const { takeInitialPage } = await import("./content.ts");
    expect(takeInitialPage("about")).toEqual(page);
    expect(takeInitialPage("home")).toBeNull();
  });

  it("returns null when index.html has no page", async () => {
    const { takeInitialPage } = await import("./content.ts");
    expect(takeInitialPage("about")).toBeNull();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Me } from "../admin.ts";
import Admin from "./Admin.tsx";

const admin: Me = {
  login_enabled: true,
  login: "jbk708",
  admin: true,
  csrf_token: "token-1",
};

const homeText = "---\ntitle: Home\n---\n\n# Home\n";

function respond(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(status === 204 ? null : JSON.stringify(body), { status }),
  );
}

function stubFetch(me: Me) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method) return respond(null, 204);
    if (url === "/api/admin/preview") return respond({ html: "" });
    const bodies: Record<string, unknown> = {
      "/api/auth/me": me,
      "/api/content": {
        pages: [{ path: "home", title: "Home", description: "", order: 0 }],
      },
      "/api/admin/pages/home": { path: "home", text: homeText },
      "/api/admin/history?path=home": {
        versions: [
          {
            version: "20261218T120000000000Z--sherlyn99",
            replaced_at: "2026-12-18T12:00:00+00:00",
            replaced_by: "sherlyn99",
          },
        ],
      },
      "/api/announcement": { text: "", html: "" },
      "/api/admin/release": {
        pinned: null,
        live: "wol3_rc4_ftp",
        releases: ["wol3_rc4_ftp"],
      },
      "/api/admin/release-status": {
        checked_at: "2026-12-18T06:00:00+00:00",
        error: null,
        releases: {
          wol3_rc4_ftp: {
            checked_at: "2026-12-18T06:00:00+00:00",
            version_txt: "version: 3.0.0-rc.4\n",
            rebuilt_at: "2026-12-01T06:00:00+00:00",
            failed_at: "2026-12-18T06:01:00+00:00",
            error: "HTTPStatusError: 500 Internal Server Error",
          },
        },
      },
    };
    return bodies[url] ? respond(bodies[url]) : respond({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderAdmin() {
  render(
    <MemoryRouter>
      <Admin />
    </MemoryRouter>,
  );
}

function writes(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method);
}

async function openHomePage() {
  await screen.findByRole("option", { name: "home: Home" });
  fireEvent.change(screen.getByLabelText("Page"), {
    target: { value: "home" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Admin", () => {
  it("offers GitHub sign-in when signed out", async () => {
    stubFetch({ ...admin, login: null, admin: false, csrf_token: null });
    renderAdmin();
    expect(
      await screen.findByRole("link", { name: "Sign in with GitHub" }),
    ).toHaveAttribute("href", "/api/auth/login");
  });

  it("says when sign-in is off", async () => {
    stubFetch({
      login_enabled: false,
      login: null,
      admin: false,
      csrf_token: null,
    });
    renderAdmin();
    expect(
      await screen.findByText(/Admin sign-in is off on this server/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Sign in/ })).toBeNull();
  });

  it("tells a signed-in user who is not an admin", async () => {
    stubFetch({ ...admin, login: "someone", admin: false });
    renderAdmin();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The GitHub user someone is not an admin.",
    );
    expect(screen.queryByRole("heading", { name: "Content pages" })).toBeNull();
  });

  it("edits a page and sends the CSRF token on save", async () => {
    const fetchMock = stubFetch(admin);
    renderAdmin();
    await openHomePage();
    const editor = await screen.findByLabelText("Markdown for home");
    expect(editor).toHaveValue(homeText);
    expect(await screen.findByText("sherlyn99")).toBeInTheDocument();

    fireEvent.change(editor, { target: { value: homeText + "\nMore.\n" } });
    fireEvent.click(screen.getByRole("button", { name: "Save page" }));
    expect(await screen.findByText("Saved home.")).toBeInTheDocument();

    const [url, init] = writes(fetchMock)[0];
    expect(url).toBe("/api/admin/pages/home");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("token-1");
    expect(JSON.parse(init?.body as string)).toEqual({
      text: homeText + "\nMore.\n",
    });
  });

  it("restores an older version", async () => {
    const fetchMock = stubFetch(admin);
    renderAdmin();
    await openHomePage();
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    expect(await screen.findByText(/Restored the version/)).toBeInTheDocument();
    const [url, init] = writes(fetchMock)[0];
    expect(url).toBe("/api/admin/history/restore");
    expect(JSON.parse(init?.body as string)).toEqual({
      path: "home",
      version: "20261218T120000000000Z--sherlyn99",
    });
  });

  it("pins a release", async () => {
    const fetchMock = stubFetch(admin);
    renderAdmin();
    expect(
      await screen.findByText("wol3_rc4_ftp", { selector: "strong" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Release"), {
      target: { value: "wol3_rc4_ftp" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save release" }));
    expect(await screen.findByText("Pinned wol3_rc4_ftp.")).toBeInTheDocument();
    await waitFor(() => expect(writes(fetchMock)).toHaveLength(1));
    const [url, init] = writes(fetchMock)[0];
    expect(url).toBe("/api/admin/release");
    expect(JSON.parse(init?.body as string)).toEqual({
      release: "wol3_rc4_ftp",
    });
  });

  it("shows the last release check and a failed rebuild", async () => {
    stubFetch(admin);
    renderAdmin();
    expect(await screen.findByText(/^Last check: /)).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /wol3_rc4_ftp/ });
    expect(row).toHaveTextContent("The rebuild failed");
    expect(row).toHaveTextContent("HTTPStatusError: 500");
    expect(row).toHaveTextContent(
      "The site still uses the data from the last rebuild.",
    );
  });

  it("saves the announcement banner", async () => {
    const fetchMock = stubFetch(admin);
    renderAdmin();
    fireEvent.change(await screen.findByLabelText("Banner text"), {
      target: { value: "Down on **Friday**." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save banner" }));
    expect(
      await screen.findByText(/Saved. Each page shows/),
    ).toBeInTheDocument();
    const [url, init] = writes(fetchMock)[0];
    expect(url).toBe("/api/admin/announcement");
    expect(JSON.parse(init?.body as string)).toEqual({
      text: "Down on **Friday**.",
    });
  });
});

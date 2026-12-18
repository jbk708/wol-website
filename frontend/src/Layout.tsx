import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router";
import type { Announcement } from "./admin.ts";
import { fetchJson } from "./api.ts";

const links = [
  { to: "/", label: "Home" },
  { to: "/genomes", label: "Genomes" },
  { to: "/taxonomy", label: "Taxonomy" },
  { to: "/downloads", label: "Downloads" },
  { to: "/manuals", label: "Manuals" },
  { to: "/about", label: "About" },
  { to: "/admin", label: "Admin" },
];

export default function Layout() {
  return (
    <>
      <header>
        <nav>
          {links.map(({ to, label }) => (
            <NavLink key={to} to={to} end={to === "/"}>
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <AnnouncementBanner />
      <main>
        <Outlet />
      </main>
      <footer>
        Web of Life 3 (WoL3). Data files are on the{" "}
        <a href="https://ftp.microbio.me/wol3">WoL3 FTP site</a>.
      </footer>
    </>
  );
}

function AnnouncementBanner() {
  const [html, setHtml] = useState("");

  useEffect(() => {
    // The banner is optional: if it cannot load, the page shows without it.
    fetchJson<Announcement>("/api/announcement")
      .then((data) => setHtml(data.html))
      .catch(() => setHtml(""));
  }, []);

  if (!html) {
    return null;
  }
  return (
    <div
      className="announcement"
      role="status"
      // The server renders this from admin text with raw HTML turned off.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

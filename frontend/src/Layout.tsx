import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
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
  const isHome = useLocation().pathname === "/";
  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M2 10h4M6 10V4M6 10v6M6 4h6M6 16h8M12 4V2M12 4v2M12 2h6M12 6h4" />
              </svg>
            </span>
            Web of Life 3
          </Link>
          <nav aria-label="Main" className="site-nav">
            {links.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === "/"}>
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <AnnouncementBanner />
      {/* The home page has a full-width hero, so it sets its own widths. */}
      <main className={isHome ? undefined : "container page"}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <span>Web of Life 3 (WoL3)</span>
          <span>
            Data files are on the{" "}
            <a href="https://ftp.microbio.me/wol3">WoL3 FTP site</a>. Earlier
            releases: <a href="https://biocore.github.io/wol/">WoL1 and WoL2</a>
            .
          </span>
        </div>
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
    <div className="container">
      <div
        className="announcement"
        role="status"
        // The server renders this from admin text with raw HTML turned off.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

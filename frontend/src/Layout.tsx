import { NavLink, Outlet } from "react-router";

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

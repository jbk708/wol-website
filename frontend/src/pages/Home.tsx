import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { fetchJson } from "../api.ts";
import type { Suggestion } from "../genomes.ts";
import { genomesPath } from "../taxonomy.ts";
import ContentPage from "./ContentPage.tsx";
import GenomeSearchBox from "./GenomeSearchBox.tsx";
import ReleaseBreakdown from "./ReleaseBreakdown.tsx";

type Release = {
  version: string;
  date: string;
  genome_count: number;
};

function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

function displayVersion(version: string): string {
  return version.split("-")[0];
}

const TASKS = [
  {
    to: "/genomes",
    title: "Search genomes",
    text: "Filter by taxon and assembly level. Download the results as TSV or CSV.",
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </>
    ),
  },
  {
    to: "/taxonomy",
    title: "Browse the taxonomy",
    text: "Go from domain to species. See the genome count at each rank.",
    icon: <path d="M3 12h5M8 12V5M8 12v7M8 5h6M8 19h9M14 5h7M17 19h4" />,
  },
  {
    to: "/downloads",
    title: "Download the data",
    text: "Get genomes, proteins, trees, and prebuilt databases from the FTP site.",
    icon: <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />,
  },
  {
    to: "/manuals",
    title: "Read the manuals",
    text: "Follow step-by-step guides for read alignment and genome search.",
    icon: (
      <>
        <path d="M5 4h10l4 4v12H5z" />
        <path d="M9 12h6M9 16h6" />
      </>
    ),
  },
];

export default function Home() {
  const [release, setRelease] = useState<Release | null>(null);

  useEffect(() => {
    // The page works without the release numbers, so a failed request just leaves them out.
    fetchJson<Release>("/api/release")
      .then(setRelease)
      .catch(() => setRelease(null));
  }, []);

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-inner">
          {release && (
            <p className="pill">
              Release {displayVersion(release.version)} · {release.date}
            </p>
          )}
          <h1 id="hero-title">Find any genome in the Web of Life</h1>
          <p className="hero-summary">
            {release
              ? `${formatCount(release.genome_count)} high-quality`
              : "High-quality"}{" "}
            bacterial and archaeal genomes, dereplicated at 99%{" "}
            <abbr title="average nucleotide identity">ANI</abbr>
          </p>
          <HomeSearch />
          <p className="hero-examples">
            Try <Link to="/genomes?q=Escherichia+coli">Escherichia coli</Link>,{" "}
            <Link to="/taxonomy/phylum/Bacillota">Bacillota</Link>, or{" "}
            <Link to="/genomes/G000005825">G000005825</Link>
          </p>
        </div>
      </section>
      <div className="container home-body">
        <ContentPage path="home" />
        <section className="release-overview" aria-labelledby="overview-title">
          <h2 id="overview-title">Overview of this release</h2>
          <ReleaseBreakdown />
        </section>
        <TaskCards />
      </div>
    </>
  );
}

function HomeSearch() {
  const navigate = useNavigate();

  function search(text: string) {
    const query = text.trim();
    navigate(
      query ? `/genomes?${new URLSearchParams({ q: query })}` : "/genomes",
    );
  }

  function choose(suggestion: Suggestion) {
    if (suggestion.kind === "genome") {
      navigate(`/genomes/${suggestion.value}`);
    } else if (suggestion.rank) {
      navigate(genomesPath({ rank: suggestion.rank, name: suggestion.value }));
    }
  }

  return <GenomeSearchBox value="" onSearch={search} onChoose={choose} />;
}

function TaskCards() {
  return (
    <ul className="task-cards">
      {TASKS.map((task) => (
        <li key={task.to}>
          <Link to={task.to} className="card task-card">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {task.icon}
            </svg>
            <h2>{task.title}</h2>
            <p>{task.text}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

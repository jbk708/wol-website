import { useEffect, useState } from "react";
import { fetchJson } from "../api.ts";
import ContentPage from "./ContentPage.tsx";

type Release = {
  version: string;
  release: string;
  date: string;
  genome_count: number;
  rank_counts: Record<string, number>;
};

const STATS: [string, (release: Release) => number][] = [
  ["Genomes", (release) => release.genome_count],
  ["Phyla", (release) => release.rank_counts.phylum],
  ["Genera", (release) => release.rank_counts.genus],
  ["Species", (release) => release.rank_counts.species],
];

export default function Home() {
  return (
    <>
      <ReleaseStats />
      <ContentPage path="home" />
    </>
  );
}

function ReleaseStats() {
  const [release, setRelease] = useState<Release | null>(null);

  useEffect(() => {
    // The stats only add to home.md, which already has the numbers, so a
    // failed request just leaves the strip out.
    fetchJson<Release>("/api/release")
      .then(setRelease)
      .catch(() => setRelease(null));
  }, []);

  if (!release) {
    return null;
  }
  return (
    <section className="release-stats" aria-label="Current release">
      <p>
        Release {release.version} (<code>{release.release}</code>,{" "}
        {release.date})
      </p>
      <dl>
        {STATS.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value(release).toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

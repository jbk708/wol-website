import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fetchJson } from "../api.ts";
import { capitalize, RANK_PLURALS, taxonPath } from "../taxonomy.ts";

type Counts = Record<string, number> & { total: number };

type Phylum = {
  name: string;
  domain: string;
  genome_count: number;
  genus_count: number;
  species_count: number;
};

type OtherPhyla = {
  domain: string;
  phylum_count: number;
  genome_count: number;
};

type ValueCount = { value: string | null; counts: Counts };

type Binned = {
  bins: { min: number | null; max: number | null; counts: Counts }[];
  no_value: Counts;
};

type Breakdown = {
  domains: string[];
  genome_counts: Counts;
  ranks: { rank: string; counts: Counts }[];
  top_phyla: Phylum[];
  other_phyla: OtherPhyla[];
  assembly_level: ValueCount[];
  source: ValueCount[];
  checkm2_completeness: Binned;
  checkm2_contamination: Binned;
  in_wol2: Counts;
};

type Part = { key: string; label: string; counts: Counts; color: string };

const RAMP = ["#0b4f4a", "#13766c", "#2a9c8f", "#6bbfb3"];
const NO_VALUE_COLOR = "#c4cad6";

const SOURCE_LABELS: Record<string, string> = {
  refseq: "RefSeq",
  genbank: "GenBank",
};

function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

function formatShare(count: number, total: number): string {
  return `${((100 * count) / total).toFixed(1)}%`;
}

function domainClass(domain: string): string {
  return `domain-${domain.toLowerCase()}`;
}

function binLabel(min: number | null, max: number | null): string {
  if (min === null) return `Below ${max}%`;
  if (max === null) return `${min}% or more`;
  return `${min}–${max}%`;
}

function binParts(binned: Binned, bestFirst: "low" | "high"): Part[] {
  const bins = bestFirst === "high" ? [...binned.bins].reverse() : binned.bins;
  return [
    ...bins.map((bin, index) => ({
      key: `${bin.min}-${bin.max}`,
      label: binLabel(bin.min, bin.max),
      counts: bin.counts,
      color: RAMP[index],
    })),
    {
      key: "none",
      label: "No CheckM2 value",
      counts: binned.no_value,
      color: NO_VALUE_COLOR,
    },
  ];
}

function valueParts(
  values: ValueCount[],
  label: (value: string) => string,
  missing: string,
): Part[] {
  return values.map(({ value, counts }, index) => ({
    key: value ?? "none",
    label: value === null ? missing : label(value),
    counts,
    color: value === null ? NO_VALUE_COLOR : RAMP[index],
  }));
}

export default function ReleaseBreakdown() {
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchJson<Breakdown>("/api/release/breakdown")
      .then(setBreakdown)
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <p className="help">The release breakdown is not available right now.</p>
    );
  }
  if (!breakdown) {
    return (
      <p className="help" role="status">
        Loading the release breakdown…
      </p>
    );
  }
  const total = breakdown.genome_counts.total;
  return (
    <>
      <div className="breakdown-top">
        <div>
          <RankTable breakdown={breakdown} />
          <p className="help">
            {formatCount(breakdown.in_wol2.total)} genomes (
            {formatShare(breakdown.in_wol2.total, total)}) are also in WoL2 (Web
            of Life version 2).
          </p>
        </div>
        <TopPhyla breakdown={breakdown} />
      </div>
      <ul className="breakdown-cards">
        <PartCard
          title="Assembly level"
          definition="How finished the assembly is: from Complete Genome (each chromosome is one gap-free sequence) to Contig (many separate pieces)."
          parts={valueParts(
            breakdown.assembly_level,
            (value) => value,
            "No level",
          )}
          total={total}
        />
        <PartCard
          title="Source"
          definition="The NCBI (National Center for Biotechnology Information) database of the assembly. RefSeq is a curated subset of GenBank."
          parts={valueParts(
            breakdown.source,
            (value) => SOURCE_LABELS[value] ?? value,
            "No source",
          )}
          total={total}
        />
        <PartCard
          title="CheckM2 completeness"
          definition="CheckM2 (a genome quality tool) estimates how much of the genome is present. Higher is better."
          parts={binParts(breakdown.checkm2_completeness, "high")}
          total={total}
        />
        <PartCard
          title="CheckM2 contamination"
          definition="CheckM2 estimates how much of the sequence comes from other organisms. Lower is better."
          parts={binParts(breakdown.checkm2_contamination, "low")}
          total={total}
        />
      </ul>
    </>
  );
}

function RankTable({ breakdown }: { breakdown: Breakdown }) {
  const rows = [
    { label: "Genomes", counts: breakdown.genome_counts },
    ...breakdown.ranks.map(({ rank, counts }) => ({
      label: capitalize(RANK_PLURALS[rank]),
      counts,
    })),
  ];
  return (
    <table className="rank-table">
      <caption>Genomes and taxa per domain</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Count</span>
          </th>
          {breakdown.domains.map((domain) => (
            <th key={domain} scope="col">
              {domain}
            </th>
          ))}
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, counts }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {[...breakdown.domains, "total"].map((key) => (
              <td key={key} className="num">
                {formatCount(counts[key])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TopPhyla({ breakdown }: { breakdown: Breakdown }) {
  const max = Math.max(
    ...breakdown.top_phyla.map((phylum) => phylum.genome_count),
    ...breakdown.other_phyla.map((other) => other.genome_count),
  );
  const width = (count: number) => `${(100 * count) / max}%`;
  return (
    <div className="card top-phyla">
      <h3 id="top-phyla-title">Largest phyla by genome count</h3>
      <ul className="domain-legend" aria-label="Colors">
        {breakdown.domains.map((domain) => (
          <li key={domain}>
            <span className={`swatch ${domainClass(domain)}`} />
            {domain}
          </li>
        ))}
      </ul>
      <ol className="phylum-bars" aria-labelledby="top-phyla-title">
        {breakdown.top_phyla.map((phylum) => {
          const text = `${phylum.name} (${phylum.domain}): ${formatCount(phylum.genome_count)} genomes, ${formatCount(phylum.genus_count)} genera, ${formatCount(phylum.species_count)} species`;
          return (
            <li key={phylum.name}>
              <Link
                to={taxonPath({ rank: "phylum", name: phylum.name })}
                aria-label={text}
                title={text}
              >
                <span className="phylum-name">{phylum.name}</span>
                <span className="phylum-track">
                  <span
                    className={domainClass(phylum.domain)}
                    style={{ width: width(phylum.genome_count) }}
                  />
                </span>
                <span className="num">{formatCount(phylum.genome_count)}</span>
              </Link>
            </li>
          );
        })}
        {breakdown.other_phyla.map((other) => {
          const name = `${other.phylum_count} other ${other.domain} phyla`;
          const text = `${name}: ${formatCount(other.genome_count)} genomes`;
          return (
            <li key={other.domain} className="phylum-other">
              <Link
                to={taxonPath({ rank: "domain", name: other.domain })}
                aria-label={text}
                title={text}
              >
                <span className="phylum-name">{name}</span>
                <span className="phylum-track">
                  <span
                    className={domainClass(other.domain)}
                    style={{ width: width(other.genome_count) }}
                  />
                </span>
                <span className="num">{formatCount(other.genome_count)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function PartCard({
  title,
  definition,
  parts,
  total,
}: {
  title: string;
  definition: string;
  parts: Part[];
  total: number;
}) {
  const shown = parts.filter((part) => part.counts.total > 0);
  return (
    <li className="card part-card">
      <h3>{title}</h3>
      <p className="help">{definition}</p>
      <div className="part-bar" aria-hidden="true">
        {shown.map((part) => (
          <span
            key={part.key}
            style={{
              width: `${(100 * part.counts.total) / total}%`,
              background: part.color,
            }}
          />
        ))}
      </div>
      <ul className="part-list">
        {shown.map((part) => {
          const byDomain = Object.entries(part.counts)
            .filter(([key]) => key !== "total")
            .map(([domain, count]) => `${domain} ${formatCount(count)}`)
            .join(", ");
          return (
            <li key={part.key} title={byDomain}>
              <span className="swatch" style={{ background: part.color }} />
              <span className="part-label">{part.label}</span>
              <span className="num">{formatCount(part.counts.total)}</span>
              <span className="num part-share">
                {formatShare(part.counts.total, total)}
              </span>
              <span className="visually-hidden">({byDomain})</span>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

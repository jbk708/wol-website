import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fetchJson } from "../api.ts";
import { capitalize, RANK_PLURALS, taxonPath } from "../taxonomy.ts";

type Phylum = {
  name: string;
  genome_count: number;
  genus_count: number;
  species_count: number;
};

type ValueCount = { value: string | null; count: number };

type Binned = {
  bins: { min: number | null; max: number | null; count: number }[];
  no_value: number;
};

type Breakdown = {
  genome_count: number;
  ranks: { rank: string; count: number }[];
  top_phyla: Phylum[];
  other_phyla: { phylum_count: number; genome_count: number };
  assembly_level: ValueCount[];
  source: ValueCount[];
  checkm2_completeness: Binned;
  checkm2_contamination: Binned;
};

type Part = { key: string; label: string; count: number; color: string };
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
      count: bin.count,
      color: RAMP[index],
    })),
    {
      key: "none",
      label: "No CheckM2 value",
      count: binned.no_value,
      color: NO_VALUE_COLOR,
    },
  ];
}

function valueParts(
  values: ValueCount[],
  label: (value: string) => string,
  missing: string,
): Part[] {
  return values.map(({ value, count }, index) => ({
    key: value ?? "none",
    label: value === null ? missing : label(value),
    count,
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
  const total = breakdown.genome_count;
  return (
    <>
      <div className="breakdown-top">
        <RankTable breakdown={breakdown} />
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
    { label: "Genomes", count: breakdown.genome_count },
    ...breakdown.ranks.map(({ rank, count }) => ({
      label: capitalize(RANK_PLURALS[rank]),
      count,
    })),
  ];
  return (
    <div className="card breakdown-panel">
      <h3 id="rank-table-title">Genomes and taxa</h3>
      <table className="rank-table" aria-labelledby="rank-table-title">
        <tbody>
          {rows.map(({ label, count }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="num">{formatCount(count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopPhyla({ breakdown }: { breakdown: Breakdown }) {
  const other = breakdown.other_phyla;
  const max = Math.max(
    ...breakdown.top_phyla.map((phylum) => phylum.genome_count),
    other.genome_count,
  );
  const width = (count: number) => `${(100 * count) / max}%`;
  return (
    <div className="card breakdown-panel">
      <h3 id="top-phyla-title">Largest phyla by genome count</h3>
      <ol className="phylum-bars" aria-labelledby="top-phyla-title">
        {breakdown.top_phyla.map((phylum) => {
          const text = `${phylum.name}: ${formatCount(phylum.genome_count)} genomes, ${formatCount(phylum.genus_count)} genera, ${formatCount(phylum.species_count)} species`;
          return (
            <li key={phylum.name}>
              <Link
                to={taxonPath({ rank: "phylum", name: phylum.name })}
                aria-label={text}
                title={text}
                className="phylum-row"
              >
                <span className="phylum-name">{phylum.name}</span>
                <span className="phylum-track">
                  <span style={{ width: width(phylum.genome_count) }} />
                </span>
                <span className="num">{formatCount(phylum.genome_count)}</span>
              </Link>
            </li>
          );
        })}
        {other.phylum_count > 0 && (
          <li
            className="phylum-row phylum-other"
            title={`${other.phylum_count} other phyla`}
          >
            <span className="phylum-name">
              Other phyla
              <span className="visually-hidden">
                {" "}
                ({other.phylum_count} phyla)
              </span>
            </span>
            <span className="phylum-track">
              <span style={{ width: width(other.genome_count) }} />
            </span>
            <span className="num">{formatCount(other.genome_count)}</span>
          </li>
        )}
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
  const shown = parts.filter((part) => part.count > 0);
  return (
    <li className="card part-card">
      <h3>{title}</h3>
      <p className="help">{definition}</p>
      <div className="part-bar" aria-hidden="true">
        {shown.map((part) => (
          <span
            key={part.key}
            style={{
              width: `${(100 * part.count) / total}%`,
              background: part.color,
            }}
          />
        ))}
      </div>
      <ul className="part-list">
        {shown.map((part) => (
          <li key={part.key}>
            <span className="swatch" style={{ background: part.color }} />
            <span className="part-label">{part.label}</span>
            <span className="num">{formatCount(part.count)}</span>
            <span className="num part-share">
              {formatShare(part.count, total)}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

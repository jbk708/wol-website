import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import {
  type Child,
  type Domains,
  type Taxon,
  RANK_PLURALS,
  capitalize,
  genomesPath,
  nextRank,
  taxonApiUrl,
  taxonPath,
} from "../taxonomy.ts";

interface Result {
  url: string;
  data?: Domains | Taxon;
  error?: string;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

function countBar(percent: number) {
  return {
    background: `linear-gradient(to right, var(--bar) ${percent}%, transparent ${percent}%)`,
  };
}

export default function Taxonomy() {
  const { rank, name } = useParams();
  const url = taxonApiUrl(rank && name ? { rank, name } : null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let current = true;
    fetchJson<Domains | Taxon>(url)
      .then((data) => current && setResult({ url, data }))
      .catch((e: Error) => current && setResult({ url, error: e.message }));
    return () => {
      current = false;
    };
  }, [url]);

  if (result?.url !== url) {
    return <h1>{name ?? "Taxonomy"}</h1>;
  }
  const { data, error } = result;
  if (!data) {
    return (
      <>
        <h1>{name ?? "Taxonomy"}</h1>
        <p role="alert">Could not load the taxon: {error}</p>
      </>
    );
  }
  return "rank" in data ? (
    <TaxonPage taxon={data} />
  ) : (
    <DomainsPage domains={data} />
  );
}

function DomainsPage({ domains }: { domains: Domains }) {
  return (
    <>
      <h1>Taxonomy</h1>
      <p>
        Browse the {formatCount(domains.genome_count)} WoL3 genomes by taxonomy.
        Select a name to see the taxa inside it.
      </p>
      <h2>How the taxonomy works</h2>
      <p>
        Each genome has a name at 7 ranks. From broad to narrow, the ranks are:
        domain, phylum, class, order, family, genus, and species. Each taxon
        holds the taxa of the next rank.
      </p>
      <p>
        The names come from the file <code>taxonomy/taxonomy.txt</code> in each
        release on the <a href="https://ftp.microbio.me/wol3/">WoL3 FTP site</a>
        . The release <code>README.md</code> calls this a phylogeny-guided
        lineage. It uses GTDB-style names. GTDB is the Genome Taxonomy Database.
      </p>
      <p>
        Some genomes have no name at a rank. Each page shows how many. A few
        names appear under more than one parent. Their page shows the parent
        with the most genomes.
      </p>
      <ChildTable childRank="domain" items={domains.children} />
    </>
  );
}

function TaxonPage({ taxon }: { taxon: Taxon }) {
  return (
    <>
      <Breadcrumbs taxon={taxon} />
      <h1>{taxon.name}</h1>
      <p>
        {capitalize(taxon.rank)} with {formatCount(taxon.genome_count)} genomes.{" "}
        <Link className="button" to={genomesPath(taxon)}>
          Show these {formatCount(taxon.genome_count)} genomes
        </Link>
      </p>
      {taxon.next_rank && (
        <>
          <h2>{capitalize(RANK_PLURALS[taxon.next_rank])}</h2>
          {taxon.unclassified_count > 0 && (
            <p>
              {formatCount(taxon.unclassified_count)} genomes have no{" "}
              {taxon.next_rank} name.
            </p>
          )}
          <ChildTable childRank={taxon.next_rank} items={taxon.children} />
        </>
      )}
      {taxon.representatives && (
        <Representatives representatives={taxon.representatives} />
      )}
    </>
  );
}

function Breadcrumbs({ taxon }: { taxon: Taxon }) {
  return (
    <nav aria-label="Lineage">
      <ol className="chips">
        <li>
          <Link className="chip" to="/taxonomy">
            All
          </Link>
        </li>
        {taxon.lineage.map((parent) => (
          <li key={parent.rank}>
            <Link className="chip" to={taxonPath(parent)} title={parent.rank}>
              {parent.name}
            </Link>
          </li>
        ))}
        <li>
          <span className="chip chip-current" aria-current="page">
            {taxon.name}
          </span>
        </li>
      </ol>
    </nav>
  );
}

function ChildTable({
  childRank,
  items,
}: {
  childRank: string;
  items: Child[];
}) {
  const largest = Math.max(1, ...items.map((item) => item.genome_count));
  const grandchildRank = nextRank(childRank);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{capitalize(childRank)}</th>
            <th>Genomes</th>
            {grandchildRank && (
              <th>{capitalize(RANK_PLURALS[grandchildRank])}</th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.name}>
              <td>
                <Link to={taxonPath(item)}>{item.name}</Link>
              </td>
              <td
                className="count num"
                style={countBar((100 * item.genome_count) / largest)}
              >
                {formatCount(item.genome_count)}
              </td>
              {grandchildRank && (
                <td className="num">{formatCount(item.child_count ?? 0)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Representatives({
  representatives,
}: {
  representatives: NonNullable<Taxon["representatives"]>;
}) {
  return (
    <>
      <h2>Representative genomes</h2>
      {representatives.n_wol3_99ani_representatives !== null && (
        <p>
          This species has{" "}
          {formatCount(representatives.n_wol3_99ani_representatives)}{" "}
          representative genomes at 99% ANI (average nucleotide identity).
        </p>
      )}
      <p>
        These are the genomes with the highest CheckM2 quality score. CheckM2
        estimates genome completeness and contamination.
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Genome</th>
              <th>Organism</th>
              <th>Assembly level</th>
              <th>Completeness (%)</th>
              <th>Contamination (%)</th>
              <th>Quality score</th>
            </tr>
          </thead>
          <tbody>
            {representatives.genomes.map((genome) => (
              <tr key={genome.genome_id}>
                <td className="num">
                  <Link to={`/genomes/${genome.genome_id}`}>
                    {genome.genome_id}
                  </Link>
                </td>
                <td>{genome.organism_name}</td>
                <td>{genome.assembly_level}</td>
                <td className="num">{genome.checkm2_completeness}</td>
                <td className="num">{genome.checkm2_contamination}</td>
                <td className="num">{genome.checkm2_quality_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

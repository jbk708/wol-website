import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { HttpError, fetchJson } from "../api.ts";
import { genomesPath, taxonPath } from "../taxonomy.ts";
import useDocumentTitle from "../useDocumentTitle.ts";
import {
  COLUMN_LABELS,
  type Genome,
  type GenomeDetail as Detail,
  formatValue,
} from "../genomes.ts";

const GROUPS = [
  {
    title: "Identity",
    columns: [
      "genome_id",
      "assembly_accession",
      "organism_name",
      "infraspecific_name",
      "isolate",
      "taxid",
      "species_taxid",
      "bioproject",
      "biosample",
      "wgs_master",
    ],
  },
  {
    title: "Assembly",
    columns: [
      "assembly_level",
      "source",
      "refseq_category",
      "asm_name",
      "asm_submitter",
      "seq_rel_date",
      "assembly_type",
      "release_type",
      "genome_rep",
      "relation_to_type_material",
      "excluded_from_refseq",
      "group",
      "in_wol2",
      "genome_length",
      "genome_size_ungapped",
      "gc_percent",
      "contig_count",
      "scaffold_count",
      "replicon_count",
    ],
  },
  {
    title: "Quality",
    help: "Completeness, contamination and quality score come from CheckM2, a tool that estimates genome quality. Completeness is the percent of expected genes that the genome has. Contamination is the percent of extra genes that likely come from other organisms. FCS (Foreign Contamination Screen) is an NCBI tool that finds DNA from other organisms. ANI (average nucleotide identity) is the percent of matching bases between two genomes. WoL3 is dereplicated at 99% ANI: genomes that share 99% ANI or more are reduced to one genome, the representative. So every WoL3 genome is a 99% ANI representative. “99% ANI genomes in species” is the number of these representatives in this genome's species.",
    columns: [
      "checkm2_completeness",
      "checkm2_contamination",
      "checkm2_quality_score",
      "fcs_fraction_contaminated",
      "ani_taxonomy_check_status",
      "n_wol3_99ani_representatives",
    ],
  },
  {
    title: "Gene counts",
    help: "rRNA means ribosomal RNA.",
    columns: [
      "total_gene_count",
      "protein_coding_gene_count",
      "non_coding_gene_count",
      "marker_gene_cts",
      "rrna_5s_count",
      "rrna_16s_count",
      "rrna_23s_count",
      "annotation_provider",
      "annotation_name",
      "annotation_date",
    ],
  },
];

const METRICS = [
  { column: "checkm2_completeness", label: "Completeness", unit: "%" },
  { column: "checkm2_contamination", label: "Contamination", unit: "%" },
  { column: "genome_length", label: "Length", unit: " bp" },
  { column: "assembly_level", label: "Assembly level", unit: "" },
];

type State = { id: string; detail?: Detail; status?: number; error?: string };

export default function GenomeDetail() {
  const { id = "" } = useParams();
  const [state, setState] = useState<State>();
  useDocumentTitle(id);

  useEffect(() => {
    let current = true;
    fetchJson<Detail>(`/api/genomes/${encodeURIComponent(id)}`)
      .then((detail) => current && setState({ id, detail }))
      .catch(
        (e: Error) =>
          current &&
          setState({
            id,
            status: e instanceof HttpError ? e.status : undefined,
            error: e.message,
          }),
      );
    return () => {
      current = false;
    };
  }, [id]);

  if (state?.id !== id) {
    return <p aria-live="polite">Loading genome {id}…</p>;
  }
  if (state.status === 404 || state.status === 422) {
    return (
      <>
        <h1>Genome not found</h1>
        <p>
          WoL3 has no genome with the ID {id}. A genome ID is G and 9 digits,
          for example G000005825.
        </p>
        <p>
          <Link to="/genomes">Search the genomes</Link>
        </p>
      </>
    );
  }
  if (!state.detail) {
    return <p role="alert">Could not load the genome: {state.error}</p>;
  }
  const { genome, lineage, links } = state.detail;
  return (
    <>
      <p className="back-link">
        <Link to="/genomes">Genomes</Link>
      </p>
      <div className="genome-title">
        <h1>
          <span className="genome-id">{genome.genome_id}</span>{" "}
          {genome.organism_name}
        </h1>
        <a className="button" href={links.ncbi_assembly}>
          View {genome.assembly_accession} at NCBI
        </a>
      </div>
      <nav aria-label="Lineage">
        <ol className="chips lineage">
          {lineage.map(({ rank, name }) => (
            <li key={rank}>
              <div className="lineage-step">
                <span className="lineage-rank">{COLUMN_LABELS[rank]}</span>
                {name ? (
                  <span className="chip-group">
                    <Link className="chip" to={taxonPath({ rank, name })}>
                      {name}
                    </Link>
                    <Link
                      className="chip chip-icon"
                      to={genomesPath({ rank, name })}
                      aria-label={`Search genomes in ${name}`}
                      title={`Search genomes in ${name}`}
                    >
                      <SearchIcon />
                    </Link>
                  </span>
                ) : (
                  <span className="chip chip-empty">none</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </nav>
      <p className="help">
        Select a taxon name to see its page in the taxonomy browser. Select the
        search icon next to a name to search all genomes in that taxon.
      </p>
      <dl className="metric-tiles">
        {METRICS.map(({ column, label, unit }) => {
          const value = formatValue(column, genome[column]);
          return (
            <div key={column}>
              <dt>{label}</dt>
              <dd>{value ? value + unit : "No value"}</dd>
            </div>
          );
        })}
      </dl>
      <p className="help">
        To learn what each field means, read{" "}
        <Link to="/manuals/metadata-columns">Genome metadata columns</Link>.
      </p>
      <div className="detail-groups">
        {GROUPS.map((group) => (
          <section
            key={group.title}
            className="card"
            aria-labelledby={`group-${group.title}`}
          >
            <h2 id={`group-${group.title}`}>{group.title}</h2>
            {group.help && <p className="help">{group.help}</p>}
            <FieldList genome={genome} columns={group.columns} />
          </section>
        ))}
        <section className="card" aria-labelledby="release-files">
          <h2 id="release-files">Release files</h2>
          <p>
            These files on the WoL3 FTP site have data for all genomes. Search
            them for the ID {genome.genome_id} or for the species name.
          </p>
          <ul>
            {links.release_files.map((file) => (
              <li key={file.url}>
                <a href={file.url}>{file.name}</a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function SearchIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

function FieldList({ genome, columns }: { genome: Genome; columns: string[] }) {
  return (
    <dl className="fields">
      {columns.map((name) => (
        <div key={name}>
          <dt>{COLUMN_LABELS[name]}</dt>
          <dd>{formatValue(name, genome[name]) || "No value"}</dd>
        </div>
      ))}
    </dl>
  );
}

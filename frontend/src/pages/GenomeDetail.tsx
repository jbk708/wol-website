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
      "version_status",
      "gbrs_paired_asm",
      "paired_asm_comp",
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
    help: "CheckM2 is a tool that estimates genome quality. Completeness is the percent of expected genes that the genome has. Contamination is the percent of extra genes that likely come from other organisms. FCS (Foreign Contamination Screen) is an NCBI tool that finds DNA from other organisms. ANI (average nucleotide identity) is the percent of matching bases between two genomes.",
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
      "pubmed_id",
    ],
  },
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
      <p>
        <Link to="/genomes">Genomes</Link>
      </p>
      <h1>
        {genome.genome_id}: {genome.organism_name}
      </h1>
      <nav aria-label="Lineage" className="lineage">
        <ol>
          {lineage.map(({ rank, name }) => (
            <li key={rank}>
              {COLUMN_LABELS[rank]}:{" "}
              {name ? (
                <>
                  <Link to={taxonPath({ rank, name })}>{name}</Link> (
                  <Link
                    to={genomesPath({ rank, name })}
                    aria-label={`Search genomes in ${name}`}
                  >
                    genomes
                  </Link>
                  )
                </>
              ) : (
                "none"
              )}
            </li>
          ))}
        </ol>
      </nav>
      <p className="help">
        Select a taxon name to see its page in the taxonomy browser. Select
        "genomes" to search all genomes in that taxon.
      </p>
      <ul>
        <li>
          <a href={links.ncbi_assembly}>
            View {genome.assembly_accession} at NCBI
          </a>
        </li>
      </ul>
      {GROUPS.map((group) => (
        <section key={group.title} aria-labelledby={`group-${group.title}`}>
          <h2 id={`group-${group.title}`}>{group.title}</h2>
          {group.help && <p className="help">{group.help}</p>}
          <FieldList genome={genome} columns={group.columns} />
        </section>
      ))}
      <section aria-labelledby="release-files">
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
    </>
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

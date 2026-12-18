export type Genome = Record<string, string | number | boolean | null>;

export type SearchResult = {
  total: number;
  page: number;
  page_size: number;
  rows: Genome[];
};

export type FacetValue = { value: string | boolean; count: number };
export type Facets = Record<string, FacetValue[]>;

export type Suggestion = {
  kind: "genome" | "taxon";
  value: string;
  rank: string | null;
  genome_count: number | null;
};

export type GenomeDetail = {
  genome: Genome;
  lineage: { rank: string; name: string | null }[];
  links: {
    ncbi_assembly: string;
    release_files: { name: string; url: string }[];
  };
};

export const RANKS = [
  "domain",
  "phylum",
  "class",
  "order",
  "family",
  "genus",
  "species",
];

export const CATEGORY_FACETS = ["assembly_level", "source", "refseq_category"];

export const RANGE_FILTERS = [
  "checkm2_completeness",
  "checkm2_contamination",
  "genome_length",
  "gc_percent",
  "contig_count",
];

export const PAGE_SIZE = 50;

export const DEFAULT_COLUMNS = [
  "genome_id",
  "organism_name",
  "species",
  "assembly_level",
  "checkm2_completeness",
  "checkm2_contamination",
  "genome_length",
];

export const COLUMN_LABELS: Record<string, string> = {
  genome_id: "Genome ID",
  assembly_accession: "Assembly accession",
  bioproject: "BioProject",
  biosample: "BioSample",
  wgs_master: "WGS master",
  refseq_category: "RefSeq category",
  taxid: "NCBI taxonomy ID",
  species_taxid: "NCBI species taxonomy ID",
  organism_name: "Organism name",
  infraspecific_name: "Strain or variety",
  isolate: "Isolate",
  version_status: "Version status",
  assembly_level: "Assembly level",
  release_type: "Release type",
  genome_rep: "Genome representation",
  seq_rel_date: "Release date",
  asm_name: "Assembly name",
  asm_submitter: "Submitter",
  gbrs_paired_asm: "Paired assembly",
  paired_asm_comp: "Paired assembly comparison",
  ftp_path: "NCBI FTP path",
  excluded_from_refseq: "Excluded from RefSeq",
  relation_to_type_material: "Relation to type material",
  asm_not_live_date: "Assembly not live date",
  assembly_type: "Assembly type",
  group: "Group",
  genome_size_ungapped: "Genome size without gaps (bp)",
  gc_percent: "GC (%)",
  replicon_count: "Replicons",
  scaffold_count: "Scaffolds",
  contig_count: "Contigs",
  annotation_provider: "Annotation provider",
  annotation_name: "Annotation name",
  annotation_date: "Annotation date",
  total_gene_count: "Genes",
  protein_coding_gene_count: "Protein-coding genes",
  non_coding_gene_count: "Non-coding genes",
  pubmed_id: "PubMed ID",
  checkm2_completeness: "CheckM2 completeness (%)",
  checkm2_contamination: "CheckM2 contamination (%)",
  checkm2_quality_score: "CheckM2 quality score",
  source: "Source",
  ani_taxonomy_check_status: "ANI taxonomy check",
  fcs_fraction_contaminated: "FCS fraction contaminated",
  marker_gene_cts: "Marker genes",
  rrna_5s_count: "5S rRNA genes",
  rrna_16s_count: "16S rRNA genes",
  rrna_23s_count: "23S rRNA genes",
  in_wol2: "In WoL2",
  genome_length: "Genome length (bp)",
  lineage: "Lineage",
  domain: "Domain",
  phylum: "Phylum",
  class: "Class",
  order: "Order",
  family: "Family",
  genus: "Genus",
  species: "Species",
  n_wol3_99ani_representatives: "99% ANI representatives in species",
};

export const ALL_COLUMNS = Object.keys(COLUMN_LABELS);

const FILTER_KEYS = [
  "q",
  ...RANKS,
  ...CATEGORY_FACETS,
  "in_wol2",
  ...RANGE_FILTERS.flatMap((name) => [`min_${name}`, `max_${name}`]),
];

export function filterParams(params: URLSearchParams): URLSearchParams {
  const filters = new URLSearchParams();
  for (const [key, value] of params) {
    if (FILTER_KEYS.includes(key) && value !== "") filters.append(key, value);
  }
  return filters;
}

export function readColumns(params: URLSearchParams): string[] {
  const columns = params
    .getAll("columns")
    .filter((name) => ALL_COLUMNS.includes(name));
  return columns.length > 0 ? columns : DEFAULT_COLUMNS;
}

export function readPage(params: URLSearchParams): number {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function sortedFilterParams(params: URLSearchParams): URLSearchParams {
  const query = filterParams(params);
  for (const key of ["sort", "direction"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  return query;
}

export function searchQuery(params: URLSearchParams): string {
  const query = sortedFilterParams(params);
  query.set("page", String(readPage(params)));
  query.set("page_size", String(PAGE_SIZE));
  for (const column of readColumns(params)) query.append("columns", column);
  return query.toString();
}

export function exportUrl(params: URLSearchParams, format: string): string {
  const query = sortedFilterParams(params);
  query.set("format", format);
  return `/api/genomes/export?${query}`;
}

export function withChanges(
  params: URLSearchParams,
  changes: Record<string, string | string[] | null>,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    next.delete(key);
    for (const item of [value ?? []].flat()) {
      if (item !== "") next.append(key, item);
    }
  }
  if (!("page" in changes)) next.delete("page");
  return next;
}

const ID_COLUMNS = ["taxid", "species_taxid"];

export function formatValue(
  column: string,
  value: string | number | boolean | null,
): string {
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number" && !ID_COLUMNS.includes(column)) {
    return value.toLocaleString("en-US");
  }
  return String(value);
}

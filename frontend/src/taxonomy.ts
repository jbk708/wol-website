export const RANK_PLURALS: Record<string, string> = {
  domain: "domains",
  phylum: "phyla",
  class: "classes",
  order: "orders",
  family: "families",
  genus: "genera",
  species: "species",
};

const RANKS = Object.keys(RANK_PLURALS);

export function nextRank(rank: string): string | undefined {
  return RANKS[RANKS.indexOf(rank) + 1];
}

export interface TaxonRef {
  rank: string;
  name: string;
}

export interface Child extends TaxonRef {
  genome_count: number;
  child_count: number | null;
}

export interface RepresentativeGenome {
  genome_id: string;
  assembly_accession: string;
  organism_name: string;
  assembly_level: string;
  genome_length: number;
  checkm2_completeness: number | null;
  checkm2_contamination: number | null;
  checkm2_quality_score: number | null;
}

export interface Taxon extends TaxonRef {
  lineage: TaxonRef[];
  genome_count: number;
  next_rank: string | null;
  children: Child[];
  unclassified_count: number;
  representatives: {
    n_wol3_99ani_representatives: number | null;
    genomes: RepresentativeGenome[];
  } | null;
}

export interface Domains {
  genome_count: number;
  children: Child[];
}

export function taxonPath({ rank, name }: TaxonRef): string {
  return `/taxonomy/${rank}/${encodeURIComponent(name)}`;
}

export function taxonApiUrl(taxon: TaxonRef | null): string {
  return taxon ? `/api${taxonPath(taxon)}` : "/api/taxonomy";
}

export function genomesPath({ rank, name }: TaxonRef): string {
  return `/genomes?${new URLSearchParams({ [rank]: name })}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

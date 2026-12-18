export type FileEntry = {
  path: string;
  is_dir: boolean;
  size_bytes: number;
  modified: string;
  file_count: number;
  summarized: boolean;
};

export type FileListing = {
  release: string;
  base_url: string;
  crawled_at: string;
  max_listed_entries: number;
  entries: FileEntry[];
};

export type Section = {
  dir: string;
  title: string;
  description: string;
};

export const SECTIONS: Section[] = [
  {
    dir: "genomes",
    title: "Genomes",
    description:
      "DNA sequences of all genomes in one FASTA file (a text format for sequences). The file is compressed with xz. genome_list.txt lists the genome IDs, one per line.",
  },
  {
    dir: "proteins",
    title: "Proteins",
    description:
      "Predicted protein sequences of all genomes. An ORF (open reading frame) is a part of a genome that codes for a protein. all.faa.xz has the protein sequence of each ORF. coords.txt.xz gives the position of each ORF in its genome.",
  },
  {
    dir: "metadata",
    title: "Metadata",
    description:
      "Facts about each genome. metadata.txt is a tab-separated table with a header and one row per genome. It has assembly details, genome size, GC content, and quality scores from CheckM2 (a tool that estimates genome completeness and contamination). genome_length.txt gives the length of each genome in base pairs.",
  },
  {
    dir: "taxonomy",
    title: "Taxonomy",
    description:
      "taxonomy.txt gives the lineage of each genome, from domain to species. The names follow GTDB (Genome Taxonomy Database) style. The file has two columns and no header.",
  },
  {
    dir: "phylogeny",
    title: "Phylogeny",
    description:
      "The tree of all genomes in Newick format (a text format for trees). The three .nwk files have the same tips. tree.nwk has branch lengths only. Use it for UniFrac and Faith's PD (phylogenetic diversity). tree_branch_support.nwk labels the inner nodes with support values. tree_decorated_branchonly.nwk labels the inner nodes with taxon names.",
  },
  {
    dir: "function",
    title: "Function",
    description:
      "Functional annotations of the ORFs in proteins/all.faa.xz. There is one folder per system: KEGG, GO (Gene Ontology), eggNOG, Pfam, CAZy, UniRef, and EC (Enzyme Commission numbers). Most .map files are tables with two columns. Read function/README.md for details.",
  },
  {
    dir: "databases",
    title: "Databases",
    description:
      "Prebuilt indexes for read alignment and genome search. An index is a file that a tool builds from the genomes so it can search them fast. Download the index for your tool. You do not need to build it. The Bowtie2 index and the sharded Minimap2 index are split into 1,000 buckets (parts). manifests/ lists the bucket of each genome.",
  },
];

const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = unit > 0 && value < 10 ? 1 : 0;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

export function entryUrl(baseUrl: string, entry: FileEntry): string {
  const encoded = entry.path.split("/").map(encodeURIComponent).join("/");
  return baseUrl + encoded + (entry.is_dir ? "/" : "");
}

export function sectionsFor(listing: FileListing): Section[] {
  const topDirs = listing.entries
    .filter((e) => e.is_dir && !e.path.includes("/"))
    .map((e) => e.path);
  const known = SECTIONS.filter((s) => topDirs.includes(s.dir));
  const unknown = topDirs
    .filter((dir) => !SECTIONS.some((s) => s.dir === dir))
    .map((dir) => ({ dir, title: dir, description: "" }));
  return [...known, ...unknown];
}

export function findEntry(
  listing: FileListing,
  path: string,
): FileEntry | undefined {
  return listing.entries.find((e) => e.path === path);
}

// Plain directories are implied by the file paths, so only files and summarized
// directories get a row.
export function downloadRows(
  listing: FileListing,
  dir: string | null,
): FileEntry[] {
  return listing.entries.filter(
    (e) =>
      (!e.is_dir || e.summarized) &&
      (dir === null ? !e.path.includes("/") : e.path.startsWith(dir + "/")),
  );
}

export function wgetFile(url: string): string {
  return `wget ${url}`;
}

export function wgetDir(url: string, baseUrl: string): string {
  const cutDirs = new URL(baseUrl).pathname.split("/").filter(Boolean).length;
  return `wget -r -np -nH --cut-dirs=${cutDirs} -R "index.html*" ${url}`;
}

export function lftpMirror(url: string): string {
  return `lftp -c "mirror --continue ${url.replace(/^https:/, "ftp:")}"`;
}

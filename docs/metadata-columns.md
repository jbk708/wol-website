# Metadata columns

This page lists the 49 columns of `metadata/metadata.txt` in a WoL3 (Web of Life 3) FTP release.
It also lists the columns that the ingest adds to `genomes.parquet`.

- Source file: `https://ftp.microbio.me/wol3/wol3_rc4_ftp/metadata/metadata.txt`
- Built file: `data/<release>/genomes.parquet`, one row per genome
- Code: `backend/src/wol_website/ingest.py` (`METADATA_TYPES`)
- API names: the genome API renames six of these columns. See [api.md](api.md#column-names).

## Rules for all columns

- The file is tab-delimited and has a header row.
- The file writes missing values as `na` or as an empty cell. The ingest stores them as null.
- The ingest removes spaces at the start and end of each cell.
- "Group" is the group name from the FTP `README.md`.
- "Type" is the DuckDB type in `genomes.parquet`.
- The FTP file writes counts with a decimal point (`4318.0`). The ingest stores them as whole numbers (BIGINT).
- The 192 genomes that come directly from WoL2 have no CheckM2, rRNA, or NCBI annotation-count values.
  These cells are null. The FTP `README.md` calls this a known gap.
- Meanings marked "TODO: confirm" are not in the FTP `README.md`. Ask the data team before you use them in site text.

## Metadata columns

| # | Name | Group | Type | Meaning |
|--:|------|-------|------|---------|
| 1 | `genome_id` | Identity | VARCHAR | WoL genome ID: `G` and 9 digits (example: `G000005825`). It comes from the NCBI assembly accession (`GCF_000005825.2` becomes `G000005825`). All tables join on this column. |
| 2 | `assembly_accession` | Identity | VARCHAR | NCBI assembly accession that the genome ID comes from (example: `GCF_000005825.2`). |
| 3 | `bioproject` | Identity | VARCHAR | TODO: confirm |
| 4 | `biosample` | Identity | VARCHAR | TODO: confirm |
| 5 | `wgs_master` | Identity | VARCHAR | TODO: confirm |
| 6 | `refseq_category` | Assembly | VARCHAR | TODO: confirm |
| 7 | `taxid` | Identity | BIGINT | TODO: confirm |
| 8 | `species_taxid` | Identity | BIGINT | TODO: confirm |
| 9 | `organism_name` | Identity | VARCHAR | TODO: confirm |
| 10 | `infraspecific_name` | Identity | VARCHAR | TODO: confirm |
| 11 | `isolate` | Identity | VARCHAR | TODO: confirm |
| 12 | `version_status` | Assembly | VARCHAR | TODO: confirm |
| 13 | `assembly_level` | Assembly | VARCHAR | TODO: confirm |
| 14 | `release_type` | Assembly | VARCHAR | TODO: confirm |
| 15 | `genome_rep` | Assembly | VARCHAR | TODO: confirm |
| 16 | `seq_rel_date` | Assembly | DATE | TODO: confirm |
| 17 | `asm_name` | Assembly | VARCHAR | TODO: confirm |
| 18 | `asm_submitter` | Assembly | VARCHAR | TODO: confirm |
| 19 | `gbrs_paired_asm` | Assembly | VARCHAR | TODO: confirm |
| 20 | `paired_asm_comp` | Assembly | VARCHAR | TODO: confirm |
| 21 | `ftp_path` | Assembly | VARCHAR | TODO: confirm |
| 22 | `excluded_from_refseq` | Assembly | VARCHAR | TODO: confirm |
| 23 | `relation_to_type_material` | Assembly | VARCHAR | TODO: confirm |
| 24 | `asm_not_live_date` | Assembly | VARCHAR | TODO: confirm |
| 25 | `assembly_type` | Assembly | VARCHAR | TODO: confirm |
| 26 | `group` | Assembly | VARCHAR | TODO: confirm |
| 27 | `genome_size_ungapped` | Composition | BIGINT | TODO: confirm |
| 28 | `gc_percent` | Composition | DOUBLE | TODO: confirm |
| 29 | `replicon_count` | Composition | BIGINT | TODO: confirm |
| 30 | `scaffold_count` | Composition | BIGINT | TODO: confirm |
| 31 | `contig_count` | Composition | BIGINT | TODO: confirm |
| 32 | `annotation_provider` | Annotation | VARCHAR | TODO: confirm |
| 33 | `annotation_name` | Annotation | VARCHAR | TODO: confirm |
| 34 | `annotation_date` | Annotation | DATE | TODO: confirm |
| 35 | `total_gene_count` | Annotation | BIGINT | TODO: confirm |
| 36 | `protein_coding_gene_count` | Annotation | BIGINT | TODO: confirm |
| 37 | `non_coding_gene_count` | Annotation | BIGINT | TODO: confirm |
| 38 | `pubmed_id` | Annotation | VARCHAR | TODO: confirm |
| 39 | `checkm2-completeness` | Quality | DOUBLE | TODO: confirm |
| 40 | `checkm2-contamination` | Quality | DOUBLE | TODO: confirm |
| 41 | `checkm2-quality-score` | Quality | DOUBLE | TODO: confirm |
| 42 | `source` | Assembly | VARCHAR | NCBI database the genome comes from: `refseq` or `genbank`. If a genome is in both, WoL3 uses the RefSeq copy. |
| 43 | `ani_taxonomy_check_status` | Quality | VARCHAR | TODO: confirm |
| 44 | `fcs_fraction_contaminated` | Quality | DOUBLE | TODO: confirm |
| 45 | `marker_gene_cts` | Marker / rRNA counts | BIGINT | TODO: confirm |
| 46 | `5S_counts` | Marker / rRNA counts | BIGINT | TODO: confirm |
| 47 | `16S_counts` | Marker / rRNA counts | BIGINT | TODO: confirm |
| 48 | `23S_counts` | Marker / rRNA counts | BIGINT | TODO: confirm |
| 49 | `in_wol2` | Provenance | BOOLEAN | True if the genome was also in WoL2. The FTP file stores this as 1 or 0. |

## Columns added by the ingest

| Name | Type | Source file | Meaning |
|------|------|-------------|---------|
| `genome_length` | BIGINT | `metadata/genome_length.txt` | Total genome length in bp (base pairs). |
| `lineage` | VARCHAR | `taxonomy/taxonomy.txt` | Full 7-rank lineage, GTDB-style, as written in the file (example: `d__Bacteria; p__Bacillota; ...; s__Alkalihalophilus pseudofirmus`). |
| `domain` | VARCHAR | `taxonomy/taxonomy.txt` | Domain name from the lineage, without the `d__` prefix. |
| `phylum` | VARCHAR | `taxonomy/taxonomy.txt` | Phylum name, without the `p__` prefix. |
| `class` | VARCHAR | `taxonomy/taxonomy.txt` | Class name, without the `c__` prefix. |
| `order` | VARCHAR | `taxonomy/taxonomy.txt` | Order name, without the `o__` prefix. |
| `family` | VARCHAR | `taxonomy/taxonomy.txt` | Family name, without the `f__` prefix. |
| `genus` | VARCHAR | `taxonomy/taxonomy.txt` | Genus name, without the `g__` prefix. |
| `species` | VARCHAR | `taxonomy/taxonomy.txt` | Species name, without the `s__` prefix. |
| `n_wol3_99ani_representatives` | BIGINT | `metadata/genome_representatives_per_species.tsv` | Value for the genome's species. The file has one row per species. TODO: confirm meaning (the header suggests the number of 99% ANI (average nucleotide identity) representative genomes for the species). |

Some lineages have empty ranks, for example `o__; f__; g__; s__`. The ingest stores an empty rank as null.
In `wol3_rc4`, 8,824 genomes have no species name and 1,755 genomes have no genus name.
`n_wol3_99ani_representatives` is null when the species is null or is not in the file.

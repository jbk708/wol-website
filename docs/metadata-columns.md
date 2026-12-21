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
- "(NCBI)" means the meaning is from the NCBI [assembly_summary README](https://ftp.ncbi.nlm.nih.gov/genomes/README_assembly_summary.txt).
  Other sources: the NCBI [ANI report README](https://ftp.ncbi.nlm.nih.gov/genomes/ASSEMBLY_REPORTS/README_ANI_report_prokaryotes.txt),
  the NCBI [FCS report README](https://ftp.ncbi.nlm.nih.gov/genomes/ASSEMBLY_REPORTS/README_fcs_summary_and_details.txt),
  and the [CheckM2 README](https://github.com/chklovski/CheckM2).
- Meanings marked "TODO: confirm" are not documented in any of these sources. Ask the data team before you use them in site text.
- The site text for each column is in `content/manuals/metadata-columns.md` (page `/manuals/metadata-columns`).

## Metadata columns

| # | Name | Group | Type | Meaning |
|--:|------|-------|------|---------|
| 1 | `genome_id` | Identity | VARCHAR | WoL genome ID: `G` and 9 digits (example: `G000005825`). It comes from the NCBI assembly accession (`GCF_000005825.2` becomes `G000005825`). All tables join on this column. |
| 2 | `assembly_accession` | Identity | VARCHAR | NCBI assembly accession that the genome ID comes from (example: `GCF_000005825.2`). |
| 3 | `bioproject` | Identity | VARCHAR | NCBI BioProject accession of the project that made the sequences. (NCBI) |
| 4 | `biosample` | Identity | VARCHAR | NCBI BioSample accession of the sequenced sample. (NCBI) |
| 5 | `wgs_master` | Identity | VARCHAR | Accession of the WGS (whole genome shotgun) master record. Empty for complete genomes. (NCBI) |
| 6 | `refseq_category` | Assembly | VARCHAR | `reference genome` if NCBI selected the assembly as the reference for its species. (NCBI) `wol3_rc4` also has 22 `representative genome` values, which the current README does not list. |
| 7 | `taxid` | Identity | BIGINT | NCBI Taxonomy ID of the organism. (NCBI) |
| 8 | `species_taxid` | Identity | BIGINT | NCBI Taxonomy ID of the species. Differs from `taxid` only for strain- or subspecies-level IDs. (NCBI) |
| 9 | `organism_name` | Identity | VARCHAR | Scientific name in NCBI Taxonomy. Older records include the strain. (NCBI) |
| 10 | `infraspecific_name` | Identity | VARCHAR | Strain, breed, cultivar or ecotype, as `tag=value` (example: `strain=AF16`). (NCBI) |
| 11 | `isolate` | Identity | VARCHAR | Individual isolate that the sequences come from. (NCBI) |
| 12 | `version_status` | Assembly | VARCHAR | `latest`, `replaced` or `suppressed`. All `wol3_rc4` genomes are `latest`. (NCBI) |
| 13 | `assembly_level` | Assembly | VARCHAR | Highest level of assembly: `Complete Genome`, `Chromosome`, `Scaffold` or `Contig`. (NCBI) |
| 14 | `release_type` | Assembly | VARCHAR | `Major`, `Minor` or `Patch`: size of the change from the previous assembly version. (NCBI) |
| 15 | `genome_rep` | Assembly | VARCHAR | `Full` or `Partial`: whether the data covers the whole genome. (NCBI) |
| 16 | `seq_rel_date` | Assembly | DATE | Date the sequences were released in the INSDC databases (DDBJ, ENA, GenBank). (NCBI) |
| 17 | `asm_name` | Assembly | VARCHAR | Submitter's assembly name, or a default `ASM#####v#`. Not unique. (NCBI) |
| 18 | `asm_submitter` | Assembly | VARCHAR | Submitting organization. (NCBI) |
| 19 | `gbrs_paired_asm` | Assembly | VARCHAR | Accession of the paired GenBank or RefSeq assembly. (NCBI) |
| 20 | `paired_asm_comp` | Assembly | VARCHAR | `identical` or `different`: comparison of the paired GenBank and RefSeq assemblies. (NCBI) |
| 21 | `ftp_path` | Assembly | VARCHAR | NCBI FTP folder of the assembly. (NCBI) |
| 22 | `excluded_from_refseq` | Assembly | VARCHAR | Reasons the assembly is not in RefSeq. (NCBI) |
| 23 | `relation_to_type_material` | Assembly | VARCHAR | Set if the assembly comes from type material (example: `assembly from type material`). (NCBI) |
| 24 | `asm_not_live_date` | Assembly | VARCHAR | Date the assembly stopped being `latest`. Null for all `wol3_rc4` genomes. (NCBI) |
| 25 | `assembly_type` | Assembly | VARCHAR | Type of assembly. `haploid` for all `wol3_rc4` genomes that have a value. (NCBI) |
| 26 | `group` | Assembly | VARCHAR | Organism group. `bacteria` or `archaea` in `wol3_rc4` (NCBI uses the phylum for prokaryotes; WoL3 does not). (NCBI) |
| 27 | `genome_size_ungapped` | Composition | BIGINT | Total length without gaps, in bp. A run of 10 or more `N` is a gap. (NCBI) |
| 28 | `gc_percent` | Composition | DOUBLE | Percent of G and C bases, rounded to the nearest 0.5%. (NCBI) |
| 29 | `replicon_count` | Composition | BIGINT | Number of chromosomes, organelle genomes and plasmids. (NCBI) |
| 30 | `scaffold_count` | Composition | BIGINT | Number of scaffolds. (NCBI) |
| 31 | `contig_count` | Composition | BIGINT | Number of contigs. (NCBI) |
| 32 | `annotation_provider` | Annotation | VARCHAR | Group that provided the annotation. (NCBI) |
| 33 | `annotation_name` | Annotation | VARCHAR | Name of the annotation. (NCBI) |
| 34 | `annotation_date` | Annotation | DATE | Date of the annotation. (NCBI) |
| 35 | `total_gene_count` | Annotation | BIGINT | Number of annotated genes. (NCBI) |
| 36 | `protein_coding_gene_count` | Annotation | BIGINT | Number of protein-coding genes. (NCBI) |
| 37 | `non_coding_gene_count` | Annotation | BIGINT | Number of non-coding genes. (NCBI) |
| 38 | `pubmed_id` | Annotation | VARCHAR | PubMed IDs linked to the assembly, comma-separated. (NCBI) |
| 39 | `checkm2-completeness` | Quality | DOUBLE | Completeness in percent, predicted by CheckM2 (machine-learning genome quality tool). (CheckM2) |
| 40 | `checkm2-contamination` | Quality | DOUBLE | Contamination in percent, predicted by CheckM2. (CheckM2) |
| 41 | `checkm2-quality-score` | Quality | DOUBLE | Equals completeness − 5 × contamination for every `wol3_rc4` genome (checked against the data). TODO: confirm (formula inferred, not documented). |
| 42 | `source` | Assembly | VARCHAR | NCBI database the genome comes from: `refseq` or `genbank`. If a genome is in both, WoL3 uses the RefSeq copy. |
| 43 | `ani_taxonomy_check_status` | Quality | VARCHAR | NCBI ANI taxonomy check: `OK`, `Inconclusive` or `Failed` (whether ANI to type-strain genomes agrees with the submitted species). (NCBI ANI report) |
| 44 | `fcs_fraction_contaminated` | Quality | DOUBLE | Fraction (0–1) of the genome length that NCBI FCS (Foreign Contamination Screen) marks as contamination. (NCBI FCS report, `fraction_contaminated`) |
| 45 | `marker_gene_cts` | Marker / rRNA counts | BIGINT | TODO: confirm (a count of marker genes; the marker set and tool are not documented; range 66–891). |
| 46 | `5S_counts` | Marker / rRNA counts | BIGINT | Number of 5S rRNA genes. TODO: confirm the tool. |
| 47 | `16S_counts` | Marker / rRNA counts | BIGINT | Number of 16S rRNA genes. TODO: confirm the tool. |
| 48 | `23S_counts` | Marker / rRNA counts | BIGINT | Number of 23S rRNA genes. TODO: confirm the tool. |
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
| `n_wol3_99ani_representatives` | BIGINT | `metadata/genome_representatives_per_species.tsv` | Number of 99% ANI (average nucleotide identity) representative genomes in the genome's species. The file has one row per species. WoL3 is dereplicated at 99% ANI, so every WoL3 genome is a representative. TODO: confirm: in 407 species the number is smaller, and in 842 species larger, than the number of WoL3 genomes with that species name (for example `Escherichia coli`: 1,406 vs 256). |

Some lineages have empty ranks, for example `o__; f__; g__; s__`. The ingest stores an empty rank as null.
In `wol3_rc4`, 8,824 genomes have no species name and 1,755 genomes have no genus name.
`n_wol3_99ani_representatives` is null when the species is null or is not in the file.

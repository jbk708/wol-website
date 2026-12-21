---
title: Genome metadata columns
description: What each column in the genome table and on the genome pages means, and where the value comes from.
order: 3
---

# Genome metadata columns

This page explains each column in the [genome table](/genomes) and on each genome page.
Most values come from the file `metadata/metadata.txt` in the WoL3 FTP release.
Each section below uses the same groups as the genome page.

## Terms on this page

- **NCBI (National Center for Biotechnology Information)**: the US center that keeps the public genome databases.
- **GenBank** and **RefSeq**: the two NCBI genome databases. GenBank has all submitted genomes. RefSeq (Reference Sequence) has a selected, curated set.
- **Assembly**: a genome sequence that was put together from sequencing reads.
- **Contig**: one continuous piece of assembled DNA sequence.
- **Scaffold**: contigs that are joined in the right order, with gaps of unknown sequence between them.
- **bp (base pairs)**: the unit of DNA length.
- **ANI (average nucleotide identity)**: the percent of identical bases between two genomes.
- **rRNA (ribosomal RNA)**: the RNA in ribosomes. The 5S, 16S and 23S rRNA genes are named by their size.

Sources:
the NCBI [assembly_summary README](https://ftp.ncbi.nlm.nih.gov/genomes/README_assembly_summary.txt),
the NCBI [ANI report README](https://ftp.ncbi.nlm.nih.gov/genomes/ASSEMBLY_REPORTS/README_ANI_report_prokaryotes.txt),
the NCBI [FCS report README](https://ftp.ncbi.nlm.nih.gov/genomes/ASSEMBLY_REPORTS/README_fcs_summary_and_details.txt),
the [CheckM2 README](https://github.com/chklovski/CheckM2),
and the [WoL3 FTP README](https://ftp.microbio.me/wol3/wol3_rc4_ftp/README.md).

An empty cell, or "No value" on a genome page, means the release has no value for that genome.

## Identity

#### `genome_id`

**Genome ID.** The WoL genome ID: `G` and 9 digits, for example `G000005825`. It comes from the NCBI assembly accession: `GCF_000005825.2` becomes `G000005825`. All WoL3 files use this ID.

#### `assembly_accession`

**Assembly accession.** The NCBI ID of this version of the assembly, for example `GCF_000005825.2`. `GCF_` is a RefSeq ID. `GCA_` is a GenBank ID.

#### `organism_name`

**Organism name.** The scientific name of the organism in NCBI Taxonomy. Older records also include the strain. This is the NCBI name, not the WoL3 taxonomy.

#### `infraspecific_name`

**Strain or variety.** The strain, breed, cultivar or ecotype, written as `tag=value`, for example `strain=AF16`.

#### `isolate`

**Isolate.** The individual isolate that the sequences come from.

#### `taxid`

**NCBI taxonomy ID.** The NCBI Taxonomy ID of the organism.

#### `species_taxid`

**NCBI species taxonomy ID.** The NCBI Taxonomy ID of the species. It differs from `taxid` only when the organism has a strain-level or subspecies-level ID.

#### `bioproject`

**BioProject.** The NCBI BioProject accession of the project that made the sequences.

#### `biosample`

**BioSample.** The NCBI BioSample accession. It describes the biological sample that was sequenced.

#### `wgs_master`

**WGS master.** The accession of the master record of the WGS (whole genome shotgun) project. Complete genomes do not have one.

## Assembly

#### `assembly_level`

**Assembly level.** The highest level of assembly in the genome: `Complete Genome`, `Chromosome`, `Scaffold` or `Contig`. A complete genome has gapless chromosomes. A contig-level assembly has only contigs.

#### `source`

**Source.** The NCBI database that WoL3 took the genome from: `refseq` or `genbank`. If a genome is in both, WoL3 uses the RefSeq copy.

#### `refseq_category`

**RefSeq category.** `reference genome` if NCBI selected this assembly as a reference for its species. Empty for most genomes.

#### `asm_name`

**Assembly name.** The submitter's name for the assembly, or a default name such as `ASM582v2`. Names are not unique.

#### `asm_submitter`

**Submitter.** The group that submitted the assembly to NCBI.

#### `seq_rel_date`

**Release date.** The date that the sequences were first public in GenBank, ENA or DDBJ (the public sequence databases).

#### `assembly_type`

**Assembly type.** The type of assembly, for example `haploid`.

#### `release_type`

**Release type.** `Major`, `Minor` or `Patch`: the size of the change from the previous version of this assembly. The first version is always `Major`.

#### `genome_rep`

**Genome representation.** `Full` if the data came from the whole genome. `Partial` if it came from only part of the genome.

#### `relation_to_type_material`

**Relation to type material.** Set if the genome comes from type material, for example `assembly from type material`. Type material is the strain that defines the species name.

#### `excluded_from_refseq`

**Excluded from RefSeq.** The reasons that NCBI did not add the assembly to RefSeq, for example `derived from metagenome`.

#### `group`

**Group.** The organism group: `bacteria` or `archaea`.

#### `in_wol2`

**In WoL2.** `Yes` if the genome was also in WoL2, the previous release of Web of Life.

#### `genome_length`

**Genome length (bp).** The total length of the genome, from `metadata/genome_length.txt`.

#### `genome_size_ungapped`

**Genome size without gaps (bp).** The total length of the assembly without gaps. NCBI counts a run of 10 or more `N` bases as a gap.

#### `gc_percent`

**GC (%).** The percent of G and C bases in the genome, rounded to the nearest 0.5%.

#### `contig_count`

**Contigs.** The number of contigs in the assembly.

#### `scaffold_count`

**Scaffolds.** The number of scaffolds in the assembly.

#### `replicon_count`

**Replicons.** The number of chromosomes and plasmids in the assembly.

#### `ftp_path`

**NCBI FTP path.** The NCBI download folder for this assembly. This column is in the table only.

#### `asm_not_live_date`

**Assembly not live date.** The date that NCBI replaced or removed this assembly version. Empty for all WoL3 genomes, because all of them are the current version. This column is in the table only.

## Quality

#### `checkm2_completeness`

**Completeness (%).** The percent of the expected genome that is present. CheckM2, a tool that uses machine learning to estimate genome quality, predicts this value.

#### `checkm2_contamination`

**Contamination (%).** The percent of extra sequence that likely comes from other organisms, as predicted by CheckM2.

#### `checkm2_quality_score`

**Quality score.** One number for genome quality: completeness minus 5 × contamination. In this release the value is exactly this formula for every genome.

<!-- TODO: confirm with the WoL3 team: the quality score formula is inferred from the data, not documented. -->

#### `fcs_fraction_contaminated`

**FCS fraction contaminated.** The fraction (0 to 1) of the genome length that NCBI FCS (Foreign Contamination Screen) marks as contamination. FCS finds DNA from other organisms and from lab sources such as adaptors and vectors.

#### `ani_taxonomy_check_status`

**ANI taxonomy check.** The result of the NCBI ANI check of the species name. NCBI compares the genome to type-strain genomes. `OK`: the best match agrees with the submitted species. `Inconclusive`: the result does not clearly show a species match. `Failed`: the best match is a different species.

#### `n_wol3_99ani_representatives`

**99% ANI genomes in species.** WoL3 is dereplicated at 99% ANI. This means that genomes that share 99% ANI or more were reduced to one genome, the representative. So every WoL3 genome is a 99% ANI representative. This number is the count of these representatives in the genome's species. It comes from `metadata/genome_representatives_per_species.tsv`. It is empty when the genome has no species name or the species is not in that file.

<!-- TODO: confirm with the WoL3 team: for some species this number is larger than the number of WoL3 genomes with that species name (Escherichia coli: 1,406 vs 256 genomes). What set of genomes does it count? -->

## Gene counts

#### `total_gene_count`

**Genes.** The number of genes annotated on the assembly.

#### `protein_coding_gene_count`

**Protein-coding genes.** The number of protein-coding genes on the assembly.

#### `non_coding_gene_count`

**Non-coding genes.** The number of non-coding genes on the assembly.

#### `marker_gene_cts`

**Marker genes.** A count of marker genes in the genome.

<!-- TODO: confirm with the WoL3 team: which marker gene set and which tool. Values range from 66 to 891. -->

#### `rrna_5s_count`

**5S rRNA genes.** The number of 5S rRNA genes in the genome. The file column name is `5S_counts`.

#### `rrna_16s_count`

**16S rRNA genes.** The number of 16S rRNA genes in the genome. The file column name is `16S_counts`.

#### `rrna_23s_count`

**23S rRNA genes.** The number of 23S rRNA genes in the genome. The file column name is `23S_counts`.

<!-- TODO: confirm with the WoL3 team: which tool counted the 5S, 16S and 23S rRNA genes. -->

#### `annotation_provider`

**Annotation provider.** The group that annotated the genes, for example `NCBI RefSeq`.

#### `annotation_name`

**Annotation name.** The name of the gene annotation on the assembly.

#### `annotation_date`

**Annotation date.** The date of the gene annotation.

## Taxonomy

These columns are in the table only. The genome page shows them as the lineage at the top.
They use the WoL3 taxonomy from `taxonomy/taxonomy.txt`, not the NCBI organism name.

#### `lineage`

**Lineage.** All seven ranks in one text, for example `d__Bacteria; p__Bacillota; ...`.

#### `domain`

**Domain.** The domain: `Bacteria` or `Archaea`.

#### `phylum`

**Phylum.** The phylum name.

#### `class`

**Class.** The class name.

#### `order`

**Order.** The order name.

#### `family`

**Family.** The family name.

#### `genus`

**Genus.** The genus name.

#### `species`

**Species.** The species name. Some genomes have no species or genus name in the WoL3 taxonomy. Their cells are empty.

## Columns in the FTP file only

`metadata/metadata.txt` also has `version_status`, `pubmed_id`, `gbrs_paired_asm` and `paired_asm_comp`.
The site does not show them, but the "All columns" download has them.
See the [NCBI README](https://ftp.ncbi.nlm.nih.gov/genomes/README_assembly_summary.txt) for their meaning.

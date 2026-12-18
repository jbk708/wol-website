---
title: About WoL3
description: What WoL3 is, how it was made, and how to cite it.
---

# About WoL3

> **WoL3 is a release candidate.**
> File layouts and contents can still change before the stable release.
> There is no WoL3 publication to cite yet.
> For production work, use [WoL2](https://biocore.github.io/wol/).

## What it is

Web of Life (WoL) is a reference phylogeny and genome database for metagenomics.
WoL3 is the third release.
It has **196,062** bacterial and archaeal genomes.
Dereplication removes near-identical genomes.
WoL3 dereplicates at 99% ANI (average nucleotide identity).
All genomes sit in one tree of both domains.
The tree is built from **455** marker genes.

Current release candidate: **3.0.0-rc.4** (`wol3_rc4`, 2026-09-14).

| Genomes | Archaea | Bacteria | Phyla | Classes | Orders | Families | Genera | Species |
|--------:|--------:|---------:|------:|--------:|-------:|---------:|-------:|--------:|
| 196,062 | 3,918 | 192,144 | 120 | 399 | 1,324 | 3,535 | 14,698 | 56,502 |

The genomes come from NCBI RefSeq and GenBank.
If a genome is in both, WoL3 uses the RefSeq copy.
192 genomes come directly from WoL2.
WoL3 keeps 10,753 of the 15,953 WoL2 genomes (67.4%).

### Two design choices

**Dereplication at 99% ANI.**
95% ANI is a common species boundary.
WoL3 uses 99% ANI instead, to keep more diversity inside each species.
The reason is long reads.
Short reads often cannot tell near-identical genomes apart.
Long reads carry more information, so they can.
A database collapsed at 95% ANI removes this detail before the aligner sees it.

**One tree for Bacteria and Archaea.**
Both domains are in one tree.
So you can analyze a whole community with methods that use the tree, such as
[UniFrac](https://en.wikipedia.org/wiki/UniFrac) (a distance between samples) and
[Faith's PD](https://en.wikipedia.org/wiki/Phylogenetic_diversity) (phylogenetic diversity of one sample).
You cannot simply join two separate trees, one for Bacteria and one for Archaea, into one shared tree.

### Genome IDs

Every genome has a 10-character WoL genome ID: `G` and 9 digits.
The ID comes from the NCBI assembly accession: `GCF_000005825.2` becomes `G000005825`.
The tree tip labels and the first column of every table use this ID.
So all files join on one key.
IDs that start with `H` are reserved for future genomes that do not come from NCBI.

## How it was made

**Marker gene selection.**
The team predicted ORFs (open reading frames, the protein-coding genes) in the 15,953 WoL2 genomes.
[KofamScan](https://github.com/takaram/kofam_scan) assigned the ORFs to KEGG Orthology groups.
[TMarSel](https://github.com/pnnl/TMarSel) then selected 1,000 marker genes.
TMarSel picks markers that give the highest average number of markers per genome.
The team then annotated all WoL3 genomes with these 1,000 markers.

**Alignment.**
[WITCH](https://github.com/c5shen/WITCH) made one MSA (multiple sequence alignment) per gene.
Two tools then filtered each MSA:

1. [TAPER](https://github.com/chaoszhang/TAPER) masked residues that were likely misaligned.
2. `run_seqtools.py` from [PASTA](https://github.com/smirarab/pasta) masked columns with few residues.
   It also removed sequences that covered too little of the alignment.

**Marker gene filtering.**
The team kept markers that are present in many genomes.
The markers also had to agree with the WoL2 tree, measured by quartet score.
This left **455** marker genes for the tree.

**Phylogeny.**
[uDance](https://github.com/balabanmetin/uDance) built the tree in tree mode.
It used the **WoL2 tree as the backbone**.
The steps were:

1. [APPLES-2](https://github.com/balabanmetin/apples) placed the new genomes on the backbone.
2. uDance split the tree into partitions.
3. [ASTRAL](https://github.com/smirarab/ASTRAL) inferred gene trees and species trees in each partition.
4. uDance estimated branch lengths and joined the partition trees again.

The WoL2 backbone makes a tree of this size possible.
It also keeps releases consistent with each other.
So WoL3 is an expanded and updated WoL2 tree.
It is not a new tree built from nothing.

**Post-processing.**
The team rerooted the tree on the internal branch that best separates Bacteria from Archaea.
[TreeShrink](https://github.com/uym2/TreeShrink) found genomes with very long branches.
The team removed these genomes.

## Files

All data is on the FTP server:
[ftp.microbio.me/wol3/wol3_rc4_ftp](https://ftp.microbio.me/wol3/wol3_rc4_ftp/).
Start with the [README](https://ftp.microbio.me/wol3/wol3_rc4_ftp/README.md)
and [version.txt](https://ftp.microbio.me/wol3/wol3_rc4_ftp/version.txt).

| Directory | Contents |
|---|---|
| `genomes/` | Host-masked genome sequences (FASTA) and the list of genome IDs |
| `proteins/` | Predicted protein sequences (ORFs) and their coordinates |
| `metadata/` | 196,062 rows × 49 columns, with QC (quality control) statistics |
| `taxonomy/` | One 7-rank lineage per genome, guided by the tree |
| `phylogeny/` | Three Newick tree files with the same 196,062 tips |
| `function/` | Functional annotations: CAZy, EC, eggNOG, GO, KEGG, Pfam, UniRef |
| `databases/` | Prebuilt indexes for Bowtie2, Minimap2, GSearch, RYpe, krepp and sylph |

The three tree files differ only in the labels on internal nodes:

| File | Internal node labels |
|---|---|
| `tree.nwk` | none, branch lengths only. **Use this file for UniFrac and Faith's PD.** |
| `tree_branch_support.nwk` | support values (0 to 1) |
| `tree_decorated_branchonly.nwk` | taxon names |

The 192 genomes from WoL2 have no CheckM2, rRNA, or NCBI annotation-count values.
These metadata fields are empty for them.

WoL3 is a release candidate.
Use the release name (`wol3_rc4`) in your pipelines.
Save the contents of `version.txt` with your results.

## Citation

There is no WoL3 publication yet.
Until there is one, cite:

- The release name and version: WoL3 `wol3_rc4`, version 3.0.0-rc.4.
- uDance, the method that built the tree:

> Balaban M, Jiang Y, Zhu Q, McDonald D, Knight R, Mirarab S. [Generation of accurate, expandable phylogenomic trees with uDance](https://doi.org/10.1038/s41587-023-01868-8). _Nature Biotechnology_. 2024. **42**(5):768-777. doi: 10.1038/s41587-023-01868-8.

- The WoL phylogeny paper:

> Zhu Q\*, Mai U\*, Pfeiffer W, Janssen S, Asnicar F, Sanders JG, Belda-Ferre P, Al-Ghalith GA, Kopylova E, McDonald D, Kosciolek T, Yin JB, Huang S, Salam N, Jiao J, Wu Z, Xu ZZ, Sayyari E, Morton JT, Podell S, Knights D, Li W, Huttenhower C, Segata N, Smarr L, Mirarab S, Knight R. [Phylogenomics of 10,575 genomes reveals evolutionary proximity between domains Bacteria and Archaea](https://www.nature.com/articles/s41467-019-13443-4). _Nature Communications_. 2019. **10**(1):5477. doi: 10.1038/s41467-019-13443-4.

The [WoL1 and WoL2 site](https://biocore.github.io/wol/start#citation) lists all WoL papers.

## Funding

- Minderoo Foundation grant CLB-3502
- National Institute on Aging grant U19AG063744
- National Institutes of Health (NIH) Pioneer Award DP1AT010885
- National Institute of General Medical Sciences (NIH-NIGMS) award R35GM142725
- OSG Consortium, which supported genome processing. OSG is supported by NSF awards 2030508 and 2323298.
- Advanced Cyberinfrastructure Coordination Ecosystem: Services & Support (ACCESS) allocation BIO250389, on Expanse at the San Diego Supercomputer Center, supported by NSF grants 2138259, 2138286, 2138307, 2137603 and 2138296

## Earlier releases

| | WoL3 | WoL2 | WoL1 |
|---|---|---|---|
| Released | release candidate, 2026 | February 2023 | April 2019 |
| Genomes | 196,062 | 15,953 | 10,575 |
| Marker genes | 455 | 380 | 381 |
| Download | [ftp.microbio.me/wol3](https://ftp.microbio.me/wol3/) | [ftp.microbio.me/pub/wol2](https://ftp.microbio.me/pub/wol2/) | [biocore.github.io/wol](https://biocore.github.io/wol/download) |

WoL1 and WoL2 have their own site: [biocore.github.io/wol](https://biocore.github.io/wol/).
WoL2 is the current stable release.
It is the default reference database in [Qiita](https://qiita.ucsd.edu/).

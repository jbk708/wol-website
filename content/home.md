---
title: Web of Life 3
description: WoL3 is a reference phylogeny and genome database of 196,062 bacterial and archaeal genomes for metagenomics.
---

# Web of Life 3 (WoL3)

Web of Life (WoL) is a reference phylogeny and genome database for metagenomics.
WoL3 is the third release.
It has **196,062** bacterial and archaeal genomes.
All genomes have one taxonomy and sit in one phylogenetic tree.

You can use WoL3 to:

- Align sequencing reads to the genomes and make taxonomic or per-genome profiles.
- Find which WoL3 genomes are in a sample, or which genome is closest to your genome.
- Use the tree for diversity metrics that use the phylogeny. Examples are UniFrac (a distance between samples) and Faith's PD (phylogenetic diversity of one sample).

> **WoL3 is a release candidate.** Files and formats can still change before the stable release.
> For production work, use [WoL2](https://biocore.github.io/wol/).

## Current release

Version **3.0.0-rc.4** (release `wol3_rc4`, 2026-09-14).

| Genomes | Archaea | Bacteria | Phyla | Classes | Orders | Families | Genera | Species |
|--------:|--------:|---------:|------:|--------:|-------:|---------:|-------:|--------:|
| 196,062 | 3,918 | 192,144 | 120 | 399 | 1,324 | 3,535 | 14,698 | 56,502 |

Every genome has a 10-character WoL genome ID: `G` and 9 digits, for example `G000005825`.
All files in the release use this ID.

## Quick links

<!-- TODO: verify site routes (/genomes, /download, /manuals) after T1, T4 and T6 set the router. -->

- [Search genomes](/genomes): find genomes by ID, NCBI accession, or taxon name.
- [Download](/download): every file in the release, with `wget` commands.
- [Manuals](/manuals): step-by-step guides for alignment and genome search.
- [About WoL3](/about): how WoL3 was made and how to cite it.
- [FTP release](https://ftp.microbio.me/wol3/wol3_rc4_ftp/): the raw files. Start with the [README](https://ftp.microbio.me/wol3/wol3_rc4_ftp/README.md).
- [WoL1 and WoL2](https://biocore.github.io/wol/): the earlier releases.

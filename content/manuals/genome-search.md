---
title: Find WoL3 genomes in a sample or near a genome
description: Use sylph, GSearch, krepp and RYpe with the prebuilt WoL3 indexes to find which genomes are in a sample or close to a query genome.
order: 2
---

# Find WoL3 genomes in a sample or near a genome

This manual shows four tools.
Each tool uses a prebuilt WoL3 index from the FTP.
You do not need to build anything yourself.

## Terms on this page

- **ANI (average nucleotide identity)**: the percent of identical bases between two genomes. 95% ANI is a common species boundary.
- **Metagenome**: all DNA reads from one sample, from many organisms.
- **Query genome**: a genome you want to compare to WoL3, for example a MAG.
- **MAG (metagenome-assembled genome)**: a genome assembled from metagenome reads.
- **Sketch**: a small summary of a genome or of reads, made of selected k-mers. Tools compare sketches instead of full sequences.
- **k-mer**: a short DNA word of length *k*.
- **Phylogenetic placement**: finding the branch of a tree where a sequence fits best.
- **Bucket**: one of 1,000 groups of WoL3 genomes, `bucket_000` to `bucket_999`. See [About the buckets](/manuals/alignment#about-the-buckets).

## Which tool to use

| Question | Input | Tool | Index size |
|---|---|---|---|
| Which WoL3 genomes are in my sample, and how much? | reads | [sylph](#sylph-profile-a-sample) | 11–28 GB |
| Which WoL3 genomes are closest to my genome? | genome FASTA files | [GSearch](#gsearch-find-the-closest-genomes-to-a-query-genome) | about 6 GB |
| How far is each read from WoL3 genomes, and where on the tree does it fit? | reads or contigs | [krepp](#krepp-distances-and-placement-on-the-wol3-tree) | about 450 GB (compressed) |
| Which buckets do my reads hit? | reads | [RYpe](#rype-find-which-buckets-your-reads-hit) | about 215 GB |

## Set the release address

Run this once in each new terminal. All sections below use it.

```bash
WOL=https://ftp.microbio.me/wol3/wol3_rc4_ftp
mkdir -p wol3 && cd wol3
```

Expected output: none. You are now in the `wol3` folder.

Also download the taxonomy. It translates genome IDs into lineages:

```bash
wget -c "$WOL/taxonomy/taxonomy.txt"
```

Expected output: `wget` saves `taxonomy.txt` (about 28 MB, 196,062 lines).

---

## sylph: profile a sample

sylph estimates which genomes are in a metagenome and their abundance.
It also gives the ANI between each genome and the sample.
It works with short and long reads.

### 95% or 99% ANI database?

WoL3 has two sylph databases:

| Database | Genomes | Use it when |
|---|---|---|
| `wol3_rc4_95ani/` (**recommended**) | 95,255 cluster representatives | You want a species-level profile with correct abundances. |
| `wol3_rc4/` (99% ANI) | all 196,062 genomes | You want the closest WoL3 genome below the species level, and you accept less reliable abundances. |

The sylph authors recommend a species-level (95% ANI) database for profiling.
In a database with genomes above 95% ANI to each other, sylph can report one strain as two or more similar genomes.
The abundance of that species is then split or counted too high.
So use the 95% ANI database unless you need the extra detail.

Each database comes in two formats with the same content:

- `.syl2db`: faster and uses less memory. It needs sylph 1.0.0 or newer.
- `.syldb`: the older format.

Download only one of them. This manual uses `.syl2db`.

### Step 1. Install sylph and sylph-tax

```bash
conda install -c bioconda sylph sylph-tax
sylph --version
```

Expected output: a version line. The version must be 1.0.0 or newer for `.syl2db`.

### Step 2. Download the 95% ANI database and its taxonomy

```bash
wget -c "$WOL/databases/sylph/wol3_rc4_95ani/wol3_rc4_ani95.syl2db" \
        "$WOL/databases/sylph/wol3_rc4_95ani/wol3_rc4_ani95_taxonomy.tsv"
```

Expected output: `wget` saves `wol3_rc4_ani95.syl2db` (about 11 GB) and `wol3_rc4_ani95_taxonomy.tsv`.

For the 99% ANI database, use these files instead:
`$WOL/databases/sylph/wol3_rc4/wol3_rc4_ani99.syl2db` (about 21 GB) and
`$WOL/databases/sylph/wol3_rc4/wol3_rc4_ani99_taxonomy.tsv`.

### Step 3. Sketch the reads

For paired-end reads:

```bash
sylph sketch -1 *_R1.fq.gz -2 *_R2.fq.gz -d sketches -t 8
```

For single-end or long reads, use `-r` instead:

```bash
sylph sketch -r *.fq.gz -d sketches -t 8
```

Expected output: the folder `sketches/` with one `.sylsp` file per sample.

### Step 4. Profile the samples

```bash
sylph profile wol3_rc4_ani95.syl2db sketches/*.sylsp -t 8 -o profile.tsv
```

Expected output: `profile.tsv`. Each row is one genome found in one sample.
Important columns:

- `Sample_file`: the sample.
- `Genome_file`: the WoL3 genome, for example `G018819065.fna.gz`.
- `Taxonomic_abundance`: abundance in percent, normalized by coverage.
- `Sequence_abundance`: percent of reads assigned to the genome.
- `Adjusted_ANI`: estimated ANI between the genome and the strain in the sample.

<!-- TODO: verify the exact Genome_file value in sylph output for the WoL3 databases (file name only, or a full build path). Needs a run against the 11 GB database. -->

### Step 5. Add the WoL3 taxonomy

```bash
sylph-tax taxprof profile.tsv -t wol3_rc4_ani95_taxonomy.tsv -o wol3-
```

Expected output: one file per sample, named `wol3-<sample>.sylphmpa`.
Each file is a taxonomic profile from domain to species.

To join all samples into one table:

```bash
sylph-tax merge wol3-*.sylphmpa --column relative_abundance -o merged_abundance.tsv
```

Expected output: `merged_abundance.tsv`, with one row per taxon and one column per sample.

---

## GSearch: find the closest genomes to a query genome

GSearch compares genome sketches with an HNSW (hierarchical navigable small world) graph.
This graph finds near neighbors fast, without comparing your genome to every genome.
Use it to classify new genomes or MAGs against WoL3.

The WoL3 index uses k=16, sketch size 15,000, and the `optdens` sketch method, on DNA.

### Step 1. Install GSearch

```bash
conda install -c conda-forge -c bioconda gsearch
gsearch -h
```

Expected output: the GSearch help text. Its subcommands include `tohnsw` and `request`.

### Step 2. Download the index

```bash
mkdir -p gsearch_index
for f in hnswdump.hnsw.data hnswdump.hnsw.graph parameters.json processing_state.json seqdict.json; do
  wget -c -P gsearch_index "$WOL/databases/gsearch/wol3_rc4/index/$f"
done
```

Expected output: five files in `gsearch_index/`, about 6 GB in total.

<!-- TODO: verify which GSearch version built the WoL3 index, and that the current bioconda version reads it. -->

### Step 3. Put your query genomes in one folder

```bash
mkdir -p queries
cp my_genome.fna.gz queries/
```

Expected output: none. GSearch searches every FASTA file in `queries/`.

### Step 4. Search the index

```bash
gsearch --pio 100 --nbthreads 8 request -b gsearch_index -r queries -n 10
```

Expected output: the file `gsearch.neighbors.txt` in the current folder.
It lists the 10 nearest WoL3 genomes for each query, ranked by distance.

### Step 5. Convert distances to ANI

The `reformat` program comes with GSearch.
Use `16` because the WoL3 index uses k=16.
Use `1` for the Poisson model.

```bash
reformat 16 1 gsearch.neighbors.txt clean.txt
```

Expected output: `clean.txt`, with the columns `Query_Name`, `Distance`, `Neighbor_Fasta_name`, `Neighbor_Seq_Len` and `ANI`.
`Neighbor_Fasta_name` is a WoL3 genome file, for example `G022841645.fna.gz`.

<!-- TODO: verify that `reformat` is installed by the bioconda gsearch package. The GSearch README shows it but does not say how it is installed. -->

### Step 6. Look up the lineage of a hit

```bash
grep G022841645 taxonomy.txt
```

Expected output: the genome ID and its 7-rank lineage.

---

## krepp: distances and placement on the WoL3 tree

krepp estimates the distance from each read to WoL3 genomes.
It can also place each read on the WoL3 tree.
It works for sequences of any length, such as short reads or contigs.
The WoL3 index was built with krepp v0.10.0 (`-k 29 -w 43 -h 13`).
It is split into 64 parts.

### Step 1. Install krepp

```bash
conda install bioconda::krepp
krepp --help
```

Expected output: the krepp help text. Its subcommands include `index`, `dist` and `place`.

<!-- TODO: verify that the current krepp release (v0.11.x) reads the v0.10.0 WoL3 index. -->

### Step 2. Download and unpack the index

This file is about 450 GB.
Unpacking needs more disk space again.

```bash
wget -c "$WOL/databases/krepp/wol3_rc4/krepp_w43_64of64.tgz"
tar -xzvf krepp_w43_64of64.tgz
```

Expected output: `tar` lists the files as it unpacks them.
The index is now in the folder `w43_64of64/`.

<!-- TODO: the FTP README calls this file w43_64of64.tar / w43_64of64.tar.gz. The FTP listing shows krepp_w43_64of64.tgz, which is what this manual uses. Ask the WoL3 team to fix the README. -->

### Step 3. Estimate distances from reads to WoL3 genomes

```bash
krepp dist -i w43_64of64 -q reads.fq --num-threads 16 -o distances.tsv
```

Expected output: `distances.tsv`.
The first line starts with `#` and records the krepp version and command.
Then there is a header `SEQ_ID REFERENCE_NAME DIST`.
Each row is one read, one WoL3 genome ID, and the estimated distance.

If your reads are in a `.fq.gz` file, unpack them first with `gunzip -k reads.fq.gz`.
<!-- TODO: verify whether krepp reads gzipped FASTQ directly. If yes, remove the gunzip note. -->

To get a count table per genome instead of one row per read, add `--summarize`:

```bash
krepp dist -i w43_64of64 -q reads.fq --num-threads 16 --summarize -o dist_summary.tsv
```

Expected output: `dist_summary.tsv` with the columns `REFERENCE_NAME`, `WEIGHTED_COUNT` and `SEQUENCE_ABUNDANCE`.

### Step 4. Place reads on the WoL3 tree

The index already has the WoL3 tree, so you do not need to give a tree file.

```bash
krepp place -i w43_64of64 -q reads.fq --num-threads 16 -o placements.jplace
```

Expected output: `placements.jplace`, a JSON file in jplace format.
For each read, `n` is the read ID and `p` is a list of possible branches with their likelihood weights.

For a simple table instead, add `--tabular`:

```bash
krepp place -i w43_64of64 -q reads.fq --num-threads 16 --tabular -o placements.tsv
```

Expected output: `placements.tsv` with the columns `SEQ_ID`, `DISTAL_NODE`, `EDGE_NUM`, `LWR` and `DIST`.

---

## RYpe: find which buckets your reads hit

RYpe classifies reads with k-mers in RY space.
RY space reduces DNA to two letters: purines (A, G) and pyrimidines (C, T).
Some mutations then do not break a k-mer match.

The WoL3 RYpe index has 1,000 buckets, `bucket_000` to `bucket_999`.
They are the same buckets as in the Bowtie2 and Minimap2 indexes.
So RYpe tells you which buckets to align your reads to.
See [Align reads and make profiles](/manuals/alignment#optional-align-only-to-the-buckets-that-your-reads-hit).

The index uses k=64 and w=20 (window size).

### Step 1. Install RYpe

RYpe is written in Rust. Install Rust and Cargo first: <https://rustup.rs/>.

```bash
git clone https://github.com/the-miint/rype
cd rype && cargo install --path . && cd ..
rype --help
```

Expected output: the RYpe help text. Its subcommands include `index` and `classify`.

<!-- TODO: verify which RYpe version built the WoL3 index (manifest.toml says format RYPE_PARQUET_V1, format_version 1) and pin that version here. -->

### Step 2. Download the index

The index is a folder of about 215 GB.

```bash
mkdir -p wol3_rc4-w20.ryxdi/inverted
wget -c -P wol3_rc4-w20.ryxdi "$WOL/databases/ryxdi/wol3_rc4-w20.ryxdi/manifest.toml" \
                              "$WOL/databases/ryxdi/wol3_rc4-w20.ryxdi/buckets.parquet"
for i in $(seq 0 13); do
  wget -c -P wol3_rc4-w20.ryxdi/inverted "$WOL/databases/ryxdi/wol3_rc4-w20.ryxdi/inverted/shard.$i.parquet"
done
```

Expected output: `manifest.toml`, `buckets.parquet` and 14 files `shard.0.parquet` to `shard.13.parquet`.

Check the index:

```bash
rype index stats -i wol3_rc4-w20.ryxdi
```

Expected output: index statistics. They include the lines `K: 64`, `Window (w): 20` and `Buckets: 1000`.

### Step 3. Classify each read

```bash
rype classify run -i wol3_rc4-w20.ryxdi -1 S1_R1.fq.gz -2 S1_R2.fq.gz -t 0.1 -o S1.rype.tsv
```

`-t` is the minimum score. The score is the fraction of a read's minimizers that match a bucket.
A lower value finds more hits. A higher value is more strict.

Expected output: `S1.rype.tsv`. Each line has a read ID, a bucket name, and a score.

To keep only the best bucket per read, add `--best-hit`.

### Step 4. Count reads per bucket

```bash
cut -f2 S1.rype.tsv | grep '^bucket_' | sort | uniq -c | sort -rn | head
```

Expected output: the 10 buckets with the most read hits, with their counts.

### Step 5. List the genomes in a bucket

Download the bucket list once:

```bash
wget -c "$WOL/databases/manifests/wol3_rc4/assignments.tsv"
```

Then list the genomes of one bucket, for example `bucket_166`:

```bash
awk -F'\t' '$2==166' assignments.tsv | head
```

Expected output: genome IDs in bucket 166, with their bucket number and lineage.

---

## More information

- [sylph documentation](https://sylph-docs.github.io/)
- [GSearch](https://github.com/jianshu93/gsearch)
- [krepp](https://github.com/bo1929/krepp) and its [wiki](https://github.com/bo1929/krepp/wiki)
- [RYpe](https://github.com/the-miint/rype)
- [WoL3 FTP README](https://ftp.microbio.me/wol3/wol3_rc4_ftp/README.md)

---
title: Align reads and make profiles
description: Align metagenomic reads to WoL3 with Bowtie2 or Minimap2, then make taxonomic and per-genome profiles with Woltka.
order: 1
---

# Align reads and make profiles

This manual shows how to align sequencing reads to the WoL3 genomes.
Then it shows how to turn the alignments into profiles with Woltka.

## Terms on this page

- **Read**: one DNA sequence from a sequencer.
- **Index**: a prebuilt file that an aligner uses to search the genomes quickly.
- **Bucket**: one of 1,000 groups of WoL3 genomes. Each bucket has its own index. See [About the buckets](#about-the-buckets).
- **SAM (Sequence Alignment/Map)**: a text format for alignments. One line is one hit of one read to one genome.
- **Profile**: a table of counts. Rows are genomes or taxa. Columns are samples.
- **OGU (operational genomic unit)**: one reference genome used as a feature in a profile. An OGU profile counts reads per WoL3 genome, with no taxonomy.
- **BIOM**: a file format for profile tables, used by QIIME 2.
- **Short reads**: Illumina reads, about 100–300 bases. **Long reads**: PacBio or Nanopore reads, thousands of bases.

## Which aligner to use

| Your reads | Aligner | Index on the FTP | Size |
|---|---|---|---|
| Short reads (Illumina) | Bowtie2 | `databases/bowtie2/wol3_rc4/`, 1,000 buckets | about 1 TB in total, 0.2–2.5 GB per bucket |
| PacBio HiFi long reads | Minimap2 | `databases/minimap2/wol3_rc4/sharded/`, 1,000 buckets | about 1.2 TB in total, 0.2–3 GB per bucket |
| PacBio HiFi long reads | Minimap2 | `databases/minimap2/wol3_rc4/single/`, one file | about 1.4 TB in one file |

The Minimap2 indexes use the HiFi preset (`map-hifi`, k=19, w=19).
You cannot change these index settings when you align.

## About the buckets

WoL3 has 196,062 genomes.
One index for all of them is very large.
So WoL3 splits the genomes into 1,000 buckets, `bucket_000` to `bucket_999`.
Each bucket has 196 or 197 genomes.
Each bucket is a complete index on its own.

- A smaller index needs less memory.
- You can align to many buckets at the same time, for example as separate jobs on a cluster.
- Bucket *N* has the same genomes in Bowtie2, in both Minimap2 sets, in the RYpe index, and in the manifest.
- The file `databases/manifests/wol3_rc4/assignments.tsv` lists the bucket of every genome.
- In this release, most buckets hold genomes from only one phylum.

To profile a sample against all of WoL3, align it to **all 1,000 buckets**.
Then combine the alignments of the sample into one file, and sort it by read name.
Woltka needs all hits of one read on adjacent lines.
If the hits of one read are in different places, Woltka counts the read more than once.

Do **not** run Woltka on each bucket and then add the tables with `woltka merge`.
This counts a read once for every bucket it hits.

To align to fewer buckets, you can first find the buckets that your reads hit with RYpe.
See [Optional: align only to the buckets that your reads hit](#optional-align-only-to-the-buckets-that-your-reads-hit).

<!-- TODO: verify with the WoL3 team that "align to every bucket, concatenate, sort by read name, then Woltka" is the recommended way to combine bucket results. With -k 16 per bucket, one read can get more than 16 hits in total, so results can differ from one whole-set index. -->

## Part 1: Prepare

### Step 1. Install the tools

```bash
conda install -c bioconda bowtie2 minimap2
pip install woltka
```

Check the versions:

```bash
bowtie2 --version | head -1
minimap2 --version
woltka --version
```

Expected output: one version line from each tool, for example `woltka, version 0.1.7`.

### Step 2. Set the release address

```bash
WOL=https://ftp.microbio.me/wol3/wol3_rc4_ftp
mkdir -p wol3 && cd wol3
```

Expected output: none. You are now in the new `wol3` folder.
Run all later commands in this folder.

### Step 3. Download the taxonomy, the tree, and the bucket list

```bash
wget -c "$WOL/taxonomy/taxonomy.txt" "$WOL/phylogeny/tree.nwk" "$WOL/databases/manifests/wol3_rc4/assignments.tsv"
```

Expected output: `wget` saves three files: `taxonomy.txt` (about 28 MB), `tree.nwk` (about 6 MB) and `assignments.tsv` (about 28 MB).

Check the files:

```bash
wc -l taxonomy.txt assignments.tsv
```

Expected output:

```
  196062 taxonomy.txt
  196063 assignments.tsv
```

`assignments.tsv` has one more line because it has a header.

To find the bucket of one genome, run:

```bash
awk -F'\t' '$1=="G000005825"' assignments.tsv
```

Expected output: the genome ID, its bucket number (`166`), and its lineage.

## Part 2: Align short reads with Bowtie2

In this part, your sample is `S1` with the paired-end files `S1_R1.fq.gz` and `S1_R2.fq.gz`.
Change the names to match your files.

### Step 4. Download one Bowtie2 bucket to test

```bash
mkdir -p bt2/bucket_000
for f in index.1.bt2 index.2.bt2 index.3.bt2 index.4.bt2 index.rev.1.bt2 index.rev.2.bt2; do
  wget -c -P bt2/bucket_000 "$WOL/databases/bowtie2/wol3_rc4/bucket_000/$f"
done
```

Expected output: six files in `bt2/bucket_000/`, about 520 MB in total.

### Step 5. Download all 1,000 Bowtie2 buckets

This downloads about 1 TB.
Check your free disk space first.

```bash
for b in $(seq -f "%03g" 0 999); do
  mkdir -p bt2/bucket_$b
  for f in index.1.bt2 index.2.bt2 index.3.bt2 index.4.bt2 index.rev.1.bt2 index.rev.2.bt2; do
    wget -c -q -P bt2/bucket_$b "$WOL/databases/bowtie2/wol3_rc4/bucket_$b/$f"
  done
done
```

Expected output: none on screen (`-q` makes `wget` quiet).
Check the result:

```bash
ls bt2/*/index.1.bt2 | wc -l
```

Expected output: `1000`.
If the number is lower, run the download loop again. The `-c` option continues partial files.

### Step 6. Align one sample to every bucket

These are the Bowtie2 settings that Woltka recommends (the SHOGUN protocol).
They keep up to 16 hits per read with about 95% identity or higher.
The `cut` and `sed` commands remove the read sequences to make the files smaller.

```bash
mkdir -p aln/S1
for b in $(seq -f "%03g" 0 999); do
  bowtie2 -p 8 -x bt2/bucket_$b/index -1 S1_R1.fq.gz -2 S1_R2.fq.gz \
    --very-sensitive --no-head --no-unal \
    -k 16 --np 1 --mp "1,1" --rdg "0,1" --rfg "0,1" --score-min "L,0,-0.05" \
    2> aln/S1/bucket_$b.log \
    | cut -f1-9 | sed 's/$/\t*\t*/' | gzip > aln/S1/bucket_$b.sam.gz
done
```

Expected output: none on screen.
Each bucket gives one `.sam.gz` file and one `.log` file.
The last line of each log shows the alignment rate:

```bash
tail -n 1 aln/S1/bucket_000.log
```

Expected output: a line like `0.52% overall alignment rate`.
The rate in one bucket is often low, because one bucket has only about 196 genomes.

On a cluster, run the buckets as separate jobs. Each job runs one `bowtie2` command.

### Step 7. Combine and sort the alignments of the sample

```bash
mkdir -p merged
zcat aln/S1/bucket_*.sam.gz | LC_ALL=C sort -k1,1 | gzip > merged/S1.sam.gz
```

Expected output: none on screen. The file `merged/S1.sam.gz` now has all hits of `S1`, sorted by read name.

Check how many genomes have hits:

```bash
zcat merged/S1.sam.gz | cut -f3 | sort -u | wc -l
```

Expected output: one number, the count of WoL3 genomes with at least one hit.

Repeat Steps 6 and 7 for each sample.
Put one file per sample in `merged/`. Woltka uses the file name as the sample ID.

Go to [Part 4](#part-4-make-profiles-with-woltka).

## Part 3: Align long reads with Minimap2

In this part, your sample is `S1` with PacBio HiFi reads in `S1.hifi.fq.gz`.
Choose **Option A** (sharded) or **Option B** (single).

### Option A: sharded index (1,000 buckets)

#### Step 8A. Download the shards

This downloads about 1.2 TB.

```bash
mkdir -p mm2
for b in $(seq -f "%03g" 0 999); do
  wget -c -q -P mm2 "$WOL/databases/minimap2/wol3_rc4/sharded/bucket_$b.mmi"
done
ls mm2/*.mmi | wc -l
```

Expected output: `1000`.

#### Step 9A. Align one sample to every shard

Minimap2 cannot skip the SAM header or unaligned reads.
The `awk` command removes them.

```bash
mkdir -p aln/S1
for b in $(seq -f "%03g" 0 999); do
  minimap2 -t 8 -ax map-hifi mm2/bucket_$b.mmi S1.hifi.fq.gz 2> aln/S1/bucket_$b.log \
    | awk '!/^@/ && $3 != "*"' | cut -f1-9 | sed 's/$/\t*\t*/' | gzip > aln/S1/bucket_$b.sam.gz
done
```

Expected output: none on screen.
The last line of each log starts with `[M::main] Real time:`.

#### Step 10A. Combine and sort the alignments of the sample

```bash
mkdir -p merged
zcat aln/S1/bucket_*.sam.gz | LC_ALL=C sort -k1,1 | gzip > merged/S1.sam.gz
```

Expected output: none on screen. The file `merged/S1.sam.gz` has all hits of `S1`.

### Option B: single index

The single index is one file of about 1.4 TB.
It has several parts inside, because it is too large to load at once.
Minimap2 aligns the reads to each part in turn.
Use `--split-prefix` so that Minimap2 merges the results of all parts correctly.
This option writes temporary files with the given prefix.

<!-- TODO: verify the number of parts in wol3_rc4-hifi-all.mmi and the peak memory per part. The first part holds 2,221 genomes (read from the file header). -->

#### Step 8B. Download the single index

```bash
mkdir -p mm2
wget -c -P mm2 "$WOL/databases/minimap2/wol3_rc4/single/wol3_rc4-hifi-all.mmi"
```

Expected output: `wget` saves `mm2/wol3_rc4-hifi-all.mmi` (about 1.4 TB).

#### Step 9B. Align one sample

```bash
mkdir -p merged
minimap2 -t 16 -ax map-hifi --split-prefix=tmp_S1 mm2/wol3_rc4-hifi-all.mmi S1.hifi.fq.gz 2> S1.mm2.log \
  | awk '!/^@/ && $3 != "*"' | cut -f1-9 | sed 's/$/\t*\t*/' | gzip > merged/S1.sam.gz
```

Expected output: none on screen.
The last line of `S1.mm2.log` starts with `[M::main] Real time:`.
Minimap2 writes all hits of one read together, so you do not need to sort.

## Part 4: Make profiles with Woltka

The folder `merged/` now has one alignment file per sample.

### Step 11. Make a per-genome (OGU) profile

```bash
woltka classify -i merged -o ogu.biom
```

Expected output: Woltka prints its progress and ends with `Task completed.`
The file `ogu.biom` has one row per WoL3 genome ID and one column per sample.

If one read hits *k* genomes, Woltka gives each genome 1/*k* of the read.
To get a plain-text table instead of BIOM, add `--to-tsv` and use the name `ogu.tsv`.

### Step 12. Make taxonomic profiles

```bash
woltka classify -i merged --lineage taxonomy.txt --rank phylum,genus,species -o taxa
```

Expected output: Woltka ends with `Task completed.`
The folder `taxa/` has three files: `phylum.biom`, `genus.biom` and `species.biom`.

Each feature is a full lineage, for example
`d__Archaea;p__Nanobdellota;c__Nanobdellia;o__Woesearchaeales;f__GCA-2686295;g__GCA-2686295;s__GCA-2686295 sp018819065`.

To let Woltka choose the lowest rank that fits each read, use `--rank free`.

## Part 5: Use the tree for diversity analysis

Use the OGU profile and `tree.nwk` in [QIIME 2](https://qiime2.org/), a microbiome analysis platform.
Install QIIME 2 first. Follow the instructions on its website.
QIIME 2 calculates UniFrac (a distance between samples that uses the tree) and Faith's PD (phylogenetic diversity of one sample).
`tree.nwk` has branch lengths and no internal labels. It is the right tree file for these metrics.

### Step 13. Import the table and the tree into QIIME 2

```bash
qiime tools import --type 'FeatureTable[Frequency]' --input-path ogu.biom --output-path ogu.qza
qiime tools import --type 'Phylogeny[Rooted]' --input-path tree.nwk --output-path tree.qza
```

Expected output: two lines, `Imported ogu.biom as ... to ogu.qza` and `Imported tree.nwk as ... to tree.qza`.

### Step 14. Calculate diversity metrics

You need a sample metadata file, `metadata.tsv`.
Choose a sampling depth that most of your samples reach. The example uses 10,000 reads.

```bash
qiime diversity core-metrics-phylogenetic \
  --i-phylogeny tree.qza \
  --i-table ogu.qza \
  --p-sampling-depth 10000 \
  --m-metadata-file metadata.tsv \
  --output-dir core-metrics
```

Expected output: QIIME 2 lists the saved files.
The folder `core-metrics/` has, among others, `faith_pd_vector.qza`, `unweighted_unifrac_distance_matrix.qza` and `weighted_unifrac_distance_matrix.qza`.

## Optional: align only to the buckets that your reads hit

RYpe is a fast read classifier.
The WoL3 RYpe index uses the same 1,000 buckets.
RYpe can tell you which buckets your reads hit.
Then you align only to those buckets in Step 6 or Step 9A.

1. Download the RYpe index and install RYpe. See [Genome search: RYpe](/manuals/genome-search#rype-find-which-buckets-your-reads-hit).

2. Classify the reads:

   ```bash
   rype classify run -i wol3_rc4-w20.ryxdi -1 S1_R1.fq.gz -2 S1_R2.fq.gz -t 0.1 -o S1.rype.tsv
   ```

   Expected output: `S1.rype.tsv`, with one line per read and bucket hit: read ID, bucket name, score.

3. List the buckets with hits:

   ```bash
   cut -f2 S1.rype.tsv | grep '^bucket_' | sort -u > S1.buckets.txt
   wc -l S1.buckets.txt
   ```

   Expected output: the number of buckets with at least one hit.

4. In Step 6 (or Step 9A), loop over these buckets only. Replace the first line of the loop with:

   ```bash
   for b in $(sed 's/^bucket_//' S1.buckets.txt); do
   ```

<!-- TODO: verify with the WoL3 team which RYpe score threshold (-t) is safe for routing reads to buckets, so that few true hits are lost. 0.1 is the RYpe default. -->

## More information

- [Bowtie2 manual](https://bowtie-bio.sourceforge.net/bowtie2/manual.shtml)
- [Minimap2](https://github.com/lh3/minimap2)
- [Woltka documentation](https://github.com/qiyunzhu/woltka)
- [Woltka: alignment guide](https://github.com/qiyunzhu/woltka/blob/main/doc/align.md)
- [Woltka: OGU analysis](https://github.com/qiyunzhu/woltka/blob/main/doc/ogu.md)
- [WoL3 FTP README](https://ftp.microbio.me/wol3/wol3_rc4_ftp/README.md)

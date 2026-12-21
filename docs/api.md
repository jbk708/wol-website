# Genome API

This page describes the genome endpoints (T3). The code is in `backend/src/wol_website/genomes.py`.
Interactive docs are at `/api/docs` while the backend runs.

## Data

- The API serves the live release. This is the release an admin pinned on `/admin`, or else the
  newest release in the data directory. A release is a directory with a `manifest.json`.
  Releases sort by the `date` in `manifest.json`, then by the numbers in `version`, so
  `3.0.0-rc.10` comes after `3.0.0-rc.4`. "Newest" is the last one. The code is
  `list_releases` in `releases_api.py`, and every endpoint uses it.
  The pin is `pinned_release` in `<WOL_DATA_DIR>/settings.json`.
- The release check (`release_check.py`, T13) builds new and changed FTP releases into the data
  directory every 6 hours. See `deploy/README.md`, section 2.
- The data directory is `WOL_DATA_DIR`. The default is `data/` at the repository root.
- At the first request, the backend loads `genomes.parquet` into an in-memory DuckDB database and builds
  the release breakdown (about 0.8 s).
  Each request checks which release is live and the time of its `manifest.json`. When either one
  changes (a new pin, a new release, or a new ingest of the same release), the next request loads
  the new data. No restart is needed, and the ingest does not need to tell the backend.
- Each request uses its own DuckDB cursor on that database. A cursor is safe to use from one thread.
  One shared connection is not safe for uvicorn's worker threads.

## Column names

The API uses the column names of `genomes.parquet` (see [metadata-columns.md](metadata-columns.md)),
except for these columns. Their file names are awkward in URLs and JSON. Every endpoint uses the API name.

| File name | API name |
|-----------|----------|
| `checkm2-completeness` | `checkm2_completeness` |
| `checkm2-contamination` | `checkm2_contamination` |
| `checkm2-quality-score` | `checkm2_quality_score` |
| `5S_counts` | `rrna_5s_count` |
| `16S_counts` | `rrna_16s_count` |
| `23S_counts` | `rrna_23s_count` |

The mapping is `API_NAMES` in `genomes.py`.

## Filters

`/api/genomes`, `/api/genomes/export` and `/api/genomes/facets` take the same filters. All filters combine with AND.

| Parameter | Match |
|-----------|-------|
| `q` | Text. Case-insensitive substring of `genome_id`, `assembly_accession`, `organism_name`, or any rank name. |
| `domain`, `phylum`, `class`, `order`, `family`, `genus`, `species` | Exact rank name (case-sensitive). |
| `assembly_level`, `source`, `refseq_category` | Exact value. Repeat the parameter to match any of several values. |
| `in_wol2` | `true` or `false`. |
| `min_<column>`, `max_<column>` | Inclusive range. Genomes with a null value never match. |

Range columns: `checkm2_completeness`, `checkm2_contamination`, `checkm2_quality_score`,
`fcs_fraction_contaminated`, `genome_length`, `genome_size_ungapped`, `gc_percent`, `contig_count`,
`scaffold_count`, `replicon_count`, `total_gene_count`, `protein_coding_gene_count`, `marker_gene_cts`,
`rrna_5s_count`, `rrna_16s_count`, `rrna_23s_count`.

Example: `/api/genomes?phylum=Bacillota&min_checkm2_completeness=90&assembly_level=Contig&assembly_level=Scaffold`

## Endpoints

### `GET /api/release`

The live release manifest without the column list: `name` (directory), `version`, `release`,
`date`, `source_url`, `genome_count`, `rank_counts`, `ingested_at`. Also `pinned`: `true` when an
admin pinned this release, `false` when it is the newest release. `domain_genome_counts` gives the
number of genomes in each domain, for example `{"Archaea": 3918, "Bacteria": 192144}`.

### `GET /api/release/breakdown`

Counts for the home page. The backend builds them once when it loads a release (about 0.2 s on
`wol3_rc4`) and keeps them with the release, so a request takes a few milliseconds.
The code is in `backend/src/wol_website/breakdown.py`.

| Key | Content |
|-----|---------|
| `genome_count` | The number of genomes. |
| `ranks` | `[{rank, count}]` for `phylum` to `species`: the number of distinct names at that rank. |
| `top_phyla` | The 12 phyla with the most genomes: `{name, genome_count, genus_count, species_count}`. |
| `other_phyla` | All other phyla together: `{phylum_count, genome_count}`. Genomes with no phylum are not counted. |
| `assembly_level` | `[{value, count}]`. Order: `Complete Genome`, `Chromosome`, `Scaffold`, `Contig`, then other values. A null `value` (no level) is last. |
| `source` | `[{value, count}]`. Order: `refseq`, `genbank`, then other values. A null `value` (no source) is last. |
| `checkm2_completeness` | `{bins, no_value}`. `bins` is `[{min, max, count}]`: below 90, 90–95, 95–99, 99 or more. `no_value` is the number of genomes with no CheckM2 value. |
| `checkm2_contamination` | The same shape. Bins: below 1, 1–2, 2–5, 5 or more. |

A bin holds values with `min <= value < max`. A null `min` or `max` means no limit on that side.
Every `wol3_rc4` genome has completeness of 90 or more and contamination below 5, so the bins split
that range. The bins below 90 and at 5 or more are there for releases with other values.

### `GET /api/releases`

`{"releases": [...]}`: the releases with data, oldest first, in the order above.

### `GET /api/releases/{release}/files`

The file listing (`files.json`) of one release. 404 when the release or its listing is missing.

### `GET /api/genomes`

Search. Takes the filters and:

- `sort`: any column name. Default `genome_id`. An unknown name returns 422.
- `direction`: `asc` (default) or `desc`. Nulls sort last. Ties sort by `genome_id`.
  The name is `direction`, not `order`, because `order` is the rank filter.
- `page`: from 1. A page past the end returns no rows.
- `page_size`: 1 to 500. Default 50.
- `columns`: repeat to choose columns, in this order. Default: all columns.

Response: `{"total": 1508, "page": 1, "page_size": 50, "rows": [{...}]}`

### `GET /api/genomes/{genome_id}`

One genome. The ID must match `^[GH]\d{9}$` (else 422). An unknown ID returns 404.

Response: `genome` (all columns), `lineage` (7 items of `{rank, name}`; `name` is null for an empty rank),
`links.ncbi_assembly` (NCBI Datasets page), and `links.release_files` (release-wide FTP files that hold this genome's row).

### `GET /api/genomes/export`

The search result as a file. Takes the filters, `sort`, `direction`, `columns`, and `format` (`tsv` or `csv`, default `tsv`).
The `/genomes` page sends `columns` for the TSV and CSV links (the columns in the table) and no
`columns` for the "All columns" link. The response streams all matching rows. There is no row limit: the full table is about 196,000 rows
(144 MB as TSV, about 5 s), and memory use stays flat. Null values are empty cells.

### `GET /api/genomes/facets`

Value counts for the sidebar, under the current filters. Keys: `assembly_level`, `source`,
`refseq_category`, `in_wol2`, and each rank. Each key holds `[{value, count}]`, largest count first.
Ranks show the top 20 values. Null values are not counted.
Each facet ignores its own filter, so the sidebar can still show the other values of that facet.
The sidebar uses the rank facets as the first options of each rank filter. It does not show
`refseq_category`, and it has no range (`min_`/`max_`) filters. The API still accepts both.

### `GET /api/genomes/suggest?q=`

Up to 10 suggestions for the search bar: `[{kind, value, rank, genome_count}]`.

- `kind: "genome"`: `q` is the start of a genome ID (for example `G0000058`). `rank` and `genome_count` are null.
- `kind: "taxon"`: a rank name that contains `q`. Names that start with `q` come first, then larger taxa.

`rank` (optional, one of the seven ranks, else 422) returns only taxa at that rank and no genome IDs.
The rank filters in the `/genomes` sidebar use it, for example `/api/genomes/suggest?q=esch&rank=genus`.
`genome_count` counts all genomes in the taxon, without the other filters.

## Speed

Measured on `wol3_rc4` (196,062 genomes) with 40 requests each, through the FastAPI test client:

| Query | p50 | p95 |
|-------|----:|----:|
| `/api/genomes` (no filters) | 32 ms | 34 ms |
| `/api/genomes?q=escherichia` | 78 ms | 100 ms |
| `/api/genomes?q=bact&sort=genome_length&direction=desc` | 56 ms | 66 ms |
| `/api/genomes?phylum=…&min_checkm2_completeness=90&max_checkm2_contamination=5&sort=checkm2_quality_score` | 41 ms | 45 ms |
| `/api/genomes?sort=organism_name&page=3000` | 227 ms | 252 ms |
| `/api/genomes/facets` | 125 ms | 156 ms |
| `/api/genomes/facets?q=coli&min_genome_length=1000000` | 105 ms | 126 ms |
| `/api/genomes/suggest?q=esch` | 25 ms | 28 ms |
| `/api/genomes/G000005825` | 18 ms | 20 ms |

## Taxonomy endpoints (T5)

The code is in `backend/src/wol_website/taxonomy.py`. It reads the same in-memory `genomes` table.

A taxon is a rank and a name. A taxon counts every genome with that name at that rank,
so its `genome_count` equals the `total` of `/api/genomes?{rank}={name}`.

### `GET /api/taxonomy`

The domains: `{genome_count, children}`. Each child is `{rank, name, genome_count, child_count}`.
`child_count` is the number of names at the next rank. Children sort by `genome_count`, largest first.

### `GET /api/taxonomy/{rank}/{name}`

`rank` is one of `domain`, `phylum`, `class`, `order`, `family`, `genus`, `species` (else 422).
URL-encode `name` (for example `species/Vibrio%20cholerae`). An unknown name at that rank returns 404.

Response:

- `rank`, `name`, `genome_count`.
- `lineage`: the parents, from domain down, as `{rank, name}`. A few names (for example the genus
  `Clostridium`) sit under more than one parent. `lineage` shows the parents with the most genomes.
- `next_rank`: the rank of the children. Null for species.
- `children`: as in `/api/taxonomy`. `child_count` is null when the children are species.
- `unclassified_count`: genomes in this taxon with no name at `next_rank`.
  `genome_count` = sum of the children's `genome_count` + `unclassified_count`.
- `representatives`: null except for species. For a species: `n_wol3_99ani_representatives`, and
  `genomes`, the 10 genomes with the highest `checkm2_quality_score`. Each genome has `genome_id`,
  `assembly_accession`, `organism_name`, `assembly_level`, `genome_length`, `checkm2_completeness`,
  `checkm2_contamination`, `checkm2_quality_score`.

Speed on `wol3_rc4` (40 requests each, FastAPI test client):

| Query | p50 | p95 |
|-------|----:|----:|
| `/api/taxonomy` | 33 ms | 37 ms |
| `/api/taxonomy/domain/Bacteria` (101 phyla) | 45 ms | 50 ms |
| `/api/taxonomy/phylum/Bacillota` | 33 ms | 36 ms |
| `/api/taxonomy/family/Enterobacteriaceae` | 32 ms | 34 ms |
| `/api/taxonomy/genus/Clostridium` | 26 ms | 28 ms |
| `/api/taxonomy/species/Helicobacter%20pylori` | 28 ms | 31 ms |

## Crawler and LLM files (T9)

The code is in `backend/src/wol_website/crawlers.py` and `site_pages.py`.
`WOL_SITE_URL` sets the site URL in these files. The default is `https://weboflife3.org`.

| Path | Content |
|------|---------|
| `/robots.txt` | Blocks `/api/` (except the cheap single-record reads that pages call), `/genomes?` search URLs and `/admin`. Points to the FTP site, `/llms.txt` and the sitemap. |
| `/llms.txt` | Release summary, genome ID scheme, download commands, every file URL from `files.json`, and links to the manuals as markdown. |
| `/llms-full.txt` | `/llms.txt` and then every content page as markdown. |
| `/<page>.md` | One content page as markdown, for example `/manuals/alignment.md`. HTML comments are removed. |
| `/sitemap.xml` | A sitemap index. Each `/sitemaps/<n>.xml` holds up to 50,000 URLs: content pages, all taxa, and all genome pages. |

When the backend serves `index.html` (only with `WOL_STATIC_DIR`), it adds the page title,
description, canonical link and Open Graph tags. Content pages also get their HTML inside
`<div id="root">` and the page JSON in `<script id="initial-page">`, so React shows the same text
on its first render. Genome and taxon pages get a one-paragraph summary. Unknown genomes and taxa
return status 404. The home and downloads pages get a schema.org `Dataset` record (JSON-LD).

## Admin endpoints (T8)

The code is in `backend/src/wol_website/auth.py` and `admin_api.py`.

Sign-in uses the GitHub OAuth web flow. OAuth means Open Authorization.

| Endpoint | Use |
|----------|-----|
| `GET /api/auth/login` | Redirects to GitHub. Returns 503 when the OAuth settings are missing. |
| `GET /api/auth/callback` | GitHub sends the user back here. Checks `state`, reads the GitHub login, sets the session cookie. |
| `POST /api/auth/logout` | Clears the session cookie. |
| `GET /api/auth/me` | `login_enabled`, `login`, `admin`, and `csrf_token` for the admin page. |
| `GET /api/announcement` | Public. The banner text and its HTML. Both are `""` when there is no banner. |

Every `/api/admin/...` endpoint returns 401 without a session and 403 for a GitHub user who is not
in `WOL_ADMINS`. A `PUT` or `POST` also needs the header `X-CSRF-Token` with the `csrf_token`
from `/api/auth/me`. CSRF means cross-site request forgery.

| Endpoint | Use |
|----------|-----|
| `GET /api/admin/pages/{path}` | The markdown text of a page. |
| `PUT /api/admin/pages/{path}` | Body `{"text": ...}`. Saves or creates a page. The front matter needs a `title`. |
| `POST /api/admin/preview` | Body `{"text": ...}`. Renders markdown like `/api/content/{path}`. |
| `GET /api/admin/history?path=` | Older versions of a page, newest first. |
| `POST /api/admin/history/restore` | Body `{"path": ..., "version": ...}`. Saves that version as the page. |
| `PUT /api/admin/announcement` | Body `{"text": ...}`. Empty text removes the banner. |
| `GET /api/admin/release` | `pinned`, `live`, and the `releases` that have data. |
| `PUT /api/admin/release` | Body `{"release": "wol3_rc4_ftp"}` pins a release; `{"release": null}` removes the pin. |
| `GET /api/admin/release-status` | The release check status: `<WOL_DATA_DIR>/release_state.json`. |

`release-status` returns `checked_at` (last check), `error` (the check could not read the FTP
site), and `releases`. Each release has `checked_at`, `version_txt` (the `version.txt` of the last
successful build), `rebuilt_at`, `error`, and `failed_at`. Before the first check, the response
is `{"checked_at": null, "error": null, "releases": {}}`.

Page paths use lowercase letters, digits, and hyphens, with `/` between folders, for example
`manuals/alignment`. Each save keeps the old text in `<WOL_CONTENT_DIR>/.history/<path>/`.

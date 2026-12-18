# Tickets

One ticket per PR. Move completed tickets to **## Done**.

Data source: https://ftp.microbio.me/wol3/wol3_rc4_ftp/ (release `wol3_rc4`, 3.0.0-rc.4).

---

## Open

### T10: Container build and deployment
**Description:** Ship the site to kl-remote and take over weboflife3.org from the Jekyll container.

**Deliverables:**
- [x] Multi-stage Dockerfile (frontend build + backend), read-only root filesystem, non-root user
- [x] GHCR publish workflow on push to main
- [x] `compose.yml` + update timer on kl-remote, following `wol/deploy/`
- [ ] Persistent volumes for release data and admin content
- [x] Cutover plan with rollback to the Jekyll image
- [x] `.claude/agents/deployer.md` and `diagnostics.md` placeholders filled in

**Dependencies:** T4, T6, T7

**Status:** Build part done; not deployed. Done: FastAPI serves the built frontend from
`WOL_STATIC_DIR` with SPA fallback; `Dockerfile` and `.dockerignore`; `.github/workflows/publish.yml`
(`:main` and `:sha-<short>`); `deploy/` (compose, update timer, data build script, README with
install, data build, update, cutover, and rollback steps). Release data uses the `/data` volume.
Remaining: first install on kl-remote, the cloudflared cutover (`deploy/README.md` section 4),
and a volume for admin content (with T8; `content/` is baked into the image for now).

---

### T11: Link the old site
**Description:** Point biocore.github.io/wol at the new site.

**Deliverables:**
- [ ] PR to the WoL1/WoL2 site adding a prominent WoL3 link and banner

**Dependencies:** T10

---

### T12 (stretch): Phylogeny viewer
**Description:** Browse the WoL3 tree in the browser.

**Deliverables:**
- [ ] Evaluate Empress vs a lightweight viewer for a 196k-tip tree (likely collapsed to genus or family)
- [ ] Link taxa and genomes between the tree and the genome browser

**Dependencies:** T5

---

## Done

<!-- Move tickets here once merged. Keep the T{N} prefix. -->

### T13: Automatic rebuild on new releases
**Description:** Detect a new or updated release on the FTP and rebuild the site data without manual steps.

**Deliverables:**
- [x] Scheduled check (systemd timer on kl-remote) that reads the FTP `wol3/` listing and each release's `version.txt`
- [x] When a new release appears, or a known release's `version.txt` changes, run the T2 ingest and regenerate the T6 file listings
- [x] New releases become the default automatically unless an admin has pinned a release (T8)
- [x] A failed ingest leaves the current data live and logs the error; the admin page shows the last check, last rebuild, and any error
- [x] Tests cover change detection with a fake FTP listing

**Dependencies:** T2, T6, T10

**Status:** Done. `python -m wol_website.release_check --out /data` compares each FTP release's
`version.txt` with `<data>/release_state.json` and rebuilds new or changed releases (ingest, then
file listing). A failed build keeps the old data and records the error. A lock file (`flock`)
allows one run at a time. Releases sort by manifest date, then version (rc.10 after rc.4),
everywhere. `wol-website-release-check.timer` runs it every 6 hours on kl-remote. The admin page
shows `GET /api/admin/release-status`. See `deploy/README.md`, section 2.

---

### T8: Admin access and content editing
**Description:** Let a small set of lab admins update site content without a code change.

**Deliverables:**
- [x] GitHub OAuth; admins come from an allowlist of GitHub usernames in config (`jbk708`, `sherlyn99`)
- [x] Admin UI to edit content pages (markdown + live preview) and a site-wide announcement banner
- [x] Admin action to pin the default release or roll back to an earlier one (overrides T13's auto-switch)
- [x] Content stored on a persistent volume, with an edit history
- [x] Tests cover authorization (non-admins are rejected on every admin route)

**Dependencies:** T7

---

### T9: LLM and crawler friendliness
**Description:** Point bulk-data agents at the FTP instead of scraping the site.

**Deliverables:**
- [x] `robots.txt`: allow content pages, disallow paginated search and export endpoints, point to `llms.txt` and the sitemap
- [x] `llms.txt` (and `llms-full.txt`): release summary, FTP layout, direct file URLs, ID scheme, example download commands
- [x] `sitemap.xml` covering content, taxon, and genome detail pages
- [x] schema.org `Dataset` JSON-LD on the home and download pages
- [x] Server-rendered or prerendered HTML for content pages so non-JS crawlers can read them

**Dependencies:** T6, T7

**Status:** Done. `/robots.txt`, `/llms.txt`, `/llms-full.txt`, `/<page>.md`, and a sitemap index
(`/sitemap.xml` with `/sitemaps/<n>.xml`, 50,000 URLs each, every content page, taxon and
genome). In production the backend adds title, description, canonical, Open Graph and the page
text to `index.html`, plus a schema.org `Dataset` on the home and downloads pages. See
`docs/api.md`. `WOL_SITE_URL` sets the site URL.

---

### T4: Genome browser UI
**Description:** The searchable genome table and the per-genome detail page.

**Deliverables:**
- [x] Search bar with autocomplete on taxon names and genome IDs
- [x] Filter sidebar (ranks, QC ranges), sortable paginated table, column picker
- [x] Shareable URLs (query state in the URL)
- [x] Genome detail page: metadata, lineage breadcrumbs, NCBI link, FTP links
- [x] Export button wired to the export endpoint

**Dependencies:** T3

---

### T5: Taxonomy browser
**Description:** Navigate the WoL3 taxonomy from domain to species with genome counts.

**Deliverables:**
- [x] `GET /api/taxonomy/{rank}/{name}`: children with counts, parent lineage
- [x] Tree / drill-down UI; each taxon links to a pre-filtered genome search
- [x] Taxon pages show representative genomes

**Dependencies:** T3

---

### T7: Content pages and manuals
**Description:** Port the WoL3 docs from the Jekyll site and write the user manuals.

**Deliverables:**
- [x] Markdown-rendered content pages, stored as files the admin editor (T8) can update
- [x] Home page: what WoL3 is, release stats, quick links
- [x] Port content from `wol/wol3.md` (what it is, how it was made, citation)
- [x] Alignment manual: Bowtie2 (1,000 bucketed indexes), Minimap2 (single and sharded), Woltka profiling
- [x] Genome search manual: GSearch, sylph (95/99 ANI), krepp placement, RYpe
- [x] Links to WoL1/WoL2 pages and the old site
- [x] All text follows the writing style in `CLAUDE.md`: simple technical English, short sentences, numbered steps with copy-paste commands

**Dependencies:** T1

---

### T3: Genome search API
**Description:** Query endpoints for genome metadata search.

**Deliverables:**
- [x] `GET /api/genomes`: free-text search (genome ID, NCBI accession, taxon name), filters on any rank and QC ranges (completeness, contamination, length, etc.), sort, pagination
- [x] `GET /api/genomes/{id}`: full record with lineage and FTP links
- [x] `GET /api/genomes/export`: TSV/CSV of the current query result
- [x] `GET /api/release`: release manifest and summary counts
- [x] `GET /api/genomes/facets` and `GET /api/genomes/suggest` for the T4 sidebar and search bar
- [x] Response times under 300 ms on the full 196k-row table (see `docs/api.md`)

**Dependencies:** T2

---

### T6: Download page
**Description:** A guide to every file in the FTP release, so users don't have to browse a raw directory listing.

**Deliverables:**
- [x] Per-directory sections (genomes, proteins, metadata, taxonomy, phylogeny, function, databases) with descriptions, sizes, and direct links
- [x] Copy-paste `wget` / `rsync` / `lftp` commands for single files and whole directories
- [x] Release selector so the page is ready when rc5 or the stable release lands
- [x] Sizes and listings generated from the FTP at ingest time, not hand-maintained

**Dependencies:** T2

---

### T2: Release data ingest
**Description:** A script that builds versioned Parquet tables from one FTP release, for the API to query with DuckDB.

**Deliverables:**
- [x] Fetch `version.txt`, `metadata/metadata.txt` (49 columns, with QC stats), `metadata/genome_length.txt`, `metadata/genome_representatives*`, `taxonomy/taxonomy.txt`
- [x] Parse the 7-rank lineage into separate rank columns; join everything on genome ID
- [x] Write `data/<release>/genomes.parquet` plus a release manifest (version, date, counts)
- [x] Ingest is idempotent and writes to a temp dir, then swaps atomically, so a failed run never breaks the live site
- [x] Tests run against a small fixture slice, never the live FTP
- [x] Document the column dictionary (name, type, meaning) for the 49 metadata columns (45 meanings still marked TODO: confirm with the data team)

**Dependencies:** T1

---

### T1: Scaffold backend, frontend, and CI
**Description:** Set up the repo skeleton so every later ticket has a build, a test runner, and CI.

**Deliverables:**
- [x] `backend/`: FastAPI app managed with uv, `/api/health` endpoint, pytest, ruff
- [x] `frontend/`: Vite + React + TypeScript, vitest, eslint, prettier, router with placeholder pages
- [x] Dev setup: Vite proxies `/api` to the backend; one command starts both
- [x] GitHub Actions: lint + test for both on every push and PR
- [x] README Setup section filled in; `{TEST_COMMAND}` and `{LINT_COMMANDS}` filled in `.claude/agents/QA.md`

**Dependencies:** none

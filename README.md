# wol-website

Searchable web interface for **Web of Life 3 (WoL3)**: a reference phylogeny and genome
catalog of 196,062 bacterial and archaeal genomes. It replaces the Jekyll site at
[weboflife3.org](https://weboflife3.org) and is linked from
[biocore.github.io/wol](https://biocore.github.io/wol/).

All data is served from the FTP release at <https://ftp.microbio.me/wol3>. This site makes
that data findable: genome metadata search, a taxonomy browser, a download guide, and
manuals for alignment and genome search.

Similar sites: [GTDB](https://gtdb.ecogenomic.org/), [ArchaeaHQ](https://vee-lab.eu/archaeahq).

## Architecture

- `backend/`: FastAPI + DuckDB over Parquet tables built from the FTP release metadata
- `frontend/`: React + Vite + TypeScript single-page app
- Deployed as a container on kl-remote behind cloudflared (same pattern as the current
  weboflife3.org)

## Layout
- `CLAUDE.md`: agent rules, principles, workflow, formats
- `TICKETS.md`: ticket backlog (open + done)
- `.claude/agents/`: six-agent pipeline (team-lead, planner, SWE, QA, deployer, diagnostics)

## Setup

Needs [uv](https://docs.astral.sh/uv/) and Node.js 24 or newer.

```sh
make install   # install backend and frontend dependencies
make dev       # start the API on :8000 and the site on http://localhost:5173
               # port 8000 busy? use: make dev API_PORT=8765
make test      # run all tests
make lint      # run all linters and format checks
make format    # fix formatting
```

API docs are at http://localhost:5173/api/docs while `make dev` runs.

## Admin sign-in on your computer

The `/admin` page needs a GitHub OAuth app. Production uses its own app (see
[`deploy/README.md`](deploy/README.md), section 6). For local work, create a second app at
https://github.com/settings/applications/new with the callback URL
`http://localhost:5173/api/auth/callback`. Then start the site with its settings:

```sh
export GITHUB_CLIENT_ID=<client ID> GITHUB_CLIENT_SECRET=<client secret>
export WOL_SESSION_SECRET=$(openssl rand -hex 32) WOL_ADMINS=<your GitHub user>
export WOL_COOKIE_SECURE=false   # the dev site uses http, not https
make dev
```

Keep the client secret out of git and out of chat. Locally the editor changes the files in
`content/` and keeps old versions in `content/.history/` (ignored by git). Tests do not use GitHub:
they sign in by making a session cookie (`backend/tests/conftest.py`) or replace the GitHub client.

## Download file lists

The Downloads page reads `data/<release>/files.json`. Build it from the FTP site:

```sh
cd backend
uv run python -m wol_website.ftp_listing --release wol3_rc4_ftp --out ../data
```

Leave out `--release` to build the list for every release on the FTP site. The crawler sends
one HEAD request per file to get exact sizes, with at most 8 connections at a time. A
directory with more than 100 entries (for example the 1,000 Bowtie2 buckets) is saved as one
row with its file count and total size. The API reads the data directory from `WOL_DATA_DIR`
(default: `data/` next to `backend/`).

## Container

The `Dockerfile` builds one image with the API and the built frontend. In the image, the API
serves the frontend from `WOL_STATIC_DIR` (`/app/static`), reads release data from the
`/data` volume, and reads content pages from the `/content` volume. To build and run it locally:

```sh
docker build -t wol-website .
docker run --rm --read-only --tmpfs /tmp -v wol-website-data:/data -v wol-website-content:/content \
    -p 8080:8080 wol-website
```

Then open http://localhost:8080. To deploy to kl-remote, follow [`deploy/README.md`](deploy/README.md).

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
make test      # run all tests
make lint      # run all linters and format checks
make format    # fix formatting
```

API docs are at http://localhost:5173/api/docs while `make dev` runs.

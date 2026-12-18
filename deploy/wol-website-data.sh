#!/usr/bin/env bash
# Build or refresh the release data in the running container's /data volume.
# Usage: wol-website-data.sh [release]   (default: wol3_rc4_ftp)
set -euo pipefail

release=${1:-wol3_rc4_ftp}

# docker exec starts processes with umask 0000; 022 keeps the data files read-only to others.
docker exec wol-website sh -c 'umask 022 \
    && python -m wol_website.ingest --release "$1" --out /data \
    && python -m wol_website.ftp_listing --release "$1" --out /data' sh "$release"

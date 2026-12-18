#!/usr/bin/env bash
# Pull the newest ghcr.io/jbk708/wol-website image and recreate the container only if it changed.
# Run by wol-website-update.timer every 5 minutes; safe to run by hand.
set -euo pipefail

cd "${WOL_WEBSITE_DIR:-$HOME/wol-website}"

before=$(docker inspect --format '{{.Image}}' wol-website 2>/dev/null || true)
docker compose pull --quiet
docker compose up -d --remove-orphans --quiet-pull
after=$(docker inspect --format '{{.Image}}' wol-website)

if [[ "$before" != "$after" ]]; then
    rev=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' wol-website)
    echo "wol-website updated: ${before:-none} -> $after (commit ${rev:-unknown})"
    # Old :main images are left dangling by the pull; keep a week of them for quick rollback.
    docker image prune -f \
        --filter "label=org.opencontainers.image.source=https://github.com/jbk708/wol-website" \
        --filter "until=168h" >/dev/null
fi

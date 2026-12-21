#!/usr/bin/env bash
# Pull the newest ghcr.io/jbk708/wol-website image and recreate the container only if it changed.
# Run by wol-website-update.timer every 5 minutes; safe to run by hand (runs never overlap).
set -euo pipefail

cd "${WOL_WEBSITE_DIR:-$HOME/wol-website}"

# A manual run and the timer at the same moment race on the container rename and leave it
# under a temporary name. Wait for the other run instead.
exec 9>.update.lock
flock 9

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

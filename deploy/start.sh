#!/bin/sh
# Container start command. On the first start the content volume is empty: copy in the pages
# baked into the image. After that the volume holds the pages that admins edit, and the copy in
# the image is not used again.
set -eu

if [ -z "$(ls -A "$WOL_CONTENT_DIR")" ]; then
    cp -R /app/content/. "$WOL_CONTENT_DIR"/
fi
exec uvicorn wol_website.app:app --host 0.0.0.0 --port 8080

import os
from pathlib import Path

from fastapi import FastAPI

from wol_website import (
    admin_api,
    announcement,
    auth,
    content_api,
    crawlers,
    genomes,
    releases_api,
    taxonomy,
)
from wol_website.frontend_files import FrontendMiddleware
from wol_website.www_redirect import WwwRedirectMiddleware

app = FastAPI(title="Web of Life 3", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.include_router(releases_api.router)
app.include_router(genomes.router)
app.include_router(content_api.router)
app.include_router(taxonomy.router)
app.include_router(crawlers.router)
app.include_router(announcement.router)
app.include_router(auth.router)
app.include_router(admin_api.router)


@app.get("/api/health")
def read_health() -> dict[str, str]:
    return {"status": "ok"}


if static_dir := os.environ.get("WOL_STATIC_DIR"):
    app.add_middleware(FrontendMiddleware, directory=Path(static_dir))

# Added last so it runs first, before the frontend middleware.
app.add_middleware(WwwRedirectMiddleware)

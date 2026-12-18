from fastapi import FastAPI

from wol_website import content_api, genomes, releases_api, taxonomy

app = FastAPI(title="Web of Life 3", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.include_router(releases_api.router)
app.include_router(genomes.router)
app.include_router(content_api.router)
app.include_router(taxonomy.router)


@app.get("/api/health")
def read_health() -> dict[str, str]:
    return {"status": "ok"}

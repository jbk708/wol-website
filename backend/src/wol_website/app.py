from fastapi import FastAPI

from wol_website import genomes, releases_api

app = FastAPI(title="Web of Life 3", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.include_router(releases_api.router)
app.include_router(genomes.router)


@app.get("/api/health")
def read_health() -> dict[str, str]:
    return {"status": "ok"}

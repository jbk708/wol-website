from fastapi import FastAPI

app = FastAPI(title="Web of Life 3", docs_url="/api/docs", openapi_url="/api/openapi.json")


@app.get("/api/health")
def read_health() -> dict[str, str]:
    return {"status": "ok"}

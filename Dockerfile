# syntax=docker/dockerfile:1

# Build the React app.
FROM node:24-slim AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Install the backend and its locked dependencies into /app/.venv.
FROM python:3.13-slim AS backend
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY backend/ ./
RUN uv sync --locked --no-dev --no-editable

FROM python:3.13-slim
RUN useradd --system --uid 10001 --no-create-home wol \
 && mkdir /data /content && chown wol:wol /data /content
COPY --from=backend /app/.venv /app/.venv
COPY --from=frontend /src/dist /app/static
COPY content/ /app/content/
COPY deploy/start.sh /app/start.sh
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    WOL_DATA_DIR=/data \
    WOL_CONTENT_DIR=/content \
    WOL_STATIC_DIR=/app/static
VOLUME ["/data", "/content"]
USER wol
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=4)"]
CMD ["/app/start.sh"]

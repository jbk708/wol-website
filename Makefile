.PHONY: install dev test lint format

install:
	cd backend && uv sync
	cd frontend && npm ci

# Backend on :8000, frontend on :5173 (proxies /api to the backend). Ctrl-C stops both.
dev:
	trap 'kill 0' INT TERM EXIT; \
	(cd backend && uv run uvicorn wol_website.app:app --reload --port 8000) & \
	(cd frontend && npm run dev) & \
	wait

test:
	cd backend && uv run pytest
	cd frontend && npm test

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
	cd frontend && npm run lint && npm run format:check

format:
	cd backend && uv run ruff format . && uv run ruff check --fix .
	cd frontend && npm run format

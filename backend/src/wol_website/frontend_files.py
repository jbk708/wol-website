from pathlib import Path

from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.responses import HTMLResponse, Response
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Receive, Scope, Send

from wol_website.crawlers import is_crawler_path
from wol_website.site_pages import render_index


def is_backend_path(path: str) -> bool:
    return path == "/api" or path.startswith("/api/") or is_crawler_path(path)


class SpaStaticFiles(StaticFiles):
    def __init__(self, directory: Path) -> None:
        super().__init__(directory=directory)
        self.index_template = (directory / "index.html").read_text()

    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
        # Client-side routes such as /downloads have no file; the SPA router handles them.
        # The page's title, description and text go into index.html for crawlers without JS.
        html, status = await run_in_threadpool(render_index, self.index_template, scope["path"])
        return HTMLResponse(html, status_code=status)


class FrontendMiddleware:
    """Serves the built frontend for every path the backend does not answer itself.

    A middleware rather than a catch-all route, so routers added to the app later are never
    shadowed by it.
    """

    def __init__(self, app: ASGIApp, directory: Path) -> None:
        self.app = app
        self.files = SpaStaticFiles(directory=directory)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not is_backend_path(scope["path"]):
            await self.files(scope, receive, send)
        else:
            await self.app(scope, receive, send)

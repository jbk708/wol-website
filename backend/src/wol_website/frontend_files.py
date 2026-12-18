from pathlib import Path

from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Receive, Scope, Send


def is_api_path(path: str) -> bool:
    return path == "/api" or path.startswith("/api/")


class SpaStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
            # Client-side routes such as /downloads have no file; the SPA router handles them.
            return await super().get_response("index.html", scope)


class FrontendMiddleware:
    """Serves the built frontend for every non-/api path.

    A middleware rather than a catch-all route, so routers added to the app later are never
    shadowed by it.
    """

    def __init__(self, app: ASGIApp, directory: Path) -> None:
        self.app = app
        self.files = SpaStaticFiles(directory=directory, html=True)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not is_api_path(scope["path"]):
            await self.files(scope, receive, send)
        else:
            await self.app(scope, receive, send)

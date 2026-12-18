from urllib.parse import urlsplit

from starlette.datastructures import URL
from starlette.responses import RedirectResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from wol_website.site_pages import site_url


class WwwRedirectMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and is_www_host(scope):
            url = URL(scope=scope)
            target = site_url() + url.path + (f"?{url.query}" if url.query else "")
            await RedirectResponse(target, status_code=301)(scope, receive, send)
            return
        await self.app(scope, receive, send)


def is_www_host(scope: Scope) -> bool:
    headers = dict(scope["headers"])
    host = headers.get(b"host", b"").decode("latin-1").split(":")[0].lower()
    return host == "www." + (urlsplit(site_url()).hostname or "")

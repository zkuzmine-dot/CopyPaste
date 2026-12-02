import re

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Документация FastAPI грузит скрипты с CDN и встраивает свои — со строгим CSP она не откроется
_DOCS_PATHS = ("/docs", "/redoc")
# Ссылки на заметки, каналы и файлы — доступ к ним; в поисковике им не место
_NOINDEX_PATHS = ("/n/", "/c/", "/api/")
_HOST = re.compile(r"[A-Za-z0-9.-]+(?::\d{1,5})?")

COMMON_HEADERS = {
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}


def content_security_policy(host: str | None) -> str:
    connect = "'self'"
    if host and _HOST.fullmatch(host):
        # 'self' разрешает WebSocket того же адреса не во всех браузерах — пишем явно
        connect += f" ws://{host} wss://{host}"
    return "; ".join(
        [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self'",
            "font-src 'self'",
            f"connect-src {connect}",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        ]
    )


def security_headers(path: str, host: str | None) -> dict[str, str]:
    headers = dict(COMMON_HEADERS)
    if not path.startswith(_DOCS_PATHS):
        headers["Content-Security-Policy"] = content_security_policy(host)
    if path.startswith(_NOINDEX_PATHS):
        headers["X-Robots-Tag"] = "noindex, nofollow"
    return headers


class SecurityHeadersMiddleware:
    """Заголовки безопасности для каждого HTTP-ответа.

    Заголовок, который ответ уже поставил сам, не трогаем: у скачиваемых файлов CSP строже.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        host = dict(scope["headers"]).get(b"host", b"").decode("latin-1") or None
        extra = security_headers(scope["path"], host)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in extra.items():
                    headers.setdefault(name, value)
            await send(message)

        await self.app(scope, receive, send_with_headers)

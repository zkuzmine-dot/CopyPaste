from typing import Any

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.security_headers import security_headers
from app.pages import INDEX_HTML, STATIC_DIR

SECRET_FIELDS = frozenset({"password"})
HIDDEN = "**********"

# Не страницы сайта: у них ошибки по-прежнему JSON или как у Starlette
_NOT_PAGES = ("/api/", "/ws/", "/static/", "/docs", "/redoc", "/openapi.json")
# Читаем заранее: когда что-то сломалось, лишнее обращение к диску может сломаться тоже
SERVER_ERROR_PAGE = (STATIC_DIR / "500.html").read_text(encoding="utf-8")


def _is_page(request: Request) -> bool:
    return request.method in ("GET", "HEAD") and not request.url.path.startswith(_NOT_PAGES)


async def not_found_page(request: Request, exc: StarletteHTTPException) -> Response:
    """Неизвестный адрес сайта — та же страница приложения: она сама покажет «не найдено»
    на языке пользователя. Остальные ошибки и всё, что не страница, — как раньше."""
    if exc.status_code == 404 and _is_page(request):
        # FileResponse читает свойства файла с диска — не в цикле событий
        return await run_in_threadpool(FileResponse, INDEX_HTML, status_code=404)
    return await http_exception_handler(request, exc)


async def server_error(request: Request, exc: Exception) -> Response:
    # Ответ уходит мимо middleware, поэтому заголовки безопасности ставим сами
    headers = security_headers(request.url.path, request.headers.get("host"))
    if _is_page(request):
        return HTMLResponse(SERVER_ERROR_PAGE, status_code=500, headers=headers)
    return JSONResponse({"detail": "Internal Server Error"}, status_code=500, headers=headers)


def _hide_secrets(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: HIDDEN if k in SECRET_FIELDS else _hide_secrets(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_hide_secrets(item) for item in value]
    return value


async def validation_error_without_secrets(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Как стандартный ответ 422, но без паролей.

    FastAPI кладёт введённое значение в поле input — даже у SecretStr. А ошибка валидатора
    модели содержит в input всё тело запроса, вместе с паролем.
    """
    errors = []
    for error in exc.errors():
        error = dict(error)
        if SECRET_FIELDS.intersection(map(str, error.get("loc", ()))):
            error["input"] = HIDDEN
        elif "input" in error:
            error["input"] = _hide_secrets(error["input"])
        errors.append(error)
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})

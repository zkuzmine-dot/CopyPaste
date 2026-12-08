from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse, PlainTextResponse

STATIC_DIR = Path(__file__).parent / "static"
INDEX_HTML = STATIC_DIR / "index.html"

# Заметки, каналы и API — по ссылкам, которыми делятся лично; поисковику они не нужны
ROBOTS_TXT = "User-agent: *\nDisallow: /n/\nDisallow: /c/\nDisallow: /api/\n"

router = APIRouter(include_in_schema=False)


@router.get("/robots.txt")
def robots() -> PlainTextResponse:
    return PlainTextResponse(ROBOTS_TXT)


@router.get("/")
def index() -> FileResponse:
    return FileResponse(INDEX_HTML)


@router.get("/note")
def new_note_page() -> FileResponse:
    return FileResponse(INDEX_HTML)


@router.get("/about")
def about_page() -> FileResponse:
    return FileResponse(INDEX_HTML)


# Заметку загружает JS по slug из адреса, поэтому сервер отдаёт ту же страницу
@router.get("/n/{slug}")
def note_page(slug: str) -> FileResponse:
    return FileResponse(INDEX_HTML)


@router.get("/c/{slug}")
def channel_page(slug: str) -> FileResponse:
    return FileResponse(INDEX_HTML)

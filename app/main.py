from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.channels.routes import router as channels_router
from app.api.channels.ws import router as channels_ws_router
from app.api.config import router as config_router
from app.api.errors import not_found_page, server_error, validation_error_without_secrets
from app.api.files.routes import router as files_router
from app.api.health import router as health_router
from app.api.notes.routes import router as notes_router
from app.api.security_headers import SecurityHeadersMiddleware
from app.db.connection import create_db_engine, create_session_factory
from app.db.redis import create_redis
from app.pages import STATIC_DIR
from app.pages import router as pages_router
from app.realtime.manager import ChannelManager
from app.security.rate_limit import create_note_rate_limiter, create_upload_rate_limiter
from app.settings import settings
from app.storage.local import LocalFileStorage
from app.utils.log_masking import install_log_masking

# uvicorn настраивает логи до того, как загружает приложение, поэтому фильтр ставится здесь.
# Повторно — при старте: на случай, если логи настроили позже
install_log_masking()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    install_log_masking()
    # Соединения с БД берутся лениво, при первом запросе
    engine = create_db_engine()
    app.state.session_factory = create_session_factory(engine)
    app.state.channel_manager = ChannelManager()
    app.state.file_storage = LocalFileStorage(settings.FILES_DIR)
    # Соединение откроется при первой команде: без Redis приложение стартует,
    # а отказывают только операции, которым он нужен
    app.state.redis = create_redis(settings.REDIS_URL)
    app.state.upload_rate_limiter = create_upload_rate_limiter(app.state.redis)
    app.state.note_rate_limiter = create_note_rate_limiter(app.state.redis)
    yield
    await app.state.redis.aclose()
    await engine.dispose()


app = FastAPI(lifespan=lifespan)
app.add_middleware(SecurityHeadersMiddleware)
app.add_exception_handler(RequestValidationError, validation_error_without_secrets)  # type: ignore[arg-type]
app.add_exception_handler(StarletteHTTPException, not_found_page)  # type: ignore[arg-type]
app.add_exception_handler(Exception, server_error)
app.include_router(health_router)
app.include_router(notes_router)
app.include_router(config_router)
app.include_router(channels_router)
app.include_router(channels_ws_router)
app.include_router(files_router)
app.include_router(pages_router)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", ws_max_size=settings.WS_MAX_MESSAGE_BYTES)

import logging
from collections.abc import Awaitable, Callable

import anyio
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.db.connection import run_db
from app.jobs.heartbeat import SCHEDULER_HEARTBEAT_KEY
from app.settings import settings

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])

# Зависшая зависимость не должна подвешивать сам ответ: проверка, не уложившаяся в срок, — сбой
CHECK_TIMEOUT_SECONDS = 3
NO_STORE = {"Cache-Control": "no-store"}


async def _database(request: Request) -> bool:
    async def select_one(db: AsyncSession) -> None:
        await db.execute(text("SELECT 1"))

    await run_db(request.app.state.session_factory, select_one)
    return True


async def _redis(request: Request) -> bool:
    return bool(await request.app.state.redis.ping())


async def _disk(request: Request) -> bool:
    free = await run_in_threadpool(request.app.state.file_storage.free_space)
    return free is None or free >= settings.READY_MIN_FREE_DISK_BYTES


async def _scheduler(request: Request) -> bool:
    return bool(await request.app.state.redis.exists(SCHEDULER_HEARTBEAT_KEY))


CHECKS: dict[str, Callable[[Request], Awaitable[bool]]] = {
    "database": _database,
    "redis": _redis,
    "disk": _disk,
    "scheduler": _scheduler,
}


async def _passes(name: str, request: Request) -> bool:
    try:
        with anyio.fail_after(CHECK_TIMEOUT_SECONDS):
            return await CHECKS[name](request)
    except Exception as exc:
        # Только тип ошибки: текст может содержать адреса и имена из настроек
        logger.warning("Readiness check %s failed: %s", name, type(exc).__name__)
        return False


# HEAD — для внешних мониторов: многие по умолчанию проверяют именно им. В документации
# хватит GET, а два метода в одном маршруте дали бы в OpenAPI одинаковые operationId
@router.get("/health", description="Процесс жив. Базу и Redis не трогает.")
@router.head("/health", include_in_schema=False)
async def health() -> JSONResponse:
    return JSONResponse({"status": "ok"}, headers=NO_STORE)


@router.head("/ready", include_in_schema=False)
@router.get(
    "/ready",
    responses={503: {"description": "Одна из проверок не прошла"}},
    description="Работают ли база, Redis, есть ли место на диске и жив ли планировщик. "
    "В ответе — какие проверки не прошли, без подробностей ошибок.",
)
async def ready(request: Request) -> JSONResponse:
    results: dict[str, bool] = {}

    async def run(name: str) -> None:
        results[name] = await _passes(name, request)

    async with anyio.create_task_group() as group:
        for name in CHECKS:
            group.start_soon(run, name)
    healthy = all(results.values())
    body = {
        "status": "ok" if healthy else "fail",
        "checks": {name: "ok" if results[name] else "fail" for name in CHECKS},
    }
    return JSONResponse(body, status_code=200 if healthy else 503, headers=NO_STORE)

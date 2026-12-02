import time

import anyio
import pytest

from app.api import health
from app.jobs.heartbeat import SCHEDULER_HEARTBEAT_KEY, heartbeat_ttl_seconds, run_heartbeat
from app.main import app
from app.settings import settings

pytestmark = pytest.mark.anyio

ALL_OK = {"database": "ok", "redis": "ok", "disk": "ok", "scheduler": "ok"}


def broken_session_factory():
    raise OSError("connection refused")


# app.state меняем напрямую, без monkeypatch: при откате он удалил бы атрибут, а фикстура
# client сама уберёт состояние после теста
async def test_health_does_not_touch_database_or_redis(client, unavailable_redis):
    app.state.session_factory = broken_session_factory
    app.state.redis = unavailable_redis

    response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"


async def test_ready_when_everything_works(client, redis_client):
    await run_heartbeat(redis_client)

    response = await client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": ALL_OK}
    assert response.headers["cache-control"] == "no-store"


async def test_ready_fails_without_scheduler_heartbeat(client):
    response = await client.get("/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "fail", "checks": {**ALL_OK, "scheduler": "fail"}}


async def test_ready_fails_when_database_is_down(client, redis_client):
    await run_heartbeat(redis_client)
    app.state.session_factory = broken_session_factory

    response = await client.get("/ready")

    assert response.status_code == 503
    assert response.json()["checks"] == {**ALL_OK, "database": "fail"}


async def test_ready_fails_when_redis_is_down(client, unavailable_redis):
    app.state.redis = unavailable_redis

    response = await client.get("/ready")

    assert response.status_code == 503
    # Отметку планировщика без Redis не прочитать — она тоже не прошла
    assert response.json()["checks"] == {**ALL_OK, "redis": "fail", "scheduler": "fail"}


async def test_ready_fails_when_disk_is_almost_full(client, redis_client, monkeypatch):
    await run_heartbeat(redis_client)
    monkeypatch.setattr(settings, "READY_MIN_FREE_DISK_BYTES", 10**18)

    response = await client.get("/ready")

    assert response.status_code == 503
    assert response.json()["checks"] == {**ALL_OK, "disk": "fail"}


async def test_hanging_check_fails_instead_of_hanging(client, redis_client, monkeypatch):
    await run_heartbeat(redis_client)

    async def hangs(request):
        await anyio.sleep(30)
        return True

    monkeypatch.setitem(health.CHECKS, "database", hangs)
    monkeypatch.setattr(health, "CHECK_TIMEOUT_SECONDS", 0.2)

    started = time.monotonic()
    response = await client.get("/ready")

    assert time.monotonic() - started < 2
    assert response.status_code == 503
    assert response.json()["checks"] == {**ALL_OK, "database": "fail"}


async def test_failure_details_stay_in_the_log(client, caplog):
    def leaks_details():
        raise OSError("password=s3cret host=db.internal")

    app.state.session_factory = leaks_details

    response = await client.get("/ready")

    assert "s3cret" not in response.text and "db.internal" not in response.text
    assert "s3cret" not in caplog.text
    assert "Readiness check database failed: OSError" in caplog.text


async def test_monitors_can_use_head(client, redis_client):
    await run_heartbeat(redis_client)

    assert (await client.head("/health")).status_code == 200
    assert (await client.head("/ready")).status_code == 200


async def test_heartbeat_lives_two_scheduler_cycles(redis_client):
    await run_heartbeat(redis_client)

    ttl = await redis_client.ttl(SCHEDULER_HEARTBEAT_KEY)

    assert heartbeat_ttl_seconds() == 2 * settings.SCHEDULER_HEARTBEAT_SECONDS
    assert 0 < ttl <= heartbeat_ttl_seconds()


async def test_heartbeat_without_redis_only_warns(unavailable_redis, caplog):
    await run_heartbeat(unavailable_redis)

    assert "scheduler heartbeat not written" in caplog.text


async def test_free_space_creates_missing_storage_root(file_storage):
    assert not file_storage.root.exists()

    # В потоке, как в /ready: это обращения к диску
    assert await anyio.to_thread.run_sync(file_storage.free_space) > 0
    assert file_storage.root.is_dir()

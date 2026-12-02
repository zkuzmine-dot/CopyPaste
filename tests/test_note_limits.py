from datetime import UTC, datetime, timedelta

import pytest

from app.main import app
from app.security.rate_limit import RedisRateLimiter
from app.settings import settings

pytestmark = pytest.mark.anyio

LIMIT_DAYS = 30
LIMIT = timedelta(days=LIMIT_DAYS)


def after(delta: timedelta) -> str:
    return (datetime.now(UTC) + delta).isoformat()


@pytest.fixture
def ttl_limit(monkeypatch):
    monkeypatch.setattr(settings, "NOTE_MAX_TTL_DAYS", LIMIT_DAYS)


async def create(client, **body):
    return await client.post("/api/notes", json={"text": "hello", **body})


async def test_without_limit_notes_can_be_kept_forever(client):
    response = await create(client)

    assert response.status_code == 201
    assert response.json()["expires_at"] is None


async def test_limit_requires_expiry(client, ttl_limit):
    response = await create(client)

    assert response.status_code == 422
    assert f"at most {LIMIT_DAYS} days" in response.json()["detail"][0]["msg"]


@pytest.mark.parametrize(
    "delta",
    [timedelta(minutes=10), LIMIT, LIMIT + timedelta(minutes=30)],
    ids=["short", "exactly the limit", "browser clock half an hour fast"],
)
async def test_limit_accepts_expiry_within_it(client, ttl_limit, delta):
    response = await create(client, expires_at=after(delta))

    assert response.status_code == 201


@pytest.mark.parametrize("delta", [LIMIT + timedelta(hours=2), timedelta(days=365)])
async def test_limit_rejects_expiry_beyond_it(client, ttl_limit, delta):
    response = await create(client, expires_at=after(delta))

    assert response.status_code == 422
    assert f"within {LIMIT_DAYS} days" in response.json()["detail"][0]["msg"]


async def test_update_cannot_remove_expiry_under_limit(client, ttl_limit):
    slug = (await create(client, expires_at=after(timedelta(days=1)))).json()["slug"]

    response = await client.put(f"/api/notes/{slug}", json={"expires_at": None})

    assert response.status_code == 422


async def test_update_cannot_extend_expiry_beyond_limit(client, ttl_limit):
    slug = (await create(client, expires_at=after(timedelta(days=1)))).json()["slug"]

    beyond = await client.put(f"/api/notes/{slug}", json={"expires_at": after(LIMIT * 2)})
    within = await client.put(f"/api/notes/{slug}", json={"expires_at": after(LIMIT)})

    assert beyond.status_code == 422
    assert within.status_code == 200


async def test_old_forever_note_keeps_working_under_limit(client, monkeypatch):
    slug = (await create(client)).json()["slug"]
    monkeypatch.setattr(settings, "NOTE_MAX_TTL_DAYS", LIMIT_DAYS)

    read = await client.get(f"/api/notes/{slug}")
    edited = await client.put(f"/api/notes/{slug}", json={"text": "edited"})

    assert read.status_code == 200
    assert edited.status_code == 200
    assert edited.json()["expires_at"] is None


async def test_config_without_limit_and_abuse_email(client):
    response = await client.get("/api/config")

    assert response.status_code == 200
    assert response.json() == {"note_max_ttl_seconds": None, "abuse_email": None}


async def test_config_reports_limit_and_abuse_email(client, ttl_limit, monkeypatch):
    monkeypatch.setattr(settings, "ABUSE_EMAIL", "abuse@example.com")

    response = await client.get("/api/config")

    assert response.json() == {
        "note_max_ttl_seconds": int(LIMIT.total_seconds()),
        "abuse_email": "abuse@example.com",
    }


async def test_note_creation_is_rate_limited(client, redis_client):
    app.state.note_rate_limiter = RedisRateLimiter(redis_client, name="note", rate=0.001, burst=2)

    statuses = [(await create(client)).status_code for _ in range(3)]

    assert statuses == [201, 201, 429]


async def test_invalid_note_does_not_spend_the_limit(client, redis_client):
    app.state.note_rate_limiter = RedisRateLimiter(redis_client, name="note", rate=0.001, burst=1)

    invalid = await client.post("/api/notes", json={})
    valid = await create(client)

    assert invalid.status_code == 422
    assert valid.status_code == 201


async def test_uploads_do_not_spend_the_note_limit(client, redis_client):
    app.state.note_rate_limiter = RedisRateLimiter(redis_client, name="note", rate=0.001, burst=1)
    app.state.upload_rate_limiter = RedisRateLimiter(
        redis_client, name="upload", rate=0.001, burst=1
    )

    upload = await client.post("/api/files", params={"name": "a.txt"}, content=b"data")
    note = await create(client, file_ids=[upload.json()["id"]])

    assert upload.status_code == 201
    assert note.status_code == 201

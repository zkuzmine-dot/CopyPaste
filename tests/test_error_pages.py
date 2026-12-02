import mimetypes

import httpx2
import pytest

from app.main import app

pytestmark = pytest.mark.anyio


@pytest.mark.parametrize("path", ["/no-such-page", "/a/b/c", "/n/", "/notes"])
async def test_unknown_page_shows_the_app_with_404(client, path):
    response = await client.get(path)

    assert response.status_code == 404
    assert response.headers["content-type"].startswith("text/html")
    # Страница приложения: экран «не найдено» показывает она сама, на языке пользователя
    assert 'id="missing-view"' in response.text


async def test_not_found_page_does_not_block_the_event_loop(client, monkeypatch):
    # FileResponse при первом вызове читает с диска базу типов файлов. Заставляем её
    # перечитаться, иначе блокирующий вызов спрятался бы за тестом, который прошёл раньше
    monkeypatch.setattr(mimetypes, "_db", None)

    response = await client.get("/no-such-page")

    assert response.status_code == 404


@pytest.mark.parametrize("path", ["/api/no-such", "/static/no-such.js", "/ws/no-such"])
async def test_not_pages_still_answer_json(client, path):
    response = await client.get(path)

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


async def test_unknown_page_with_post_is_not_a_page(client):
    response = await client.post("/no-such-page")

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


async def test_api_errors_keep_their_details(client):
    response = await client.get("/api/notes/abcd2345")

    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")


@pytest.fixture
async def failing_client():
    async def boom():
        raise RuntimeError("boom")

    app.add_api_route("/boom", boom, include_in_schema=False)
    app.add_api_route("/api/boom", boom, include_in_schema=False)
    # Иначе транспорт пробросил бы ошибку в тест вместо ответа 500
    transport = httpx2.ASGITransport(app=app, raise_app_exceptions=False)
    try:
        async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client
    finally:
        app.router.routes[:] = [
            route
            for route in app.router.routes
            if getattr(route, "path", "") not in ("/boom", "/api/boom")
        ]


async def test_server_error_on_a_page_is_a_page(failing_client):
    response = await failing_client.get("/boom")

    assert response.status_code == 500
    assert response.headers["content-type"].startswith("text/html")
    assert "Ошибка на сервере" in response.text
    assert "Server error" in response.text
    assert "boom" not in response.text
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]


async def test_server_error_in_api_is_json(failing_client):
    response = await failing_client.get("/api/boom")

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal Server Error"}
    assert response.headers["x-content-type-options"] == "nosniff"

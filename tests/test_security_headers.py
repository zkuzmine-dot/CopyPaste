import pytest

pytestmark = pytest.mark.anyio

PAGES = ["/", "/note", "/about", "/n/abcd2345", "/c/abcd2345", "/no-such-page"]


@pytest.mark.parametrize("path", PAGES)
async def test_pages_get_strict_csp(client, path):
    csp = (await client.get(path)).headers["content-security-policy"]

    directives = dict(part.split(" ", 1) for part in csp.split("; "))
    assert directives["default-src"] == "'self'"
    assert directives["script-src"] == "'self'"
    assert directives["style-src"] == "'self'"
    assert directives["object-src"] == "'none'"
    assert directives["frame-ancestors"] == "'none'"
    assert directives["connect-src"] == "'self' ws://test wss://test"


@pytest.mark.parametrize("path", [*PAGES, "/static/app.js", "/api/notes/abcd2345", "/robots.txt"])
async def test_every_response_gets_common_headers(client, path):
    headers = (await client.get(path)).headers

    assert headers["referrer-policy"] == "no-referrer"
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-frame-options"] == "DENY"
    assert "camera=()" in headers["permissions-policy"]


async def test_odd_host_is_not_copied_into_csp(client):
    response = await client.get("/", headers={"host": "evil.example; script-src *"})

    csp = response.headers["content-security-policy"]
    assert "evil" not in csp
    assert "connect-src 'self';" in csp


async def test_api_docs_keep_working_without_csp(client):
    response = await client.get("/docs")

    assert response.status_code == 200
    assert "content-security-policy" not in response.headers
    assert response.headers["x-frame-options"] == "DENY"


@pytest.mark.parametrize(
    ("path", "noindex"),
    [
        ("/n/abcd2345", True),
        ("/c/abcd2345", True),
        ("/api/notes/abcd2345", True),
        ("/", False),
        ("/about", False),
        ("/note", False),
    ],
)
async def test_notes_and_channels_are_not_indexed(client, path, noindex):
    headers = (await client.get(path)).headers

    assert (headers.get("x-robots-tag") == "noindex, nofollow") is noindex


async def test_robots_txt(client):
    response = await client.get("/robots.txt")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert response.text.splitlines() == [
        "User-agent: *",
        "Disallow: /n/",
        "Disallow: /c/",
        "Disallow: /api/",
    ]

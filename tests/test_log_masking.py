import logging

import pytest

from app.utils.log_masking import (
    UVICORN_LOGGERS,
    SecretsFilter,
    install_log_masking,
    mask_secrets,
)


@pytest.mark.parametrize(
    ("raw", "masked"),
    [
        ("/n/abcd2345", "/n/…"),
        ("/c/abcd2345", "/c/…"),
        ("/api/notes/abcd2345", "/api/notes/…"),
        ("/api/notes/abcd2345/unlock", "/api/notes/…/unlock"),
        ("/api/channels/abcd2345/files", "/api/channels/…/files"),
        ("/ws/channels/abcd2345", "/ws/channels/…"),
        ("/api/files/Xy_z-9?exp=1&sig=abc&key_id=k1", "/api/files/…?…"),
        ("/api/files/Xy_z-9/received?exp=1&sig=abc", "/api/files/…/received?…"),
        ("/api/files?name=diagnosis.pdf", "/api/files?…"),
    ],
)
def test_codes_and_signatures_are_masked(raw, masked):
    assert mask_secrets(raw) == masked


@pytest.mark.parametrize(
    "path", ["/", "/about", "/note", "/static/app.js", "/api/notes", "/api/channels", "/ready"]
)
def test_ordinary_paths_stay_readable(path):
    assert mask_secrets(path) == path


def test_access_log_line_has_no_note_code(caplog):
    logger = logging.getLogger("uvicorn.access")
    with caplog.at_level(logging.INFO, logger="uvicorn.access"):
        # Так пишет строку журнала сам uvicorn
        logger.info('%s - "%s %s HTTP/%s" %d', "1.2.3.4:5678", "GET", "/n/secretcode", "1.1", 200)
        logger.info(
            '%s - "%s %s HTTP/%s" %d',
            "1.2.3.4:5678",
            "GET",
            "/api/files/fileid?exp=1&sig=secretsig&key_id=secretkey",
            "1.1",
            200,
        )

    assert "secretcode" not in caplog.text
    assert "secretsig" not in caplog.text and "secretkey" not in caplog.text
    assert '"GET /n/… HTTP/1.1" 200' in caplog.text


def test_websocket_log_line_has_no_channel_code(caplog):
    logger = logging.getLogger("uvicorn.error")
    with caplog.at_level(logging.INFO, logger="uvicorn.error"):
        logger.info('%s - "WebSocket %s" [accepted]', "1.2.3.4:5678", "/ws/channels/secretcode")

    assert "secretcode" not in caplog.text
    assert '"WebSocket /ws/channels/…" [accepted]' in caplog.text


def test_filter_is_installed_once():
    install_log_masking()
    install_log_masking()

    for name in UVICORN_LOGGERS:
        filters = [f for f in logging.getLogger(name).filters if isinstance(f, SecretsFilter)]
        assert len(filters) == 1

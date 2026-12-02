import pytest
from pydantic import ValidationError

from app.settings import Settings

DATABASE_URL = "postgresql+psycopg://user:password@db:5432/app"


@pytest.fixture
def make_settings(monkeypatch):
    # Только явные значения: без .env и без переменных окружения контейнера
    monkeypatch.delenv("FILES_SIGNING_SECRET", raising=False)

    def make(**values) -> Settings:
        return Settings(_env_file=None, DATABASE_URL=DATABASE_URL, **values)

    return make


def test_signing_secret_is_required(make_settings):
    with pytest.raises(ValidationError) as exc:
        make_settings()

    assert [(e["loc"], e["type"]) for e in exc.value.errors()] == [
        (("FILES_SIGNING_SECRET",), "missing")
    ]


def test_short_signing_secret_is_rejected(make_settings):
    with pytest.raises(ValidationError) as exc:
        make_settings(FILES_SIGNING_SECRET="x" * 31)

    assert exc.value.errors()[0]["type"] == "too_short"


def test_signing_secret_is_hidden(make_settings):
    secret = "s" * 32

    settings = make_settings(FILES_SIGNING_SECRET=secret)

    assert secret not in repr(settings)
    assert settings.FILES_SIGNING_SECRET.get_secret_value() == secret


SECRET = "s" * 32


@pytest.mark.parametrize(("value", "expected"), [(None, None), ("", None), (" ", None), ("30", 30)])
def test_note_ttl_limit_is_off_when_unset_or_empty(make_settings, value, expected):
    values = {} if value is None else {"NOTE_MAX_TTL_DAYS": value}

    limit = make_settings(FILES_SIGNING_SECRET=SECRET, **values).NOTE_MAX_TTL_DAYS

    assert limit == expected


@pytest.mark.parametrize("value", ["0", "-1"])
def test_note_ttl_limit_must_be_positive(make_settings, value):
    with pytest.raises(ValidationError):
        make_settings(FILES_SIGNING_SECRET=SECRET, NOTE_MAX_TTL_DAYS=value)


@pytest.mark.parametrize("email", ["abuse@example.com", "first.last+tag@mail.example.org"])
def test_abuse_email_accepts_plain_addresses(make_settings, email):
    address = make_settings(FILES_SIGNING_SECRET=SECRET, ABUSE_EMAIL=email).ABUSE_EMAIL

    assert address == email


def test_abuse_email_is_off_when_empty(make_settings):
    assert make_settings(FILES_SIGNING_SECRET=SECRET, ABUSE_EMAIL="").ABUSE_EMAIL is None


@pytest.mark.parametrize(
    "email",
    [
        "abuse",
        "abuse@localhost",
        "a b@example.com",
        "a@b@example.com",
        "abuse@example.com?cc=other@example.com",
        "abuse@example.com&body=text",
    ],
)
def test_abuse_email_rejects_what_would_break_mailto(make_settings, email):
    with pytest.raises(ValidationError):
        make_settings(FILES_SIGNING_SECRET=SECRET, ABUSE_EMAIL=email)

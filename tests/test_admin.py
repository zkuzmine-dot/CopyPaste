from datetime import UTC, datetime, timedelta
from pathlib import Path

import anyio
import pytest
from sqlalchemy import func, select, update

from app import admin
from app.db.models.channel import Channel, Message, MessageKind, Participant
from app.db.models.file import FileOrigin, StoredFile
from app.db.models.note import Note
from app.services import channels as channels_service
from app.services import files as files_service
from app.settings import settings
from app.storage.base import new_storage_key

SLUG = "abcd2345"


def now() -> datetime:
    return datetime.now(UTC)


async def stored_file(db, storage, *, origin=FileOrigin.NOTE, **owner) -> Path:
    key = new_storage_key()
    path = storage.path(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"data")
    stored = await files_service.create_upload(
        db,
        storage_key=key,
        name="a.txt",
        content_type="text/plain",
        size_bytes=4,
        origin=origin,
    )
    if owner:
        await db.execute(update(StoredFile).where(StoredFile.id == stored.id).values(**owner))
    return path


async def make_note(db, **values) -> Note:
    note = Note(text="hello", **values)
    db.add(note)
    await db.flush()
    return note


async def make_channel(db, slug: str | None = None) -> tuple[int, str, int]:
    """id и код канала, id участника."""
    participant, _ = await channels_service.create_channel(db)
    channel_id = participant.channel_id
    if slug is not None:
        await db.execute(update(Channel).where(Channel.id == channel_id).values(slug=slug))
    code = await db.scalar(select(Channel.slug).where(Channel.id == channel_id))
    return channel_id, code, participant.id


async def count(db, model) -> int:
    return await db.scalar(select(func.count()).select_from(model))


async def run(session_factory, storage, *argv: str) -> int:
    args = await anyio.to_thread.run_sync(admin.parse_args, list(argv))
    return await admin.run(args, session_factory, storage)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (f"https://copypastez.ru/n/{SLUG}", ("note", SLUG)),
        (f"http://localhost:8000/c/{SLUG}/?x=1#top", ("channel", SLUG)),
        (f"copypastez.ru/n/{SLUG}", ("note", SLUG)),
        (f"/N/{SLUG.upper()}", ("note", SLUG)),
        (f"  {SLUG}\n", (None, SLUG)),
        ("hello", None),
        ("abcd234", None),
        ("abcd1234", None),
        (f"https://copypastez.ru/n/{SLUG}2", None),
        (f"https://copypastez.ru/x/{SLUG}", None),
    ],
)
def test_parse_target(text, expected):
    assert admin.parse_target(text) == expected


@pytest.mark.anyio
async def test_stats(db, session_factory, file_storage, capsys):
    await make_note(db)
    await make_note(db, burn_after_read=True, expires_at=now() + timedelta(hours=1))
    await make_note(db, expires_at=now() - timedelta(minutes=1))
    await stored_file(db, file_storage)
    await make_channel(db)
    await db.commit()

    assert await run(session_factory, file_storage, "stats") == 0

    out = capsys.readouterr().out
    assert "Notes:    2 (1 kept forever, 0 with password, 1 burn after reading)" in out
    assert "Channels: 1, messages: 0" in out
    assert f"Files:    1, 4 B of {admin._size(settings.FILES_MAX_TOTAL_BYTES)} quota" in out
    assert " free" in out


@pytest.mark.anyio
@pytest.mark.parametrize(
    "values",
    [{}, {"burn_after_read": True}, {"expires_at": now() - timedelta(minutes=1)}],
    ids=["regular", "burn after reading, unread", "expired, not yet cleaned"],
)
async def test_delete_note_removes_row_files_and_bytes(
    db, session_factory, file_storage, capsys, values
):
    note = await make_note(db, **values)
    path = await stored_file(db, file_storage, note_id=note.id, keep_until=None, position=0)
    other = await stored_file(db, file_storage)
    await db.commit()

    code = await run(session_factory, file_storage, "delete", f"https://example.com/n/{note.slug}")

    assert code == 0
    assert f"Deleted note {note.slug}, files: 1" in capsys.readouterr().out
    assert await count(db, Note) == 0
    assert await count(db, StoredFile) == 1
    assert not path.exists()
    assert other.exists()


@pytest.mark.anyio
async def test_delete_channel_removes_messages_files_and_pending_uploads(
    db, session_factory, file_storage
):
    channel_id, code, participant_id = await make_channel(db)
    message = Message(
        channel_id=channel_id,
        sender_id=participant_id,
        kind=MessageKind.FILE,
        payload=b"x",
        expires_at=now() + timedelta(minutes=5),
    )
    db.add(message)
    await db.flush()
    sent = await stored_file(
        db, file_storage, origin=FileOrigin.CHANNEL, message_id=message.id, keep_until=None
    )
    pending = await stored_file(
        db, file_storage, origin=FileOrigin.CHANNEL, uploaded_by_id=participant_id
    )
    unrelated = await stored_file(db, file_storage)
    await db.commit()

    assert await run(session_factory, file_storage, "delete", f"/c/{code}") == 0

    assert [await count(db, model) for model in (Channel, Participant, Message)] == [0, 0, 0]
    assert await count(db, StoredFile) == 1
    assert not sent.exists()
    assert not pending.exists()
    assert unrelated.exists()


@pytest.mark.anyio
async def test_delete_by_bare_code_finds_note_or_channel(db, session_factory, file_storage):
    note = await make_note(db)
    _, channel_code, _ = await make_channel(db)
    await db.commit()

    assert await run(session_factory, file_storage, "delete", note.slug) == 0
    assert await run(session_factory, file_storage, "delete", channel_code) == 0
    assert await count(db, Note) == 0
    assert await count(db, Channel) == 0


@pytest.mark.anyio
async def test_code_shared_by_note_and_channel_needs_full_link(
    db, session_factory, file_storage, capsys
):
    await make_note(db, slug=SLUG)
    await make_channel(db, slug=SLUG)
    await db.commit()

    assert await run(session_factory, file_storage, "delete", SLUG) == 2
    assert "pass the full link" in capsys.readouterr().err
    assert [await count(db, Note), await count(db, Channel)] == [1, 1]

    assert await run(session_factory, file_storage, "delete", f"/c/{SLUG}") == 0
    assert [await count(db, Note), await count(db, Channel)] == [1, 0]


@pytest.mark.anyio
async def test_delete_unknown_code(session_factory, file_storage, capsys):
    assert await run(session_factory, file_storage, "delete", SLUG) == 1
    assert f"No note {SLUG}" in capsys.readouterr().err


@pytest.mark.anyio
async def test_delete_rejects_what_is_not_a_code(session_factory, file_storage, capsys):
    assert await run(session_factory, file_storage, "delete", "hello") == 2
    assert "Not a note or channel link or code" in capsys.readouterr().err


@pytest.mark.anyio
async def test_cap_ttl_needs_a_limit(session_factory, file_storage, capsys):
    assert settings.NOTE_MAX_TTL_DAYS is None

    assert await run(session_factory, file_storage, "cap-ttl", "--yes") == 2
    assert "Set NOTE_MAX_TTL_DAYS or pass --days" in capsys.readouterr().err


@pytest.mark.parametrize("days", ["0", "-3", "week"])
def test_cap_ttl_rejects_non_positive_days(days):
    with pytest.raises(SystemExit):
        admin.parse_args(["cap-ttl", "--days", days])


@pytest.mark.anyio
async def test_cap_ttl_without_yes_only_counts(
    db, session_factory, file_storage, capsys, monkeypatch
):
    monkeypatch.setattr(settings, "NOTE_MAX_TTL_DAYS", 30)
    forever = await make_note(db)
    await db.commit()

    assert await run(session_factory, file_storage, "cap-ttl") == 0

    assert "Notes kept longer than 30 days or forever: 1" in capsys.readouterr().out
    assert await db.scalar(select(Note.expires_at).where(Note.id == forever.id)) is None


@pytest.mark.anyio
async def test_cap_ttl_gives_long_and_forever_notes_the_limit(
    db, session_factory, file_storage, monkeypatch
):
    monkeypatch.setattr(settings, "NOTE_MAX_TTL_DAYS", 30)
    edited_long_ago = datetime(2026, 1, 1, tzinfo=UTC)
    soon = now() + timedelta(days=1)
    forever = await make_note(db, updated_at=edited_long_ago)
    long = await make_note(db, expires_at=now() + timedelta(days=90))
    short = await make_note(db, expires_at=soon)
    await db.commit()

    assert await run(session_factory, file_storage, "cap-ttl", "--yes") == 0

    result = await db.execute(select(Note.id, Note.expires_at, Note.updated_at))
    rows = {row.id: row for row in result}
    deadline = now() + timedelta(days=30)
    for note in (forever, long):
        assert abs(rows[note.id].expires_at - deadline) < timedelta(minutes=5)
    assert rows[short.id].expires_at == soon
    assert rows[forever.id].updated_at == edited_long_ago


@pytest.mark.anyio
async def test_cap_ttl_days_override_the_setting(db, session_factory, file_storage):
    note = await make_note(db, expires_at=now() + timedelta(days=30))
    await db.commit()

    assert await run(session_factory, file_storage, "cap-ttl", "--days", "7", "--yes") == 0

    expires = await db.scalar(select(Note.expires_at).where(Note.id == note.id))
    assert abs(expires - (now() + timedelta(days=7))) < timedelta(minutes=5)

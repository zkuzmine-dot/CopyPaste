from dataclasses import dataclass
from datetime import timedelta
from typing import Any, cast

from sqlalchemy import ColumnElement, CursorResult, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.channel import Channel, Message, Participant
from app.db.models.file import StoredFile
from app.db.models.note import Note


@dataclass(frozen=True)
class Stats:
    notes: int
    notes_forever: int
    notes_with_password: int
    notes_burn: int
    channels: int
    messages: int
    files: int
    files_bytes: int


async def collect_stats(db: AsyncSession) -> Stats:
    alive = or_(Note.expires_at.is_(None), Note.expires_at > func.now())
    notes = (
        await db.execute(
            select(
                func.count(),
                func.count().filter(Note.expires_at.is_(None)),
                func.count().filter(Note.wrapped_key.is_not(None)),
                func.count().filter(Note.burn_after_read),
            ).where(alive)
        )
    ).one()
    files = (
        await db.execute(select(func.count(), func.coalesce(func.sum(StoredFile.size_bytes), 0)))
    ).one()
    return Stats(
        notes=notes[0],
        notes_forever=notes[1],
        notes_with_password=notes[2],
        notes_burn=notes[3],
        channels=cast(int, await db.scalar(select(func.count()).select_from(Channel))),
        messages=cast(int, await db.scalar(select(func.count()).select_from(Message))),
        files=files[0],
        files_bytes=files[1],
    )


async def note_exists(db: AsyncSession, slug: str) -> bool:
    return await db.scalar(select(Note.id).where(Note.slug == slug)) is not None


async def channel_exists(db: AsyncSession, slug: str) -> bool:
    return await db.scalar(select(Channel.id).where(Channel.slug == slug)) is not None


async def delete_note(db: AsyncSession, slug: str) -> list[str] | None:
    """Удаляет заметку в любом состоянии вместе со строками её файлов.

    Возвращает ключи хранилища: байты стирает вызывающий после коммита. None — заметки нет.
    """
    # Сначала заметка, потом файлы — тот же порядок блокировок, что у прочтения одноразовой
    note_id = await db.scalar(select(Note.id).where(Note.slug == slug).with_for_update())
    if note_id is None:
        return None
    files = (
        delete(StoredFile)
        .where(StoredFile.note_id == note_id)
        .returning(StoredFile.storage_key)
        .execution_options(synchronize_session=False)
    )
    keys = list(await db.scalars(files))
    await db.execute(
        delete(Note).where(Note.id == note_id).execution_options(synchronize_session=False)
    )
    return keys


async def delete_channel(db: AsyncSession, slug: str) -> list[str] | None:
    """Удаляет канал с участниками, сообщениями и файлами, в том числе ещё не отправленными.

    Открытые соединения закроются сами: на следующее действие канала уже не будет.
    """
    channel_id = await db.scalar(select(Channel.id).where(Channel.slug == slug).with_for_update())
    if channel_id is None:
        return None
    messages = select(Message.id).where(Message.channel_id == channel_id)
    participants = select(Participant.id).where(Participant.channel_id == channel_id)
    files = (
        delete(StoredFile)
        .where(
            or_(
                StoredFile.message_id.in_(messages),
                StoredFile.uploaded_by_id.in_(participants),
            )
        )
        .returning(StoredFile.storage_key)
        .execution_options(synchronize_session=False)
    )
    keys = list(await db.scalars(files))
    await db.execute(
        delete(Channel).where(Channel.id == channel_id).execution_options(synchronize_session=False)
    )
    return keys


def _kept_longer_than(limit: timedelta) -> ColumnElement[bool]:
    return or_(Note.expires_at.is_(None), Note.expires_at > func.now() + limit)


async def count_kept_longer(db: AsyncSession, limit: timedelta) -> int:
    stmt = select(func.count()).select_from(Note).where(_kept_longer_than(limit))
    return cast(int, await db.scalar(stmt))


async def cap_expiry(db: AsyncSession, limit: timedelta) -> int:
    """Заметкам, которые хранятся дольше limit или бессрочно, — срок limit от текущего момента."""
    stmt = (
        update(Note)
        .where(_kept_longer_than(limit))
        # updated_at — время правки текста: смена срока администратором его не трогает
        .values(expires_at=func.now() + limit, updated_at=Note.updated_at)
        .execution_options(synchronize_session=False)
    )
    return cast(CursorResult[Any], await db.execute(stmt)).rowcount

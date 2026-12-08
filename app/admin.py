"""Управление сервером из консоли — веб-админки нет. В контейнере app:

python -m app.admin stats
python -m app.admin delete https://example.com/n/abcd2345
python -m app.admin cap-ttl [--days N] [--yes]
"""

import argparse
import asyncio
import re
import sys
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

import anyio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.connection import create_db_engine, create_session_factory
from app.jobs.files import delete_keys
from app.services import admin as admin_service
from app.settings import settings
from app.storage.base import FileStorage
from app.storage.local import LocalFileStorage
from app.utils.slug import SLUG_ALPHABET, SLUG_LENGTH

_SLUG = f"[{SLUG_ALPHABET}]{{{SLUG_LENGTH}}}"
_LINK = re.compile(rf"(?:^|/)(n|c)/({_SLUG})/?$")
_CODE = re.compile(_SLUG)


def parse_target(text: str) -> tuple[str | None, str] | None:
    """Ссылка или код → ("note" | "channel" | None, код). None — это не код CopyPaste."""
    value = text.strip().lower()
    # Без схемы urlsplit не отделит адрес сайта от пути
    path = urlsplit(value if "//" in value else f"//host/{value}").path
    if match := _LINK.search(path):
        return ("note" if match[1] == "n" else "channel"), match[2]
    if _CODE.fullmatch(value):
        return None, value
    return None


def _size(value: int) -> str:
    size = float(value)
    for unit in ("B", "KB", "MB"):
        if size < 1024:
            return f"{size:.0f} {unit}" if unit == "B" else f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} GB"


def _positive(value: str) -> int:
    days = int(value)
    if days <= 0:
        raise argparse.ArgumentTypeError("must be positive")
    return days


async def _stats(factory: async_sessionmaker[AsyncSession], storage: FileStorage) -> int:
    async with factory() as db:
        stats = await admin_service.collect_stats(db)
    free = await anyio.to_thread.run_sync(storage.free_space)
    print(
        f"Notes:    {stats.notes} ({stats.notes_forever} kept forever, "
        f"{stats.notes_with_password} with password, {stats.notes_burn} burn after reading)"
    )
    print(f"Channels: {stats.channels}, messages: {stats.messages}")
    print(
        f"Files:    {stats.files}, {_size(stats.files_bytes)} "
        f"of {_size(settings.FILES_MAX_TOTAL_BYTES)} quota"
    )
    print(f"Disk:     {'unknown' if free is None else _size(free) + ' free'}")
    return 0


async def _delete(
    factory: async_sessionmaker[AsyncSession], storage: FileStorage, target: str
) -> int:
    parsed = parse_target(target)
    if parsed is None:
        print(f"Not a note or channel link or code: {target!r}", file=sys.stderr)
        return 2
    kind, slug = parsed
    async with factory() as db, db.begin():
        if kind is None:
            # Просто код: заметки и каналы берут коды из одного алфавита
            is_note = await admin_service.note_exists(db, slug)
            is_channel = await admin_service.channel_exists(db, slug)
            if is_note and is_channel:
                print(f"{slug} is both a note and a channel: pass the full link", file=sys.stderr)
                return 2
            kind = "channel" if is_channel else "note"
        if kind == "note":
            keys = await admin_service.delete_note(db, slug)
        else:
            keys = await admin_service.delete_channel(db, slug)
    if keys is None:
        print(f"No {kind} {slug}: expired, deleted or a wrong code", file=sys.stderr)
        return 1
    # Байты — после коммита, как у сборщика: при откате строки указывали бы в пустоту
    await anyio.to_thread.run_sync(delete_keys, storage, keys)
    print(f"Deleted {kind} {slug}, files: {len(keys)}")
    return 0


async def _cap_ttl(factory: async_sessionmaker[AsyncSession], days: int | None, yes: bool) -> int:
    days = days if days is not None else settings.NOTE_MAX_TTL_DAYS
    if days is None:
        print("Set NOTE_MAX_TTL_DAYS or pass --days", file=sys.stderr)
        return 2
    limit = timedelta(days=days)
    async with factory() as db, db.begin():
        if not yes:
            count = await admin_service.count_kept_longer(db, limit)
            print(f"Notes kept longer than {days} days or forever: {count}")
            print(f"Run again with --yes to make them expire {days} days from now")
            return 0
        count = await admin_service.cap_expiry(db, limit)
    expires = (datetime.now(UTC) + limit).strftime("%Y-%m-%d %H:%M UTC")
    print(f"Notes that now expire at {expires}: {count}")
    return 0


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.admin", description="Manage CopyPaste from the console"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("stats", help="how many notes, channels and files, how much disk is used")
    delete = commands.add_parser("delete", help="delete a note or a channel with its files")
    delete.add_argument("target", help="link like https://example.com/n/abcd2345 or a code")
    cap = commands.add_parser(
        "cap-ttl", help="give notes kept longer than the limit (or forever) an expiry date"
    )
    cap.add_argument("--days", type=_positive, help="limit in days (default: NOTE_MAX_TTL_DAYS)")
    cap.add_argument("--yes", action="store_true", help="apply; without it only counts")
    return parser


# До цикла событий: argparse читает с диска переводы своих сообщений
def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    return _parser().parse_args(argv)


async def run(
    args: argparse.Namespace, factory: async_sessionmaker[AsyncSession], storage: FileStorage
) -> int:
    if args.command == "stats":
        return await _stats(factory, storage)
    if args.command == "delete":
        return await _delete(factory, storage, args.target)
    return await _cap_ttl(factory, args.days, args.yes)


async def _main(args: argparse.Namespace) -> int:
    engine = create_db_engine()
    try:
        return await run(args, create_session_factory(engine), LocalFileStorage(settings.FILES_DIR))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sys.exit(asyncio.run(_main(parse_args(sys.argv[1:]))))

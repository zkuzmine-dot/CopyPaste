import logging
import time

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.settings import settings

logger = logging.getLogger(__name__)

SCHEDULER_HEARTBEAT_KEY = "scheduler:heartbeat"


def heartbeat_ttl_seconds() -> int:
    # Ключ живёт два цикла: один пропущенный запуск ещё не тревога, два — уже да
    return 2 * settings.SCHEDULER_HEARTBEAT_SECONDS


async def run_heartbeat(redis: Redis) -> None:
    """Отметка «планировщик жив» для /ready. Пропала — планировщик молчит."""
    try:
        await redis.set(SCHEDULER_HEARTBEAT_KEY, int(time.time()), ex=heartbeat_ttl_seconds())
    except RedisError:
        logger.warning("Redis is unavailable: scheduler heartbeat not written")

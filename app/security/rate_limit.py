"""Лимиты по адресу (загрузки файлов, новые заметки) — в Redis, общие для всех процессов app.

Если Redis недоступен, запросы не останавливаются: лимит считается в памяти процесса.
От Redis зависят только заметки с паролем — остальное работает без него.
"""

import logging

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.realtime.rate_limit import KeyedRateLimiter
from app.settings import settings

logger = logging.getLogger(__name__)

# То же ведро токенов, что TokenBucket, но целиком внутри Redis: проверка и списание —
# одна атомарная операция, параллельные запросы не пройдут мимо лимита. Время — по часам
# Redis: у процессов app они могут расходиться
_TAKE_TOKEN = """
local now_parts = redis.call('TIME')
local now = tonumber(now_parts[1]) + tonumber(now_parts[2]) / 1000000
local rate = tonumber(ARGV[1])
local burst = tonumber(ARGV[2])
local state = redis.call('HMGET', KEYS[1], 'tokens', 'updated')
local tokens = tonumber(state[1]) or burst
local updated = tonumber(state[2]) or now
tokens = math.min(burst, tokens + math.max(0, now - updated) * rate)
local allowed = 0
if tokens >= 1 then
    tokens = tokens - 1
    allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', string.format('%.6f', tokens),
           'updated', string.format('%.6f', now))
-- Полное ведро ничем не отличается от отсутствующего: ключ живёт, пока не наполнится
redis.call('PEXPIRE', KEYS[1], math.ceil((burst - tokens) / rate * 1000) + 1000)
return allowed
"""


class RedisRateLimiter:
    """name — своё ведро на каждый вид запросов: загрузки не тратят лимит заметок."""

    def __init__(self, redis: Redis, *, name: str, rate: float, burst: int) -> None:
        self._name = name
        self._rate = rate
        self._burst = burst
        self._take = redis.register_script(_TAKE_TOKEN)
        self._fallback = KeyedRateLimiter(rate, burst)

    def bucket(self, key: str) -> str:
        return f"rl:{self._name}:{key}"

    async def allow(self, key: str) -> bool:
        try:
            return bool(await self._take(keys=[self.bucket(key)], args=[self._rate, self._burst]))
        except RedisError:
            logger.warning("Redis is unavailable: %s rate limit is counted in memory", self._name)
            return self._fallback.allow(key)


def create_upload_rate_limiter(redis: Redis) -> RedisRateLimiter:
    return RedisRateLimiter(
        redis,
        name="upload",
        rate=settings.UPLOAD_RATE_LIMIT_PER_MINUTE / 60,
        burst=settings.UPLOAD_RATE_LIMIT_BURST,
    )


def create_note_rate_limiter(redis: Redis) -> RedisRateLimiter:
    return RedisRateLimiter(
        redis,
        name="note",
        rate=settings.NOTE_RATE_LIMIT_PER_HOUR / 3600,
        burst=settings.NOTE_RATE_LIMIT_BURST,
    )

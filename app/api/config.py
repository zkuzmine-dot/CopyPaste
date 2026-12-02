from fastapi import APIRouter

from app.schemas.config import SiteConfig
from app.schemas.note import max_ttl
from app.settings import settings

router = APIRouter(prefix="/api", tags=["config"])


@router.get(
    "/config",
    response_model=SiteConfig,
    description="Настройки сервера, от которых зависит сайт: предел срока хранения заметок "
    "и адрес для жалоб.",
)
async def site_config() -> SiteConfig:
    limit = max_ttl()
    return SiteConfig(
        note_max_ttl_seconds=None if limit is None else int(limit.total_seconds()),
        abuse_email=settings.ABUSE_EMAIL,
    )

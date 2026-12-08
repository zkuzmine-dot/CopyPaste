from pydantic import BaseModel


class SiteConfig(BaseModel):
    # null — бессрочные заметки разрешены
    note_max_ttl_seconds: int | None
    # null — ссылок «Пожаловаться» нет
    abuse_email: str | None

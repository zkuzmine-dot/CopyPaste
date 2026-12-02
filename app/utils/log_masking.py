import logging
import re

# Код в адресе — уже доступ к заметке или каналу. В строке запроса — подпись и key_id ссылки
# на файл или имя загружаемого файла
_CODE = re.compile(r"(/(?:n|c|api/notes|api/channels|api/files|ws/channels)/)[^/?\s\"]+")
_QUERY = re.compile(r"(/[^\s\"?]*)\?[^\s\"]*")
MASK = "…"

# uvicorn пишет путь запроса в оба журнала: HTTP — в access, WebSocket — в error
UVICORN_LOGGERS = ("uvicorn.access", "uvicorn.error")


def mask_secrets(text: str) -> str:
    text = _CODE.sub(rf"\1{MASK}", text)
    return _QUERY.sub(rf"\1?{MASK}", text)


class SecretsFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = mask_secrets(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(
                mask_secrets(arg) if isinstance(arg, str) else arg for arg in record.args
            )
        return True


def install_log_masking() -> None:
    for name in UVICORN_LOGGERS:
        logger = logging.getLogger(name)
        if not any(isinstance(existing, SecretsFilter) for existing in logger.filters):
            logger.addFilter(SecretsFilter())

from __future__ import annotations

import logging

_CONFIGURED: set[str] = set()


def report(logger: logging.Logger, message: str, *args: object) -> None:
    """Log an exception. A broken log handler does not escape into the job."""
    try:
        logger.exception(message, *args)
    except Exception:
        return


def warn(logger: logging.Logger, message: str, *args: object) -> None:
    """Log a warning. A broken log handler does not escape into the job."""
    try:
        logger.warning(message, *args)
    except Exception:
        return


def get_logger(name: str) -> logging.Logger:
    """INFO logger that still prints when the process root logger is left at WARNING."""
    logger = logging.getLogger(name)
    if name in _CONFIGURED:
        return logger
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    _CONFIGURED.add(name)
    return logger

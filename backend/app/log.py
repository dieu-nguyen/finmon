from __future__ import annotations

import logging

_CONFIGURED: set[str] = set()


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

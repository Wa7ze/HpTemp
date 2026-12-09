"""Tiny in-process TTL cache (stand-in for Redis — no extra service).

Each worker process has its own copy, so entries carry a short TTL: with
several workers a write on one is seen by the others within `ttl` seconds,
while the worker that handled the write invalidates immediately.
"""
import threading
import time
from typing import Any, Callable

_lock = threading.Lock()
_store: dict[str, tuple[float, Any]] = {}


def get_or_set(key: str, ttl: float, producer: Callable[[], Any]) -> Any:
    now = time.monotonic()
    with _lock:
        hit = _store.get(key)
        if hit and hit[0] > now:
            return hit[1]
    value = producer()
    with _lock:
        _store[key] = (now + ttl, value)
    return value


def invalidate(*prefixes: str) -> None:
    """Drop every key starting with any of the prefixes (no args = clear all)."""
    with _lock:
        if not prefixes:
            _store.clear()
            return
        for k in [k for k in _store if k.startswith(prefixes)]:
            del _store[k]

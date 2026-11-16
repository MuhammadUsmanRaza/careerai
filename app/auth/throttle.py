"""Simple in-memory login throttling (brute-force protection).

After LOGIN_MAX_ATTEMPTS failed logins for the same email from the same IP
within LOGIN_LOCK_MINUTES, further attempts are refused until the window has
passed. Keying on (email, IP) stops password guessing without letting an
attacker lock a victim out from everywhere. State is per process and resets on
restart; use a shared store such as Redis for multi-server deployments.
"""
import threading
import time
from collections import defaultdict, deque

from flask import current_app

_failures = defaultdict(deque)
_lock = threading.Lock()


def _key(email, ip):
    return f"{(email or '').strip().lower()}|{ip or '-'}"


def _window():
    return current_app.config.get("LOGIN_LOCK_MINUTES", 15) * 60


def _prune(log, now):
    while log and now - log[0] > _window():
        log.popleft()


def seconds_locked(email, ip):
    """Seconds until the next attempt is allowed (0 = allowed now)."""
    now = time.monotonic()
    with _lock:
        log = _failures[_key(email, ip)]
        _prune(log, now)
        if len(log) >= current_app.config.get("LOGIN_MAX_ATTEMPTS", 5):
            return int(_window() - (now - log[0])) + 1
        return 0


def record_failure(email, ip):
    with _lock:
        _failures[_key(email, ip)].append(time.monotonic())


def reset(email, ip):
    with _lock:
        _failures.pop(_key(email, ip), None)


def reset_all():
    with _lock:
        _failures.clear()

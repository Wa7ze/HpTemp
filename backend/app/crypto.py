"""
Field-level encryption for sensitive user data stored in the database.

FIELD_KEY env var: a Fernet key (44-char base64).
If FIELD_KEY is not set, falls back to a key derived from SECRET_KEY.

safe_decrypt tries ALL available keys so a key change (e.g. adding FIELD_KEY
after data was encrypted with SECRET_KEY) never causes garbled output — rows
encrypted with the old key are still readable and get re-encrypted on the next
encrypt_user_fields run.
"""
import os
import hmac
import hashlib
import base64
from functools import lru_cache
from cryptography.fernet import Fernet, InvalidToken


# Key objects are built once per key value (rebuilding them, and re-hashing
# SECRET_KEY, on every decrypt was a measurable per-row cost).
@lru_cache(maxsize=4)
def _fernet_for_field_key(k: str) -> Fernet:
    return Fernet(k.encode())


@lru_cache(maxsize=4)
def _fernet_for_secret(secret: str) -> Fernet:
    key_bytes = hashlib.sha256(secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key_bytes))


def _fernet_from_field_key() -> Fernet | None:
    k = os.environ.get("FIELD_KEY", "")
    return _fernet_for_field_key(k) if k else None


def _fernet_from_secret_key() -> Fernet | None:
    secret = os.environ.get("SECRET_KEY", "")
    return _fernet_for_secret(secret) if secret else None


def _primary_fernet() -> Fernet:
    """The key used for NEW encryptions (FIELD_KEY wins over SECRET_KEY)."""
    f = _fernet_from_field_key() or _fernet_from_secret_key()
    if f:
        return f
    raise RuntimeError(
        "Neither FIELD_KEY nor SECRET_KEY is set. "
        "Set SECRET_KEY (or generate a FIELD_KEY) in your .env file."
    )


def _all_fernets() -> list[Fernet]:
    """All available keys, primary first. Used for decryption so a key
    rotation never breaks existing tokens."""
    keys = []
    fk = _fernet_from_field_key()
    if fk:
        keys.append(fk)
    sk = _fernet_from_secret_key()
    if sk:
        keys.append(sk)
    return keys


def encrypt(value: str) -> str:
    return _primary_fernet().encrypt(value.encode()).decode()


def needs_reencrypt(value: str) -> bool:
    """Return True if the stored value was encrypted with a non-primary key."""
    if not value:
        return False
    primary = _primary_fernet()
    try:
        primary.decrypt(value.encode())
        return False  # primary key works — no re-encryption needed
    except Exception:
        return True   # encrypted with a different (old) key


def safe_decrypt(value: str | None) -> str | None:
    """Decrypt a Fernet token, trying every available key.
    Returns plaintext if the value was never encrypted (legacy rows)."""
    if not value:
        return value
    return _decrypt_cached(value)


# A given ciphertext always decrypts to the same plaintext, so results are
# memoised: list endpoints decrypt the same few users over and over.
@lru_cache(maxsize=8192)
def _decrypt_cached(value: str) -> str:
    for f in _all_fernets():
        try:
            return f.decrypt(value.encode()).decode()
        except Exception:
            continue
    return value  # plaintext fallback for unmigrated rows


def lookup_hash(value: str) -> str:
    """Deterministic HMAC-SHA256 — used as a searchable index in the DB."""
    k = os.environ.get("FIELD_KEY") or os.environ.get("SECRET_KEY") or "dev"
    return hmac.new(k.encode(), value.lower().encode(), hashlib.sha256).hexdigest()

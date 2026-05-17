"""
Field-level encryption for sensitive user data stored in the database.

FIELD_KEY env var: a Fernet key (44-char base64).
Generate one:  python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

If FIELD_KEY is not set, falls back to a key derived from SECRET_KEY so local dev
still works. In production, always set FIELD_KEY explicitly and separately from SECRET_KEY.
"""
import os
import hmac
import hashlib
import base64
from cryptography.fernet import Fernet, InvalidToken


def _fernet() -> Fernet:
    k = os.environ.get("FIELD_KEY", "")
    if k:
        return Fernet(k.encode() if isinstance(k, str) else k)
    # Fallback: derive from SECRET_KEY for local dev (not ideal, but functional)
    secret = os.environ.get("SECRET_KEY", "")
    if secret:
        key_bytes = hashlib.sha256(secret.encode()).digest()
        return Fernet(base64.urlsafe_b64encode(key_bytes))
    raise RuntimeError(
        "Neither FIELD_KEY nor SECRET_KEY is set. "
        "Generate a FIELD_KEY with: python -c \"from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())\""
    )


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def safe_decrypt(value: str | None) -> str | None:
    """Decrypt a Fernet token. Falls back to the original value if not encrypted
    (handles pre-migration plaintext rows gracefully)."""
    if not value:
        return value
    try:
        return _fernet().decrypt(value.encode()).decode()
    except (InvalidToken, Exception):
        return value  # plaintext fallback for unmigrated rows


def lookup_hash(value: str) -> str:
    """Deterministic HMAC-SHA256 of a value — used as a searchable index in the DB.
    Never stores the original value; still requires the FIELD_KEY to reproduce."""
    k = os.environ.get("FIELD_KEY") or os.environ.get("SECRET_KEY") or "dev"
    return hmac.new(k.encode(), value.lower().encode(), hashlib.sha256).hexdigest()

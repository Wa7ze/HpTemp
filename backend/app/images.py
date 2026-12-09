"""Photo optimisation: re-encode uploads as WebP and build a small thumbnail.

Photos stay in Postgres as data URLs (no external storage), but a 4 MB phone
JPEG becomes a ~150-300 KB WebP plus a ~10-20 KB thumbnail that lists load.
Anything Pillow can't open (PDF, HEIC without a plugin, ...) is kept as-is.
"""
import base64
import io

from PIL import Image, ImageOps

FULL_MAX = 1600   # longest edge of the stored "full" image
THUMB_MAX = 320   # longest edge of the thumbnail


def _to_webp(img: Image.Image, max_edge: int, quality: int) -> bytes:
    img = img.copy()
    img.thumbnail((max_edge, max_edge), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=4)
    return buf.getvalue()


def _data_url(mime: str, raw: bytes) -> str:
    return f"data:{mime};base64,{base64.b64encode(raw).decode()}"


def process_upload(content: bytes, mime: str) -> tuple[str, str | None]:
    """Return (full_data_url, thumb_data_url_or_None)."""
    try:
        img = Image.open(io.BytesIO(content))
        img = ImageOps.exif_transpose(img)       # respect phone rotation
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
        full = _to_webp(img, FULL_MAX, 80)
        thumb = _to_webp(img, THUMB_MAX, 70)
        # Never make a file bigger than the original (e.g. tiny optimised PNGs)
        if len(full) >= len(content) and mime.startswith("image/"):
            return _data_url(mime, content), _data_url("image/webp", thumb)
        return _data_url("image/webp", full), _data_url("image/webp", thumb)
    except Exception:
        return _data_url(mime or "application/octet-stream", content), None


def optimise_existing(data_url: str) -> tuple[str, str | None] | None:
    """Re-process a stored data URL. Returns None when it isn't a convertible image."""
    if not data_url or not data_url.startswith("data:image/"):
        return None
    try:
        header, b64 = data_url.split(",", 1)
        mime = header[5:].split(";", 1)[0]
        return process_upload(base64.b64decode(b64), mime)
    except Exception:
        return None

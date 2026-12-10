"""Normalization rules shared by the Excel import, the Word handover-form import
and the company-structure import. Pure functions, no database access."""
from __future__ import annotations

import re
import unicodedata
from datetime import date

_NULL_SERIALS = {"", "none", "?", "-", "--", "n/a", "na", "null", "nil", "nan"}
_EMP_RE = re.compile(r"^E\d{4,6}$")


def clean_text(v) -> str | None:
    if v is None:
        return None
    s = " ".join(str(v).replace(" ", " ").split())
    return s or None


def display_name(v) -> str | None:
    """Storage form of a person's name (same as the existing Excel import)."""
    s = clean_text(v)
    return s.title() if s else None


def name_key(v) -> str:
    """Exact-match key: lowercase, dots removed, spaces collapsed."""
    s = clean_text(v) or ""
    s = s.replace(".", " ")
    return " ".join(s.lower().split())


def serial(v) -> str | None:
    s = clean_text(v)
    if s is None or s.lower() in _NULL_SERIALS:
        return None
    return s.replace(" ", "").upper()


def employee_no(v) -> tuple[str | None, bool]:
    """(value, looks_valid). E0 4374 -> E04374. Unusual values are kept as written."""
    s = clean_text(v)
    if not s:
        return None, True
    compact = s.replace(" ", "").upper()
    if _EMP_RE.match(compact):
        return compact, True
    return s, False


def form_date(v) -> tuple[str | None, bool]:
    """DD/MM/YYYY (also - or .) -> ISO date string. (value, valid)."""
    s = clean_text(v)
    if not s:
        return None, True
    m = re.search(r"(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2,4})", s)
    if not m:
        return None, False
    d, mth, y = (int(x) for x in m.groups())
    if y < 100:
        y += 2000
    try:
        return date(y, mth, d).isoformat(), True
    except ValueError:
        return None, False


# ── Fuzzy-ish name suggestions (rules only, no ML) ───────────────────────────

_TRANSLIT = [
    (r"\bmu?hamm?[ae]d\b", "mohamed"),
    (r"\bmohd\b", "mohamed"),
    (r"\bahm[ae]d\b", "ahmed"),
    (r"\babd(?:ul|el|al)?[\s-]?", "abd"),
    (r"\b(?:al|el)[\s-]", "al"),
    (r"ou", "u"),
    (r"ee", "i"),
    (r"oo", "u"),
    (r"ph", "f"),
]


def fuzzy_key(v) -> str:
    """Spelling-variant tolerant key: Ahmad/Ahmed, Mohammed/Mohamed,
    doubled letters (Sammy -> Samy), Al-/El- prefixes, accents."""
    s = unicodedata.normalize("NFKD", name_key(v))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.replace("-", " ")
    for pat, rep in _TRANSLIT:
        s = re.sub(pat, rep, s)
    s = re.sub(r"(.)\1+", r"\1", s)          # collapse doubled letters
    s = re.sub(r"[^a-z؀-ۿ ]", "", s)
    return " ".join(s.split())


def name_similarity(a: str, b: str) -> tuple[float, str]:
    """Score 0..1 and a short reason. Used only to SUGGEST matches."""
    from difflib import SequenceMatcher
    fa, fb = fuzzy_key(a), fuzzy_key(b)
    if not fa or not fb:
        return 0.0, ""
    if fa == fb:
        return 0.97, "same name, different spelling"
    ta, tb = fa.split(), fb.split()
    if len(ta) >= 2 and len(tb) >= 2:
        sa, sb = set(ta), set(tb)
        if sa <= sb or sb <= sa:
            if ta[0] == tb[0] and ta[-1] == tb[-1]:
                return 0.93, "same first and last name"
            return 0.88, "all name parts appear in the other name"
    ratio = SequenceMatcher(None, fa, fb).ratio()
    if ta and tb and ta[0] == tb[0] and SequenceMatcher(None, ta[-1], tb[-1]).ratio() >= 0.8:
        ratio = max(ratio, 0.86)
    return ratio, "similar spelling"


# ── OS / piped values (used by the data-issues scanner) ─────────────────────

_OS_RE = re.compile(r"(windows|win\s*\d|window\s*\d|mac\s*os|macos|ubuntu|linux|chrome\s*os|ios|android)", re.I)


def looks_like_os(v) -> bool:
    s = clean_text(v)
    return bool(s and _OS_RE.search(s))


def is_piped(v) -> bool:
    return bool(v) and "|" in str(v)

"""Excel inventory sheets -> import records (same layout the old upload
endpoint accepted: Sr.No | Name | Location | PC | LP | PC-OS | LP-OS | Brand |
Model | Serial No. | Computer Name | Screen, one sheet per site)."""
from __future__ import annotations

import io
import re
import pandas as pd

from . import normalize as N

# ── Column detection ───────────────────────────────────────────────────────────
# Based on the exact Excel format: Sr.No | Name | Location | PC | LP |
#   PC-OS | LP-OS | Brand | Model | Serial No. | Computer Name | Screen

COLUMN_PATTERNS: dict[str, list[str]] = {
    "name": [
        r"^name$",
        r"^employee$",
        r"^staff$",
        r"^person$",
        r"employee.?name",
        r"full.?name",
        r"staff.?name",
    ],
    "location": [
        r"^location$",
        r"^branch$",
        r"^site$",
        r"^office$",
        r"^department$",
        r"^dept$",
    ],
    # PC column (D): 1 or 2 means the employee has that many PCs
    "has_pc": [
        r"^pc$",
        r"^desktop$",
        r"^has.?pc$",
        r"^has.?desktop$",
    ],
    # LP column (E): 1 means the employee has a laptop
    "has_laptop": [
        r"^lp$",
        r"^laptop$",
        r"^has.?laptop$",
    ],
    # PC-OS column (F)
    "pc_os": [
        r"^pc.?os$",
        r"^pc.?operating",
        r"^desktop.?os$",
        r"^windows.?version$",
        r"^os.?pc$",
    ],
    # LP-OS column (G)
    "lp_os": [
        r"^lp.?os$",
        r"^lp.?operating",
        r"^laptop.?os$",
        r"^os.?lp$",
        r"^os.?laptop$",
    ],
    "brand": [
        r"^brand$",
        r"^make$",
        r"^manufacturer$",
        r"^vendor$",
    ],
    "model": [
        r"^model$",
        r"^model.?no",
        r"^device.?model$",
        r"^computer.?model$",
    ],
    # "Serial No." column (J)
    "serial_number": [
        r"^serial.?no",
        r"^serial$",
        r"^serial.?number$",
        r"^sn$",
        r"^asset.?no",
        r"^asset.?tag$",
    ],
    # "Computer Name" column (K)
    "device_name": [
        r"^computer.?name$",
        r"^device.?name$",
        r"^pc.?name$",
        r"^hostname$",
        r"^host.?name$",
        r"^machine.?name$",
    ],
    # "Screen" column (L): integer count of monitors
    "screen_count": [
        r"^screen",
        r"^monitors?$",
        r"^no.?of.?screen",
        r"^num.?screen",
        r"^monitor.?count$",
    ],
    # Extension number (phone extension)
    "ext_num": [
        r"^ext\.?(\s*no\.?|\s*num)?$",
        r"^extension$",
        r"^phone.?ext",
        r"^ext.?number$",
    ],
    # Employee / payroll number
    "employee_num": [
        r"^emp\.?\s*(no\.?|num|id|number)?$",
        r"^employee.?(no\.?|num|id|number)$",
        r"^payroll.?(no\.?|num|id)?$",
        r"^staff.?(no\.?|id)$",
        r"^personnel.?no\.?$",
    ],
    # IP address
    "ip_address": [
        r"^ip$",
        r"^ip.?address$",
        r"^ipv?4?$",
        r"^network.?address$",
    ],
}

# Row values in the Name column that should be skipped (subheaders / totals / serial col)
_SKIP_NAME_RE = re.compile(
    r"^(name|employee|staff|person|employee.?name|full.?name"
    r"|total|grand.?total|sum|sr\.?\s*no\.?|serial|s\.?\s*no\.?)$",
    re.IGNORECASE,
)


def _norm(raw: str) -> str:
    """Lowercase, convert all separators → space, collapse spaces."""
    s = raw.strip().lower()
    s = re.sub(r"[_\-/\\.]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def detect_column(raw: str) -> str | None:
    col = _norm(raw)
    for field, patterns in COLUMN_PATTERNS.items():
        for pat in patterns:
            if re.search(pat, col):
                return field
    return None


def _find_header_row(xl: pd.ExcelFile, sheet_name: str) -> int:
    """Scan the first 10 rows and return the index of the row with the most recognised headers."""
    try:
        sample = xl.parse(sheet_name, header=None, dtype=str, nrows=10).fillna("")
    except Exception:
        return 0
    best_row, best_hits = 0, 0
    for idx, row in sample.iterrows():
        hits = sum(1 for cell in row if pd.notna(cell) and detect_column(str(cell)) is not None)
        if hits > best_hits:
            best_hits = hits
            best_row = int(idx)
    return best_row if best_hits >= 2 else 0


def _detect_site(sheet_name: str) -> str:
    """Map an Excel sheet name → canonical site name."""
    s = sheet_name.strip().lower()
    if "head" in s or s == "ho":
        return "Head Office"
    if "service" in s or "sc" in s or "showroom" in s:
        return "Service Center"
    if "factory" in s or "arac" in s or "wh" in s:
        return "Factory"
    return sheet_name.strip().title()


def coerce(field: str, raw) -> any:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in ("nan", "none", "null", "-", "n/a", "na", "?", ""):
        return None
    if field in ("has_laptop", "has_pc"):
        # Excel stores 1 as "1" or "1.0"; any non-zero number = has device
        try:
            return int(float(s)) != 0
        except (ValueError, OverflowError):
            return s.lower() in ("yes", "true", "y", "✓", "x")
    if field == "screen_count":
        try:
            return int(float(s))
        except Exception:
            return 0
    return s


def _is_valid_name(raw_name: str) -> bool:
    """Return False if the value looks like a column header, row number, or total row."""
    if re.match(r"^\d+[\d\s.]*$", raw_name.strip()):
        return False  # purely numeric → serial / row number
    if _SKIP_NAME_RE.search(raw_name.strip()):
        return False
    return True



def parse_excel(data: bytes) -> dict:
    """{"records": [...], "sites": [...], "columns_found": [...]}; raises ValueError if unreadable."""
    try:
        xl = pd.ExcelFile(io.BytesIO(data))
    except Exception as e:
        raise ValueError(f"Cannot open the Excel file: {e}")

    merged: dict[str, dict] = {}
    all_detected: dict[str, str] = {}
    for sheet_name in xl.sheet_names:
        site = _detect_site(sheet_name)
        header_row = _find_header_row(xl, sheet_name)
        try:
            df = xl.parse(sheet_name, header=header_row, dtype=str).dropna(how="all")
        except Exception:
            continue
        col_map: dict[str, str] = {}
        seen: set[str] = set()
        for raw_col in df.columns:
            field = detect_column(str(raw_col))
            if field and field not in seen:
                col_map[raw_col] = field
                seen.add(field)
                all_detected[str(raw_col)] = field
        if "name" not in seen:
            continue
        name_col = next(c for c, f in col_map.items() if f == "name")
        for idx, row in df.iterrows():
            raw_name = coerce("name", row.get(name_col))
            if not raw_name or not _is_valid_name(raw_name):
                continue
            name = " ".join(raw_name.split()).title()
            entry = merged.setdefault(name, {"site": site, "_rows": []})
            entry["_rows"].append(f"{sheet_name}!{int(idx) + header_row + 2}")
            for raw_col, field in col_map.items():
                if field == "name":
                    continue
                val = coerce(field, row.get(raw_col))
                if val is not None:
                    entry[field] = val   # last non-empty value wins (same person on several rows)

    if not merged:
        raise ValueError("No usable rows found. Check that a sheet has a Name column.")

    records = []
    for name, data_ in merged.items():
        emp_no, ok = N.employee_no(data_.get("employee_num"))
        legacy = {k: v for k, v in data_.items() if not k.startswith("_")}
        records.append({
            "kind": "xlsx",
            "row_label": name,
            "rows": data_["_rows"],
            "employee": {"name": name, "employee_no": emp_no if ok else None},
            "legacy": legacy,
            "devices": [],
            "accessories": [],
            "warnings": [],
            "unknown_labels": [],
        })
    return {
        "records": records,
        "sites": sorted({r["legacy"].get("site") for r in records if r["legacy"].get("site")}),
        "columns_found": [f'"{raw}" -> {field}' for raw, field in sorted(all_detected.items())],
    }

from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, Query
from sqlalchemy.orm import Session
import pandas as pd
import io
import re
from ..database import get_db
from .. import models, schemas, crypto
from ..auth import hash_password
from .auth import require_admin

router = APIRouter()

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


# ── Endpoint ───────────────────────────────────────────────────────────────────

# Plain `def`: pandas parsing + bulk DB writes run in FastAPI's thread pool
# instead of stalling the event loop for every other request.
@router.post("/excel", response_model=schemas.UploadResult)
def upload_excel(
    file: UploadFile = File(...),
    fresh: bool = Query(False, description="Wipe all employee data before importing"),
    db: Session = Depends(get_db),
    _: models.User = Depends(require_admin),
):
    if not file.filename.endswith((".xlsx", ".xls")):
        raise HTTPException(status_code=400, detail="Only .xlsx / .xls files accepted")

    contents = file.file.read()
    errors: list[str] = []

    try:
        xl = pd.ExcelFile(io.BytesIO(contents))
    except Exception as e:
        return schemas.UploadResult(
            users_created=0, devices_updated=0,
            errors=[f"Cannot open file: {e}"],
        )

    # ── Fresh import: wipe all employee data first ─────────────────────────────
    if fresh:
        non_admin_ids = [
            row.id for row in db.query(models.User.id)
                                 .filter(models.User.role != "Admin").all()
        ]
        if non_admin_ids:
            db.query(models.Ticket).filter(
                models.Ticket.creator_id.in_(non_admin_ids)
            ).delete(synchronize_session=False)
        db.query(models.Device).delete(synchronize_session=False)
        db.query(models.User).filter(
            models.User.role != "Admin"
        ).delete(synchronize_session=False)
        db.commit()

    # ── Parse sheets ───────────────────────────────────────────────────────────
    # merged[name] = {"site": ..., "location": ..., "has_laptop": ..., ...}
    # Same person can appear on multiple rows (once for LP, once for PC).
    # Last non-null value wins for each field.
    merged: dict[str, dict] = {}
    all_detected: dict[str, str] = {}

    for sheet_name in xl.sheet_names:
        site = _detect_site(sheet_name)
        header_row = _find_header_row(xl, sheet_name)

        try:
            df = xl.parse(sheet_name, header=header_row, dtype=str).dropna(how="all")
        except Exception:
            continue

        # Map raw column header → canonical field (first match per field)
        col_map: dict[str, str] = {}
        seen_fields: set[str] = set()
        for raw_col in df.columns:
            field = detect_column(str(raw_col))
            if field and field not in seen_fields:
                col_map[raw_col] = field
                seen_fields.add(field)
                all_detected[str(raw_col)] = field

        if "name" not in seen_fields:
            continue  # no recognisable name column → skip sheet

        name_col = next(c for c, f in col_map.items() if f == "name")

        for _, row in df.iterrows():
            raw_name = coerce("name", row.get(name_col))
            if not raw_name or not _is_valid_name(raw_name):
                continue

            name = " ".join(raw_name.split()).title()

            if name not in merged:
                merged[name] = {"site": site}
            else:
                # Keep the site from whichever sheet is more specific
                # (first occurrence wins for site)
                pass

            for raw_col, field in col_map.items():
                if field == "name":
                    continue
                val = coerce(field, row.get(raw_col))
                if val is not None:
                    merged[name][field] = val   # last non-null wins

    if not merged:
        raw_headers: list[str] = []
        for sn in xl.sheet_names:
            hr = _find_header_row(xl, sn)
            try:
                df2 = xl.parse(sn, header=hr, dtype=str, nrows=0)
                raw_headers += [str(c) for c in df2.columns]
            except Exception:
                pass
        hint = f"Headers found: {', '.join(raw_headers[:20])}" if raw_headers else ""
        return schemas.UploadResult(
            users_created=0, devices_updated=0,
            errors=["No usable rows found. Check that a sheet has a Name column.", hint],
        )

    # ── Write to database ──────────────────────────────────────────────────────
    users_created = 0
    devices_updated = 0

    try:
        # Auto-create any new site names detected from sheet names
        detected_sites = {data["site"] for data in merged.values() if data.get("site")}
        existing_site_names = {s.name for s in db.query(models.Site).all()}
        for site_name in detected_sites:
            if site_name and site_name not in existing_site_names:
                db.add(models.Site(name=site_name))
        db.flush()

        # Pre-load all users once — Python-side lookup (name/email are encrypted)
        all_db_users = db.query(models.User).all()
        user_by_name = {u.name.lower(): u for u in all_db_users if u.name}
        existing_email_hashes = {u.email_hash for u in all_db_users if u.email_hash}

        # All devices in one query (was one query per person)
        device_by_user: dict[int, models.Device] = {}
        for d in db.query(models.Device).filter(models.Device.assigned_user_id.isnot(None)).order_by(models.Device.id):
            device_by_user.setdefault(d.assigned_user_id, d)

        # bcrypt is deliberately slow (~0.25 s); every new account gets the same
        # default password, so hash it once per upload rather than once per user.
        default_hash = None

        for name, data in merged.items():
            # ── User ──
            user = user_by_name.get(name.lower())
            if not user:
                parts = name.split()
                first_initial = re.sub(r"[^a-z]", "", parts[0].lower())[:1]
                last_name = re.sub(r"[^a-z]", "", parts[-1].lower())
                base = first_initial + last_name
                email = f"{base}@alessa.com.sa"
                suffix = 1
                while crypto.lookup_hash(email) in existing_email_hashes:
                    email = f"{base}{suffix}@alessa.com.sa"
                    suffix += 1
                existing_email_hashes.add(crypto.lookup_hash(email))
                user = models.User(
                    name=name, email=email, role="Employee",
                    location=data.get("location"),
                    hashed_password=default_hash or (default_hash := hash_password("Password@123")),
                )
                db.add(user)
                db.flush()
                users_created += 1
            else:
                if data.get("location") and not user.location:
                    user.location = data["location"]

            # ── Device ──
            device = device_by_user.get(user.id)

            if not device:
                device = models.Device(assigned_user_id=user.id)
                db.add(device)
                device_by_user[user.id] = device

            if device.cleared:
                device.cleared = False
                device.cleared_at = None
                device.cleared_by_id = None
                device.clearance_notes = None

            for field in ("site", "location", "device_name", "brand", "model",
                          "serial_number", "has_laptop", "has_pc",
                          "lp_os", "pc_os", "screen_count",
                          "ext_num", "employee_num", "ip_address"):
                val = data.get(field)
                if val is not None:
                    setattr(device, field, val)

            devices_updated += 1

        db.commit()

    except Exception as e:
        db.rollback()
        errors.append(f"Database error: {e}")

    columns_found = [
        f'"{raw}" → {field}'
        for raw, field in sorted(all_detected.items())
    ]

    return schemas.UploadResult(
        users_created=users_created,
        devices_updated=devices_updated,
        errors=errors,
        columns_found=columns_found,
    )

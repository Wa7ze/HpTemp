"""Rule-based parser for signed device handover forms (.docx).

No AI / ML: python-docx opens the file, then the document XML is walked to read
label/value pairs from tables (value to the right, to the left for RTL
layouts, or below) and from "Label: value" paragraphs. Labels come from
handover_labels.json. Checkbox symbols (Wingdings, Unicode boxes, Word
checkbox controls) are read so ticked device rows and the New / Maintenance /
Relocation choice are known.
"""
from __future__ import annotations

import io
import json
import re
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

from . import normalize as N

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
W14 = "{http://schemas.microsoft.com/office/word/2010/wordml}"

CHECKED, UNCHECKED = "☒", "☐"
# Wingdings / Wingdings 2 code points used for boxes and ticks in Word forms
_SYM_CHECKED = {"F0FE", "F0FD", "F0FC", "F078", "F0FB", "F052", "F054", "F050"}
_SYM_UNCHECKED = {"F0A8", "F06F", "F071", "F0A3", "F0A1", "F030", "F0A2"}
_UNI_CHECKED = {"☒", "☑", "✓", "✔", "✅", "■"}
_UNI_UNCHECKED = {"☐", "□", "○"}

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_UNPACKED_BYTES = 20 * 1024 * 1024
LABELS_PATH = Path(__file__).with_name("handover_labels.json")


class ParseError(Exception):
    """A file that cannot be imported, with a message for the admin."""


# ── Label dictionary ─────────────────────────────────────────────────────────

_AR_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟـ]")


def norm_label(s: str) -> str:
    s = _AR_DIACRITICS.sub("", s or "")
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي")
    s = s.lower()
    s = re.sub(r"[.:：#()\[\]*،,\-_/\\]", " ", s)
    return " ".join(s.split())


def label_parts(s: str) -> list[str]:
    """Whole text plus its Arabic part and its Latin part ('الاسمName')."""
    s = s or ""
    ar = " ".join(re.findall(r"[؀-ۿ][؀-ۿ\s]*", s))
    la = re.sub(r"[؀-ۿ]", " ", s)
    out = []
    for p in (s, ar, la):
        n = norm_label(p)
        if n and n not in out:
            out.append(n)
    return out


@dataclass
class Labels:
    fields: dict[str, dict[str, str]]        # side -> {label: field}
    options: dict[str, dict[str, str]]       # field -> {label: option}
    sections: dict[str, str]                 # label -> side
    device_columns: dict[str, str]
    status_columns: dict[str, str]           # label -> display value
    device_types: dict[str, str]
    accessories: dict[str, str]
    ignore: set[str]

    @classmethod
    def load(cls, path: Path = LABELS_PATH) -> "Labels":
        cfg = json.loads(path.read_text(encoding="utf-8"))
        fields: dict[str, dict[str, str]] = {"to": {}, "from": {}, "any": {}}
        options: dict[str, dict[str, str]] = {}
        for key, spec in cfg["fields"].items():
            for lab in spec["labels"]:
                fields[spec.get("side", "any")].setdefault(norm_label(lab), key)
            for opt, labs in (spec.get("options") or {}).items():
                for lab in labs:
                    options.setdefault(key, {})[norm_label(lab)] = opt

        def flat(d: dict[str, list[str]]) -> dict[str, str]:
            return {norm_label(l): k for k, labs in d.items() for l in labs}

        return cls(
            fields=fields,
            options=options,
            sections=flat(cfg["sections"]),
            device_columns=flat(cfg["device_columns"]),
            status_columns={norm_label(l): l for l in cfg["device_status_columns"]},
            device_types=flat(cfg["device_types"]),
            accessories=flat(cfg["accessories"]),
            ignore={norm_label(x) for x in cfg["ignore"]},
        )

    def lookup(self, table: dict[str, str], text: str) -> str | None:
        for p in label_parts(text):
            if p in table:
                return table[p]
        return None

    def field_for(self, text: str, side: str | None) -> str | None:
        """'IGNORE', a field key, or None."""
        parts = label_parts(text)
        if not parts:
            return None
        if any(p in self.ignore for p in parts):
            return "IGNORE"
        sides = [side, "any"] if side in ("to", "from") else ["to", "any"]
        for sd in sides:
            for p in parts:
                if p in self.fields[sd]:
                    return self.fields[sd][p]
        return None


# ── Document model ───────────────────────────────────────────────────────────

@dataclass
class Cell:
    el: object
    col: int
    span: int
    text: str            # text with checkbox markers, nested tables excluded
    paras: list[str]


def _symbol(node) -> str | None:
    tag = node.tag
    if tag == W + "sym":
        ch = (node.get(W + "char") or "").upper()
        if ch in _SYM_CHECKED:
            return CHECKED
        if ch in _SYM_UNCHECKED:
            return UNCHECKED
        return None
    if tag == W14 + "checkbox":
        chk = node.find(W14 + "checked")
        return CHECKED if chk is not None and chk.get(W14 + "val") in ("1", "true") else UNCHECKED
    return None


def _text_of(el, skip_nested=True) -> list[str]:
    """Paragraph texts under el (with checkbox markers), not entering nested tables."""
    paras: list[str] = []

    def walk_para(p) -> str:
        out = []
        for node in p.iter():
            if node.tag == W + "t":
                t = node.text or ""
                for ch in t:
                    if ch in _UNI_CHECKED and len(t.strip()) <= 2:
                        out.append(CHECKED)
                    elif ch in _UNI_UNCHECKED:
                        out.append(UNCHECKED)
                    else:
                        out.append(ch)
            elif node.tag == W + "tab":
                out.append(" ")
            else:
                s = _symbol(node)
                if s:
                    out.append(s)
        return "".join(out)

    if el.tag == W + "p":
        return [walk_para(el)]

    def walk(node):
        for ch in node:
            if ch.tag == W + "p":
                paras.append(walk_para(ch))
            elif ch.tag == W + "tbl" and skip_nested:
                continue
            else:
                walk(ch)
    walk(el)
    return paras


def _rows(tbl) -> list[list[Cell]]:
    rows = []
    for tr in tbl.findall(W + "tr"):
        col = 0
        cells = []
        grid_before = tr.find(f"{W}trPr/{W}gridBefore")
        if grid_before is not None:
            col += int(grid_before.get(W + "val") or 0)
        for tc in tr.findall(W + "tc"):
            span_el = tc.find(f"{W}tcPr/{W}gridSpan")
            span = int(span_el.get(W + "val")) if span_el is not None else 1
            paras = _text_of(tc)
            text = " ".join(p.strip() for p in paras if p.strip())
            cells.append(Cell(tc, col, span, text, [p.strip() for p in paras]))
            col += span
        rows.append(cells)
    return rows


def _strip_marks(s: str) -> str:
    return " ".join(s.replace(CHECKED, " ").replace(UNCHECKED, " ").split())


def _is_checked(s: str) -> bool:
    return CHECKED in s


# ── Parser ───────────────────────────────────────────────────────────────────

@dataclass
class _State:
    labels: Labels
    values: dict[str, str] = field(default_factory=dict)
    raw: dict[str, str] = field(default_factory=dict)
    devices: list[dict] = field(default_factory=list)
    accessories: list[str] = field(default_factory=list)
    monitor_without_serial: bool = False
    unknown: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    recognised: int = 0
    lines: list[str] = field(default_factory=list)

    def put(self, key: str, value: str, side: str | None):
        value = value.strip()
        if not value:
            return
        self.recognised += 1
        if key not in self.values:
            self.values[key] = value
        elif self.values[key] != value and key not in ("form_no",):
            self.warnings.append(f"'{key}' appears twice with different values; kept '{self.values[key]}', ignored '{value}'")

    def unknown_label(self, text: str):
        t = _strip_marks(text)
        if t and t not in self.unknown:
            self.unknown.append(t)


def _looks_like_label(text: str) -> bool:
    t = _strip_marks(text)
    return 1 < len(t) <= 40 and not re.fullmatch(r"[\d\s/.\-:]+", t) and len(t.split()) <= 6


def _device_grid_columns(st: _State, row: list[Cell]) -> dict[int, str] | None:
    cols: dict[int, str] = {}
    for c in row:
        t = _strip_marks(c.text)
        key = st.labels.lookup(st.labels.device_columns, t)
        if key:
            cols[c.col] = key
        elif any(p in st.labels.status_columns for p in label_parts(t)):
            cols[c.col] = "status:" + next(st.labels.status_columns[p] for p in label_parts(t) if p in st.labels.status_columns)
    hits = sum(1 for v in cols.values() if v in ("type", "model", "brand", "serial"))
    return cols if hits >= 2 else None


def _parse_device_grid(st: _State, rows: list[list[Cell]], start: int, cols: dict[int, str]) -> None:
    for row in rows[start + 1:]:
        by_col = {c.col: c for c in row}
        vals: dict[str, str] = {}
        status = None
        first = row[0] if row else None
        for col, key in cols.items():
            c = by_col.get(col)
            if c is None:
                continue
            if key.startswith("status:"):
                if _is_checked(c.text):
                    status = key.split(":", 1)[1]
            elif key == "type":
                vals["type"] = c.text
            else:
                vals[key] = _strip_marks(c.text)
        type_cell = vals.get("type") or (first.text if first else "")
        label = _strip_marks(type_cell)
        ticked = _is_checked(type_cell)
        has_data = any(vals.get(k) for k in ("model", "brand", "serial", "computer_name"))
        if not (ticked or has_data):
            continue
        dtype = st.labels.lookup(st.labels.device_types, label)
        acc = None if dtype else st.labels.lookup(st.labels.accessories, label)
        serial_raw = vals.get("serial") or None
        entry = {
            "row_label": label,
            "type": dtype,
            "brand": N.clean_text(vals.get("brand")),
            "model": N.clean_text(vals.get("model")),
            "serial": N.serial(serial_raw),
            "serial_raw": serial_raw,
            "computer_name": N.clean_text(vals.get("computer_name")),
            "os": N.clean_text(vals.get("os")),
            "status": status,
            "request_no": N.clean_text(vals.get("request_no")),
            "remarks": N.clean_text(vals.get("remarks")),
        }
        st.recognised += 1
        if dtype == "Monitor" and not (entry["serial"] or entry["model"]):
            st.monitor_without_serial = True
            st.accessories.append("Monitor")
        elif dtype:
            st.devices.append(entry)
        else:
            name = acc or label or "Item"
            if not acc and label:
                st.unknown_label(label)
            extra = ", ".join(x for x in (entry["brand"], entry["model"],
                                          f"SN {entry['serial']}" if entry["serial"] else None) if x)
            st.accessories.append(f"{name} ({extra})" if extra else name)


def _value_near(rows, r, i, consumed, st, side) -> tuple[str | None, tuple | None]:
    row = rows[r]

    def usable(c: Cell | None):
        if c is None or (r, c.col) in consumed:
            return False
        if not _strip_marks(c.text) and CHECKED not in c.text and UNCHECKED not in c.text:
            return False
        return st.labels.field_for(c.text, side) is None

    right = row[i + 1] if i + 1 < len(row) else None
    if usable(right):
        return right.text, (r, right.col)
    left = row[i - 1] if i > 0 else None
    if usable(left) and len(_strip_marks(left.text)) <= 80:
        return left.text, (r, left.col)
    if r + 1 < len(rows):
        below = next((c for c in rows[r + 1] if c.col == row[i].col), None)
        if usable(below):
            return below.text, (r + 1, below.col)
    return None, None


def _parse_cell_paragraphs(st: _State, cell: Cell, side: str | None) -> bool:
    """A cell holding 'Label' and 'value' as separate paragraphs (e.g. 'Date' / '08/11/2026')."""
    paras = [p for p in cell.paras if p]
    found = False
    i = 0
    while i < len(paras):
        key = st.labels.field_for(paras[i], side)
        if key and key != "IGNORE":
            found = True
            nxt = paras[i + 1] if i + 1 < len(paras) else None
            if nxt is not None and st.labels.field_for(nxt, side) is None:
                st.put(key, nxt, side)
                i += 2
                continue
        elif key == "IGNORE":
            found = True
        i += 1
    return found


def _parse_table(st: _State, tbl, side: str | None) -> None:
    rows = _rows(tbl)
    col_side: dict[int, str] = {}
    consumed: set[tuple[int, int]] = set()
    grid_done = False
    for r, row in enumerate(rows):
        # Device grid?
        if not grid_done:
            cols = _device_grid_columns(st, row)
            if cols:
                _parse_device_grid(st, rows, r, cols)
                grid_done = True
                break
        # Section header row: From | To
        secs = {c.col: st.labels.lookup(st.labels.sections, _strip_marks(c.text)) for c in row}
        if sum(1 for v in secs.values() if v) >= 1 and all(
                v or not _strip_marks(c.text) for c, v in zip(row, secs.values())):
            col_side = {}
            for c in row:
                if secs[c.col]:
                    col_side[c.col] = secs[c.col]
            continue
        for i, c in enumerate(row):
            cell_side = col_side.get(c.col, side)
            # Nested tables inherit the side of the column they sit in
            for nested in c.el.iter(W + "tbl"):
                if nested is not tbl and nested.getparent() is not None and _direct_child_table(c.el, nested):
                    _parse_table(st, nested, cell_side)
            if (r, c.col) in consumed:
                continue
            text = c.text
            if not _strip_marks(text):
                continue
            key = st.labels.field_for(text, cell_side)
            if key == "IGNORE":
                continue
            if key:
                val, pos = _value_near(rows, r, i, consumed, st, cell_side)
                consumed.add((r, c.col))
                if val is not None:
                    consumed.add(pos)
                    st.put(key, val, cell_side)
                else:
                    st.recognised += 1
                continue
            # Several paragraphs: label and value stacked inside one cell
            if len([p for p in c.paras if p]) > 1 and _parse_cell_paragraphs(st, c, cell_side):
                continue
            # "Label: value" inside a cell
            if _label_colon(st, text, cell_side):
                continue
            # A short, label-like cell followed by a value we don't know
            nxt = row[i + 1] if i + 1 < len(row) else None
            if (_looks_like_label(text) and nxt is not None and _strip_marks(nxt.text)
                    and (r, nxt.col) not in consumed and st.labels.field_for(nxt.text, cell_side) is None):
                st.unknown_label(text)
                consumed.add((r, nxt.col))


def _direct_child_table(cell_el, tbl_el) -> bool:
    """True if tbl_el is a table directly inside this cell (not inside a deeper table)."""
    p = tbl_el.getparent()
    while p is not None and p is not cell_el:
        if p.tag == W + "tbl":
            return False
        p = p.getparent()
    return p is cell_el


_COLON = re.compile(r"^\s*([^:：]{1,40}?)\s*[:：]\s*(.+?)\s*$")


def _label_colon(st: _State, text: str, side: str | None) -> bool:
    m = _COLON.match(_strip_marks(text))
    if not m:
        return False
    key = st.labels.field_for(m.group(1), side)
    if key and key != "IGNORE":
        st.put(key, m.group(2), side)
        return True
    if key is None and _looks_like_label(m.group(1)):
        st.unknown_label(m.group(1))
    return False


def _option(st: _State, field_key: str, text: str) -> str | None:
    """Pick the ticked option from text like '☐ New ☐ Maintenance ☒ Relocation'."""
    opts = st.labels.options.get(field_key, {})
    if CHECKED not in text and UNCHECKED not in text:
        for p in label_parts(text):
            if p in opts:
                return opts[p]
        return None
    chosen = None
    for seg in re.split(f"(?={CHECKED}|{UNCHECKED})", text):
        if seg.startswith(CHECKED):
            for p in label_parts(seg[1:]):
                for word in [p, *p.split()]:
                    if word in opts:
                        chosen = chosen or opts[word]
    return chosen


def check_file(filename: str, data: bytes) -> None:
    """Reject files we cannot read, with a clear message."""
    name = (filename or "").lower()
    if data[:4] == b"\xd0\xcf\x11\xe0" or name.endswith(".doc"):
        raise ParseError("Old Word (.doc) files aren't supported. Open it in Word and use Save As > Word Document (.docx).")
    if len(data) > MAX_FILE_BYTES:
        raise ParseError("File is larger than 5 MB.")
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ParseError("This isn't a valid Word (.docx) file.")
    names = set(z.namelist())
    if "word/document.xml" not in names:
        raise ParseError("This isn't a valid Word (.docx) file.")
    if sum(i.file_size for i in z.infolist()) > MAX_UNPACKED_BYTES:
        raise ParseError("File is too large once unpacked.")


def parse_docx(data: bytes, filename: str = "", labels: Labels | None = None) -> dict:
    check_file(filename, data)
    import docx  # python-docx
    try:
        document = docx.Document(io.BytesIO(data))
    except Exception:
        raise ParseError("This Word file is damaged or can't be opened.")
    st = _State(labels or Labels.load())
    body = document.element.body
    for el in body:
        if el.tag == W + "tbl":
            _parse_table(st, el, None)
        elif el.tag == W + "p":
            for t in _text_of(el):
                if t.strip():
                    st.lines.append(t.strip())
                    _label_colon(st, t, None)
    has_images = any(n.startswith("word/media/") for n in zipfile.ZipFile(io.BytesIO(data)).namelist())
    if st.recognised == 0:
        if has_images:
            raise ParseError("This looks like a scanned form (image only). Scanned images can't be read; use the original Word file.")
        raise ParseError("No form fields were found in this document.")

    v = st.values
    emp_no, emp_ok = N.employee_no(v.get("employee_no"))
    date_iso, date_ok = N.form_date(v.get("date"))
    form_type = _option(st, "form_type", v["form_type"]) if v.get("form_type") else None
    warnings = list(st.warnings)
    if emp_no and not emp_ok:
        warnings.append(f"Unusual employee number '{emp_no}'")
    if v.get("date") and not date_ok:
        warnings.append(f"Couldn't read the date '{v.get('date')}' (expected DD/MM/YYYY)")
    result = {
        "kind": "docx",
        "employee": {
            "name": N.display_name(_strip_marks(v.get("employee_name", ""))),
            "name_raw": N.clean_text(_strip_marks(v.get("employee_name", ""))),
            "employee_no": emp_no,
            "employee_no_valid": emp_ok,
            "title": N.clean_text(_strip_marks(v.get("job_title", ""))),
            "company": N.clean_text(_strip_marks(v.get("company", ""))),
            "department": N.clean_text(_strip_marks(v.get("department", ""))),
            "manager": N.clean_text(_strip_marks(v.get("manager", ""))),
            "computer_name": N.clean_text(_strip_marks(v.get("computer_name", ""))),
            "os": N.clean_text(_strip_marks(v.get("os", ""))),
        },
        "form": {
            "date": date_iso,
            "date_raw": N.clean_text(v.get("date")),
            "form_no": N.clean_text(_strip_marks(v.get("form_no", ""))),
            "form_type": form_type,
            "it_dept": N.clean_text(_strip_marks(v.get("it_dept", ""))),
            "it_location": N.clean_text(_strip_marks(v.get("it_location", ""))),
            "issued_by": N.clean_text(_strip_marks(v.get("issued_by", ""))),
            "installed_by": N.clean_text(_strip_marks(v.get("installed_by", ""))),
            "it_manager": N.clean_text(_strip_marks(v.get("it_manager", ""))),
        },
        "devices": st.devices,
        "accessories": st.accessories,
        "monitor_without_serial": st.monitor_without_serial,
        "unknown_labels": st.unknown,
        "warnings": warnings,
    }
    # Computer name / OS given once for the form apply to a single main device
    if len(result["devices"]) == 1:
        d = result["devices"][0]
        d["computer_name"] = d["computer_name"] or result["employee"]["computer_name"]
        d["os"] = d["os"] or result["employee"]["os"]
    if not result["employee"]["name"] and not result["employee"]["employee_no"]:
        raise ParseError("Couldn't find the employee on this form (no 'Received by' name or employee number).")
    return result

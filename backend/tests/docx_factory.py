"""Builds fake handover forms with python-docx for tests (no real staff data).

The default layout copies the real template: a header table with the date
stacked in one cell, a device grid whose 'Request No' header spans six grid
columns, Wingdings checkboxes, and From / To tables nested in one outer table
with glued Arabic+English labels."""
from __future__ import annotations

import io
import docx
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ON, OFF, TICK = "F0FE", "F0A8", "F0FC"


def sym(paragraph, char: str):
    run = paragraph.add_run()
    s = OxmlElement("w:sym")
    s.set(qn("w:font"), "Wingdings")
    s.set(qn("w:char"), char)
    run._r.append(s)


def span(cell, n: int):
    tcPr = cell._tc.get_or_add_tcPr()
    g = OxmlElement("w:gridSpan")
    g.set(qn("w:val"), str(n))
    tcPr.append(g)


def to_bytes(d) -> bytes:
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


DEVICE_ROWS = [("جهاز لابتوب ", "Laptop"), ("جهاز مكتبي ", "Desktop"), ("شاشة", "Monitor"),
               ("كيبورد", "Keyboard"), ("ماوس", "Mouse"), ("هاردسك", "Hard disk"), ("", "Dock Station")]


def handover_form(*, date="05/03/2026", name="Test Person", emp_no="E09999", title="Engineer",
                  company="AIC", department="Finance", manager="", form_type="New",
                  devices: dict | None = None, extra_to_rows: list[tuple[str, str]] = (),
                  status_col: str = "Registered") -> bytes:
    """devices: {"Laptop": ("DELL", "3410", "SN123")} - listed rows are ticked."""
    devices = devices or {}
    d = docx.Document()

    hdr = d.add_table(rows=1, cols=3)
    hdr.cell(0, 1).text = "نموذج إستلام معدات وممتلكات تقنية المعلومات"
    hdr.cell(0, 1).add_paragraph("IT Properties & Equipments Custody Form")
    c = hdr.cell(0, 2)
    c.text = "الرقم"
    for t in ("No", "", "التاريخ", "Date ", date):
        c.add_paragraph(t)

    # Device grid: 14 grid columns, the header's Request No spans 6
    grid = d.add_table(rows=1 + len(DEVICE_ROWS), cols=14)
    heads = ["نوع الجهازProduct Type", "موديل الجهاز  Model", "ماركة الجهازBrand", "رقم المسلسلSerial No",
             "الرقم الطلبRequest No", "ملاحظاتRemarks", "Replacement", "New", "Registered"]
    hrow = grid.rows[0]
    merged = hrow.cells[4].merge(hrow.cells[9])
    cells = [hrow.cells[0], hrow.cells[1], hrow.cells[2], hrow.cells[3], merged,
             hrow.cells[10], hrow.cells[11], hrow.cells[12], hrow.cells[13]]
    for cell, h in zip(cells, heads):
        cell.text = h
    status_idx = {"Replacement": 11, "New": 12, "Registered": 13}
    for r, (ar, en) in enumerate(DEVICE_ROWS, start=1):
        row = grid.rows[r]
        p = row.cells[0].paragraphs[0]
        info = devices.get(en)
        sym(p, ON if info else OFF)
        p.add_run(f" {ar}{en}")
        if info:
            brand, model, serial = info
            row.cells[1].text = model or ""
            row.cells[2].text = brand or ""
            row.cells[3].text = serial or ""
            sym(row.cells[status_idx[status_col]].paragraphs[0], TICK)

    outer = d.add_table(rows=2, cols=3)
    outer.cell(0, 0).text = "منFrom"
    outer.cell(0, 2).text = "إلى To"
    frm = outer.cell(1, 0).add_table(rows=3, cols=4)
    frm.cell(0, 0).text = "الجهةDept"
    frm.cell(0, 1).text = "IT"
    frm.cell(1, 0).text = "الاسمName"
    frm.cell(1, 1).text = "Iris Issuer"
    frm.cell(1, 2).text = "ركِّب بواسطةInstalled by"
    frm.cell(1, 3).text = "Ian Installer"
    frm.cell(2, 0).text = "المديرManager"
    frm.cell(2, 1).text = "Mona Itmanager"
    frm.cell(2, 2).text = "النوعType"
    tp = frm.cell(2, 3).paragraphs[0]
    for ar, en in (("جديد", "New"), ("صيانة", "Maintenance"), ("نقل", "Relocation")):
        sym(tp, ON if en == form_type else OFF)
        tp.add_run(f" {ar} {en} ")

    rows = [("الشركةCompany", company), ("الإدارةDepartment", department), ("اسم المستلمReceived by", name),
            ("المنصبTitle", title), ("الرقم الوظيفيEmployee No.", emp_no),
            ("توقيع المستلمReceiver Signature", ""), ("المدير المباشرDirect Manager", manager),
            ("توقيع المدير المباشرD.M. Signature", ""), *extra_to_rows]
    to = outer.cell(1, 2).add_table(rows=len(rows), cols=3)
    to.cell(0, 0).text = "(Declaration)I the undersigned received the above said in good condition."
    for i, (lab, val) in enumerate(rows):
        to.cell(i, 1).text = lab
        to.cell(i, 2).text = val or ""
    outer.cell(1, 2).add_paragraph("Original to Accounts Department. Copy to IT Department.")
    return to_bytes(d)


def simple_form(lines: list[str] = (), table: list[list[str]] = ()) -> bytes:
    """A free layout: 'Label: value' paragraphs and/or a plain table."""
    d = docx.Document()
    for ln in lines:
        d.add_paragraph(ln)
    if table:
        t = d.add_table(rows=len(table), cols=max(len(r) for r in table))
        for i, row in enumerate(table):
            for j, v in enumerate(row):
                t.cell(i, j).text = v
    return to_bytes(d)


def image_only_form() -> bytes:
    from PIL import Image
    img = io.BytesIO()
    Image.new("RGB", (20, 20), "white").save(img, format="PNG")
    img.seek(0)
    d = docx.Document()
    d.add_picture(img)
    return to_bytes(d)

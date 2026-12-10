"""Parser tests on generated forms (always run; no personal data)."""
import pytest

from app.importers.docx_parser import parse_docx, ParseError
from docx_factory import handover_form, simple_form, image_only_form


def test_template_layout_fields_and_devices():
    r = parse_docx(handover_form(
        date="07/12/2026", name="test  person", emp_no="E0 1234", company="APCC", department="AAPC-SALES",
        manager="Ahmed Reda", form_type="Relocation",
        devices={"Laptop": ("DELL", "3410", "ab c123"), "Monitor": ("DELL", "S2425H", "MON1"),
                 "Keyboard": (None, None, None), "Dock Station": (None, None, None)}), "f.docx")
    e = r["employee"]
    assert e["name"] == "Test Person"
    assert e["employee_no"] == "E01234" and e["employee_no_valid"]
    assert e["company"] == "APCC" and e["department"] == "AAPC-SALES"
    assert e["manager"] == "Ahmed Reda"
    assert r["form"]["date"] == "2026-12-07"
    assert r["form"]["form_type"] == "relocation"
    assert r["form"]["issued_by"] == "Iris Issuer"
    assert r["form"]["installed_by"] == "Ian Installer"
    assert r["form"]["it_manager"] == "Mona Itmanager"
    assert [(d["type"], d["serial"], d["status"]) for d in r["devices"]] == [
        ("Laptop", "ABC123", "Registered"), ("Monitor", "MON1", "Registered")]
    assert r["accessories"] == ["Keyboard", "Dock"]
    assert r["unknown_labels"] == []


def test_several_device_rows_each_become_a_device():
    r = parse_docx(handover_form(devices={"Laptop": ("Lenovo", "T14", "L1"), "Desktop": ("DELL", "7010", "D1")},
                                 status_col="New"), "f.docx")
    assert [d["serial"] for d in r["devices"]] == ["L1", "D1"]
    assert {d["status"] for d in r["devices"]} == {"New"}


def test_none_and_question_serials_become_empty():
    r = parse_docx(handover_form(devices={"Laptop": ("DELL", "3410", "NONE"), "Desktop": ("DELL", "x", "?")}), "f.docx")
    assert [d["serial"] for d in r["devices"]] == [None, None]
    assert r["devices"][0]["serial_raw"] == "NONE"


def test_monitor_without_serial_is_an_accessory():
    r = parse_docx(handover_form(devices={"Desktop": ("DELL", "9020", "J1"), "Monitor": (None, None, None)}), "f.docx")
    assert [d["type"] for d in r["devices"]] == ["Desktop"]
    assert r["monitor_without_serial"] is True
    assert "Monitor" in r["accessories"]


def test_unknown_labels_are_listed_not_used():
    r = parse_docx(handover_form(extra_to_rows=[("Cost Center", "CC-77")]), "f.docx")
    assert "Cost Center" in r["unknown_labels"]
    assert r["employee"]["name"] == "Test Person"


def test_label_colon_paragraphs():
    r = parse_docx(simple_form(lines=["Employee Name: Sara Example", "Employee No : E05555",
                                      "القسم: Lab", "Date: 1/2/2026", "Locker: 12"]), "f.docx")
    assert r["employee"]["name"] == "Sara Example"
    assert r["employee"]["employee_no"] == "E05555"
    assert r["employee"]["department"] == "Lab"
    assert r["form"]["date"] == "2026-02-01"
    assert "Locker" in r["unknown_labels"]


def test_value_below_label_and_rtl_value_left():
    r = parse_docx(simple_form(table=[["Received by", "Title"], ["Below Person", "Analyst"]]), "f.docx")
    assert r["employee"]["name"] == "Below Person"
    assert r["employee"]["title"] == "Analyst"
    r = parse_docx(simple_form(table=[["Rtl Person", "اسم المستلم"]]), "f.docx")
    assert r["employee"]["name"] == "Rtl Person"


def test_device_grid_in_free_layout():
    r = parse_docx(simple_form(lines=["Received by: Grid Person"],
                               table=[["Device Type", "Brand", "Model", "Serial"],
                                      ["Laptop", "HP", "840", "HP1"], ["Tablet", "Lenovo", "Tab", "TB1"],
                                      ["Mouse", "", "", ""]]), "f.docx")
    assert [(d["type"], d["serial"]) for d in r["devices"]] == [("Laptop", "HP1"), ("Tablet", "TB1")]


def test_rejects_old_doc():
    with pytest.raises(ParseError, match="Old Word"):
        parse_docx(b"\xd0\xcf\x11\xe0" + b"\0" * 100, "form.doc")


def test_rejects_corrupt_file():
    with pytest.raises(ParseError, match="valid Word"):
        parse_docx(b"not a zip", "form.docx")


def test_rejects_scanned_image_only():
    with pytest.raises(ParseError, match="scanned"):
        parse_docx(image_only_form(), "scan.docx")


def test_rejects_form_without_employee():
    with pytest.raises(ParseError, match="employee"):
        parse_docx(simple_form(lines=["Date: 01/01/2026"]), "f.docx")

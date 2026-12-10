"""Parser tests against the real signed forms in docs/samples/handover/.
Those files (and expected/*.json) hold staff names, so they are kept out of
git; these tests are skipped where the folder is missing (CI, Render)."""
import json
import pytest

from app.importers.docx_parser import parse_docx
from app.importers import engine
from conftest import SAMPLES

EXPECTED = sorted((SAMPLES / "expected").glob("*.json")) if (SAMPLES / "expected").exists() else []
pytestmark = pytest.mark.skipif(not EXPECTED, reason="real handover samples not present (gitignored)")


@pytest.mark.parametrize("exp_path", EXPECTED, ids=lambda p: p.stem)
def test_sample_form(exp_path, db):
    exp = json.loads(exp_path.read_text(encoding="utf-8"))
    doc = SAMPLES / f"{exp_path.stem}.docx"
    r = parse_docx(doc.read_bytes(), doc.name)

    assert r["form"]["date"] == exp["date"]
    assert r["form"]["form_type"] == exp["form_type"]
    for k, v in exp["employee"].items():
        assert r["employee"][k] == v, k
    for k, v in exp["it_side"].items():
        assert r["form"][k] == v, k
    got = [{k: d[k] for k in ("type", "brand", "model", "serial", "status")} for d in r["devices"]]
    assert got == exp["devices"]
    assert r["accessories"] == exp["accessories"]
    assert r["monitor_without_serial"] == exp["monitor_without_serial"]
    assert r["unknown_labels"] == exp["unknown_labels"]

    # Company / department rules applied to the extracted values (HO site)
    ctx = engine.Context(db)
    ho = ctx.struct.site_by_code["HO"].id
    comp = engine.resolve_company(ctx, r["employee"]["company"], r["employee"]["department"], "HO")
    assert ctx.comp_name(comp["company_id"]) == exp["resolved_company"]
    dept = None if comp["department_consumed"] else engine.resolve_department(ctx, r["employee"]["department"], ho)
    got_dept = ctx.struct.departments[dept["department_id"]].name if dept and dept["department_id"] else None
    assert got_dept == exp["resolved_department"]

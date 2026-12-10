from app.importers import normalize as N


def test_serial():
    assert N.serial(" ab 12 ") == "AB12"
    assert N.serial("NONE") is None and N.serial("?") is None and N.serial("") is None
    assert N.serial("DL3RS3J | 93DB55J") == "DL3RS3J|93DB55J"


def test_employee_no():
    assert N.employee_no("E0 4374") == ("E04374", True)
    assert N.employee_no("12-AB") == ("12-AB", False)
    assert N.employee_no(None) == (None, True)


def test_date_day_first():
    assert N.form_date("08/11/2026") == ("2026-11-08", True)
    assert N.form_date("31/02/2026") == (None, False)


def test_name_keys_and_suggestions():
    assert N.name_key("Ramiz  H. Alhafnawi") == "ramiz h alhafnawi"
    assert N.fuzzy_key("Ahmad Sammy") == N.fuzzy_key("Ahmed Samy")
    assert N.name_similarity("Abdulaziz Alhagbani", "Abdulaziz Turki Alhagbani")[0] >= 0.85
    assert N.name_similarity("Mohammed Aldossari", "Mohammed Nasser Aldosari")[0] >= 0.85
    assert N.name_similarity("Ahmad Sammy", "Fahmy Mohammed")[0] < 0.85


def test_os_and_pipes():
    assert N.looks_like_os("Window  10") and N.looks_like_os("Windows-11")
    assert not N.looks_like_os("1")
    assert N.is_piped("a | b")

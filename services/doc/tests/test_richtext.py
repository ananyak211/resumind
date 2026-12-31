"""PRD M6-5: the cover letter editor's rich-text toolbar is bold/italic only."""

from app.richtext import parse_inline_runs


def test_plain_text_is_one_unformatted_run() -> None:
    runs = parse_inline_runs("Dear Hiring Manager,")
    assert len(runs) == 1
    assert runs[0].text == "Dear Hiring Manager,"
    assert runs[0].bold is False
    assert runs[0].italic is False


def test_bold_tag_marks_its_run_bold() -> None:
    runs = parse_inline_runs("I led <strong>14 experiments</strong> last year.")
    bold_run = next(r for r in runs if r.text == "14 experiments")
    assert bold_run.bold is True
    assert bold_run.italic is False


def test_em_tag_marks_its_run_italic() -> None:
    runs = parse_inline_runs("This is <em>very</em> important.")
    italic_run = next(r for r in runs if r.text == "very")
    assert italic_run.italic is True
    assert italic_run.bold is False


def test_nested_bold_and_italic() -> None:
    runs = parse_inline_runs("<strong><em>Both</em></strong> at once.")
    both_run = next(r for r in runs if r.text == "Both")
    assert both_run.bold is True
    assert both_run.italic is True


def test_b_and_i_tags_are_equivalent_to_strong_and_em() -> None:
    runs = parse_inline_runs("<b>Bold</b> and <i>italic</i>.")
    assert next(r for r in runs if r.text == "Bold").bold is True
    assert next(r for r in runs if r.text == "italic").italic is True


def test_unescapes_html_entities() -> None:
    runs = parse_inline_runs("Tom &amp; Jerry&#x27;s resume")
    assert runs[0].text == "Tom & Jerry's resume"


def test_empty_paragraph_has_no_runs() -> None:
    assert parse_inline_runs("") == []

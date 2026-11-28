from pathlib import Path

from docx import Document

from app.schemas.resume import BlockKind, DetectionMethod, ResumeTree, Section, SectionType
from app.services.parsing import LOW_CONFIDENCE_THRESHOLD, parse_docx, resolve_paragraph
from tests import docx_builders


def _section(tree: ResumeTree, section_type: SectionType) -> Section:
    matches = [s for s in tree.sections if s.type is section_type]
    assert len(matches) == 1, [s.type for s in tree.sections]
    return matches[0]


def assert_locations_round_trip(path: Path, tree: ResumeTree) -> None:
    """Every block's location must point back at the same text in the original file."""
    document = Document(str(path))
    for block in tree.iter_blocks():
        paragraph = resolve_paragraph(document, block.location)
        assert paragraph.text == block.text, block.id
        for run_index in block.location.run_indexes:
            assert paragraph.runs[run_index].text, (block.id, run_index)


def assert_tree_invariants(tree: ResumeTree) -> None:
    ids = [block.id for block in tree.iter_blocks()]
    assert len(ids) == len(set(ids)), "block ids must be unique"
    for section in tree.sections:
        assert 0.0 <= section.confidence <= 1.0
        assert section.needs_review == (section.confidence < LOW_CONFIDENCE_THRESHOLD)
        if section.needs_review:
            assert section.review_reasons, section.id


def test_styled_resume_sections_roles_and_bullets(tmp_path: Path) -> None:
    path = docx_builders.build_styled_resume(tmp_path / "styled.docx")

    tree = parse_docx(path)

    types = [s.type for s in tree.sections]
    assert types == [
        SectionType.OTHER,  # name and contact lines before the first heading
        SectionType.SUMMARY,
        SectionType.EXPERIENCE,
        SectionType.EDUCATION,
        SectionType.SKILLS,
        SectionType.PROJECTS,
    ]
    assert all(not s.needs_review for s in tree.sections)
    assert all(s.detected_by is DetectionMethod.STYLE for s in tree.sections[1:])

    experience = _section(tree, SectionType.EXPERIENCE)
    assert [[h.text for h in role.header] for role in experience.roles] == [
        ["Senior Engineer, Acme Corp", "2021 - Present"],
        ["Engineer, Beta Ltd"],
    ]
    assert [len(role.bullets) for role in experience.roles] == [2, 1]
    first_bullet = experience.roles[0].bullets[0]
    assert first_bullet.kind is BlockKind.BULLET
    assert first_bullet.text == "Led migration of billing service to Python 3.11."
    assert first_bullet.location.run_indexes == [0, 1, 2]
    assert all(h.kind is BlockKind.ROLE_HEADING for r in experience.roles for h in r.header)

    assert_locations_round_trip(path, tree)
    assert_tree_invariants(tree)


def test_ids_are_stable_across_parses(tmp_path: Path) -> None:
    path = docx_builders.build_styled_resume(tmp_path / "styled.docx")

    first = [b.id for b in parse_docx(path).iter_blocks()]
    second = [b.id for b in parse_docx(path).iter_blocks()]

    assert first == second
    assert "p2" in first  # "Summary" heading is the third body paragraph


def test_hyperlink_text_is_flagged_as_outside_runs(tmp_path: Path) -> None:
    path = docx_builders.build_styled_resume(tmp_path / "styled.docx")

    preamble = parse_docx(path).sections[0]

    contact = preamble.blocks[1]
    assert contact.text == "jordan@example.com | example.com"
    assert contact.text_outside_runs


def test_text_headings_detected_without_styles(tmp_path: Path) -> None:
    path = docx_builders.build_text_heading_resume(tmp_path / "text.docx")

    tree = parse_docx(path)

    experience = _section(tree, SectionType.EXPERIENCE)
    assert experience.detected_by is DetectionMethod.TEXT
    assert experience.confidence == 0.85
    assert [b.text for b in experience.roles[0].bullets] == [
        "• Automated weekly KPI reports.",
        "- Maintained dbt models.",
    ]
    assert _section(tree, SectionType.EDUCATION).confidence == 0.85  # all caps
    skills = _section(tree, SectionType.SKILLS)
    assert skills.confidence == 0.65  # plain "Skills:" line
    assert [b.text for b in skills.blocks] == [
        "SQL, Python, Tableau",
        "Skills: listed inline should stay content",
    ]
    assert_locations_round_trip(path, tree)
    assert_tree_invariants(tree)


def test_table_cells_are_read_with_their_location(tmp_path: Path) -> None:
    path = docx_builders.build_table_resume(tmp_path / "table.docx")

    tree = parse_docx(path)

    assert [s.type for s in tree.sections] == [
        SectionType.OTHER,
        SectionType.SKILLS,
        SectionType.EXPERIENCE,
        SectionType.EDUCATION,
    ]
    skills = _section(tree, SectionType.SKILLS)
    assert skills.heading is not None and skills.heading.location.table is not None
    assert skills.heading.id == "t0r0c0p0"
    # The merged sidebar cell repeats in row 1; it must only be read once.
    assert [b.text for b in skills.blocks] == ["Go, Kubernetes"]
    bullet = _section(tree, SectionType.EXPERIENCE).roles[0].bullets[0]
    assert bullet.id == "t0r0c1p2"
    assert_locations_round_trip(path, tree)
    assert_tree_invariants(tree)


def test_heading2_job_titles_stay_inside_experience(tmp_path: Path) -> None:
    path = docx_builders.build_heading2_roles_resume(tmp_path / "h2.docx")

    tree = parse_docx(path)

    assert [s.type for s in tree.sections] == [SectionType.EXPERIENCE, SectionType.OTHER]
    experience = tree.sections[0]
    assert experience.confidence == 1.0
    assert [r.header[0].text for r in experience.roles] == ["Product Manager, Epsilon", "Associate PM, Zeta"]
    certifications = tree.sections[1]
    assert certifications.confidence == 1.0 and not certifications.needs_review
    assert_tree_invariants(tree)


def test_unknown_and_ambiguous_headings_are_flagged_not_guessed(tmp_path: Path) -> None:
    path = docx_builders.build_ambiguous_resume(tmp_path / "ambiguous.docx")

    tree = parse_docx(path)

    leadership, combined, experience = tree.sections[1:]
    assert leadership.type is SectionType.OTHER and leadership.needs_review
    assert combined.type is SectionType.OTHER and combined.needs_review
    assert "education, skills" in combined.review_reasons[0]
    # Heading is clear, but without bullets roles cannot be separated.
    assert experience.type is SectionType.EXPERIENCE and experience.needs_review
    assert experience.confidence == 0.5
    assert_tree_invariants(tree)


def test_document_without_headings_is_flagged(tmp_path: Path) -> None:
    path = docx_builders.build_unstructured_resume(tmp_path / "flat.docx")

    tree = parse_docx(path)

    assert len(tree.sections) == 1
    section = tree.sections[0]
    assert section.type is SectionType.OTHER
    assert section.confidence == 0.0 and section.needs_review
    assert len(section.blocks) == 3
    assert_tree_invariants(tree)


def test_parse_does_not_modify_the_file(tmp_path: Path) -> None:
    path = docx_builders.build_styled_resume(tmp_path / "styled.docx")
    before = path.read_bytes()

    parse_docx(path)

    assert path.read_bytes() == before

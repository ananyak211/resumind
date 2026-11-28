"""Apply a user's corrections to the parsed section structure (never to the file)."""

from app.schemas.resume import Block, BlockKind, ResumeTree, Section, SectionCorrection, SectionType
from app.services.parsing import group_roles


class CorrectionError(ValueError):
    pass


def apply_corrections(
    tree: ResumeTree,
    corrections: dict[str, SectionCorrection],
    moves: dict[str, str] | None = None,
) -> ResumeTree:
    """Move content lines between sections (block id -> section id), then retype or confirm sections."""
    section_ids = {section.id for section in tree.sections}
    _check_known("section", set(corrections) | set((moves or {}).values()), section_ids)

    sections = _apply_moves(tree, moves or {}) if moves else list(tree.sections)
    sections = [_correct(s, corrections[s.id]) if s.id in corrections else s for s in sections]
    return tree.model_copy(update={"sections": sections})


def _apply_moves(tree: ResumeTree, moves: dict[str, str]) -> list[Section]:
    order = {block.id: index for index, block in enumerate(tree.iter_blocks())}
    content = {section.id: _flatten(section) for section in tree.sections}
    movable = {block.id: (section_id, block) for section_id, blocks in content.items() for block in blocks}
    _check_known("content line", set(moves), set(movable))

    affected: set[str] = set()
    for block_id, target in moves.items():
        source, block = movable[block_id]
        if source == target:
            continue
        content[source] = [b for b in content[source] if b.id != block_id]
        content[target] = sorted([*content[target], block], key=lambda b: order[b.id])
        affected |= {source, target}

    return [_with_content(s, content[s.id]) if s.id in affected else s for s in tree.sections]


def _correct(section: Section, correction: SectionCorrection) -> Section:
    if correction.type is not None and correction.type is not section.type:
        section = section.model_copy(update={"type": correction.type})
        section = _with_content(section, _flatten(section))
    if correction.confirmed:
        section = section.model_copy(update={"needs_review": False, "review_reasons": []})
    return section


def _with_content(section: Section, lines: list[Block]) -> Section:
    """Experience groups its lines into roles; other sections keep a flat list. Nothing is added or lost."""
    if section.type is SectionType.EXPERIENCE:
        return section.model_copy(update={"roles": group_roles(lines), "blocks": []})
    return section.model_copy(update={"roles": [], "blocks": lines})


def _flatten(section: Section) -> list[Block]:
    """Content lines in document order (a section has either roles or blocks, never both)."""
    if not section.roles:
        return list(section.blocks)
    lines: list[Block] = []
    for role in section.roles:
        lines += [b.model_copy(update={"kind": BlockKind.TEXT}) for b in role.header] + role.bullets
    return lines


def _check_known(kind: str, given: set[str], known: set[str]) -> None:
    unknown = sorted(given - known)
    if unknown:
        raise CorrectionError(f"unknown {kind} ids: {', '.join(unknown)}")

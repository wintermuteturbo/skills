#!/usr/bin/env python3
"""Check Mermaid diagrams against the house rules.

Usage:
    python3 check.py <file.mmd | file.md> [more files]

A Markdown file is searched for ```mermaid blocks and each block is checked.

Every diagram is checked for:
  - a title in its header, at least three words long
  - the house header (theme: base), so it never ships in Mermaid's default look
  - an HTML tag other than <br> in a label, which some viewers print as text

A flowchart or a state diagram is also checked for a box without a class,
which a viewer that drops the header would draw in its own theme.

A block diagram (block-beta) is checked for arrows without a label, boxes
without a class and lines it cannot read, and its boxes and arrows are counted.
It has no size guide: its placement keeps a larger diagram readable.

A flowchart is also checked for arrows without a label. Its boxes and arrows
are counted, and a count over the size guide (9 boxes, 12 arrows) is reported
as a note, never as a finding: a new diagram that size is worth splitting, and
a recreation of an existing picture keeps every box the picture has.

Other diagram types get the first three checks only, and the report says so.

Exit code: 0 when nothing was found, 1 when a diagram has findings,
2 when a file could not be read or holds no diagram.

The flowchart reader is a line reader, not a Mermaid parser. It knows arrows
written with --, == or -. and ending in > or nothing (-->, ---, -.->, ==>),
labels in |pipes| or between the two halves of an arrow, and `&` lists.
A line it cannot read is reported, never guessed at.
"""

import re
import sys

# The size guide for a new diagram. Over it is a note, not a finding.
GUIDE_BOXES = 9
GUIDE_ARROWS = 12

FENCE = re.compile(r"^\s*```+\s*mermaid\s*$")
FENCE_END = re.compile(r"^\s*```+\s*$")
HEADER = re.compile(r"\A\s*---\s*\n(.*?)\n---\s*\n", re.S)
TITLE = re.compile(r"^title:\s*(.+?)\s*$", re.M)
SKIP = re.compile(
    r"^(end\b|direction\b|classDef\b|class\b|style\b|linkStyle\b|click\b|"
    r"accTitle\b|accDescr\b|%%)"
)
SUBGRAPH = re.compile(r"^subgraph\s+([A-Za-z0-9_][\w.-]*)?")
NODE_ID = re.compile(r"^([A-Za-z0-9_][\w.-]*)")
# A link: either two halves with text between them (-- text -->), or one arrow,
# optionally followed by a |pipe label|.
LINK = re.compile(
    r"\s*(?:"
    r"(?:--|==|-\.)\s*(?P<mid>[^\s\-=.>|&][^\->=|]*?)\s*(?:-{2,}>?|={2,}>?|\.+->?)"
    r"|<?(?:-{2,}|={2,}|-\.+-)>?"
    r")\s*(?:\|(?P<pipe>[^|]*)\|)?\s*"
)
# An invisible link, `A ~~~ B`: it places boxes and draws nothing.
INVISIBLE = re.compile(r"\s*~{3,}\s*")
MARK = "§"  # stands for "some text was here"
# An HTML tag in a label. Only <br> is drawn by every Mermaid viewer we have
# seen; others, such as <b>, are printed as text where labels are plain SVG text.
TAG = re.compile(r"<\s*/?\s*([A-Za-z][\w-]*)[^<>]*>")
SAFE_TAGS = {"br"}
# A class given to boxes: `A:::part` on a box, or a `class A, B part` line.
CLASSED = re.compile(r"([A-Za-z0-9_][\w.-]*):::[\w-]+")
CLASS_LINE = re.compile(r"^class\s+(.+?)\s+[\w-]+\s*;?$")
STATE_AS = re.compile(r'^state\s+"[^"]*"\s+as\s+([\w.-]+)')
STATE_ID = re.compile(r"^state\s+([\w.-]+)\s*$")
STATE_LINK = re.compile(r"^(\[\*\]|[\w.-]+)(?::::[\w-]+)?\s*-->\s*(\[\*\]|[\w.-]+)")


def blocks_in(path, text):
    """Return (label, first_line, source) for each diagram in the file."""
    if not path.lower().endswith((".md", ".markdown")):
        return [("diagram", 1, text)]
    found, current, start = [], None, 0
    for number, line in enumerate(text.splitlines(), 1):
        if current is None:
            if FENCE.match(line):
                current, start = [], number + 1
        elif FENCE_END.match(line):
            found.append(("block %d" % (len(found) + 1), start, "\n".join(current) + "\n"))
            current = None
        else:
            current.append(line)
    return found


def clean(line):
    """Reduce a flowchart line to ids, arrows and label marks."""
    line = re.sub(r'"([^"]*)"', lambda m: MARK if m.group(1).strip() else "", line)
    line = re.sub(r"\|([^|]*)\|", lambda m: "|%s|" % (MARK if m.group(1).strip() else ""), line)
    previous = None
    while previous != line:
        previous = line
        line = re.sub(r"\[[^\[\]]*\]|\([^()]*\)|\{[^{}]*\}", "", line)
    return line.strip()


def ids_in(group):
    """Ids in one side of an arrow: `A`, `A:::kind`, `A & B`."""
    ids = []
    for part in group.split("&"):
        match = NODE_ID.match(part.strip())
        if not match:
            return None
        ids.append(match.group(1))
    return ids


def classed_in(line):
    """Ids this line gives a class to."""
    found = set(CLASSED.findall(clean(line)))
    match = CLASS_LINE.match(line)
    if match:
        found.update(part.strip() for part in match.group(1).split(","))
    return found


def check_flowchart(lines, first_line):
    boxes, groups, arrows, unlabeled, unread = set(), set(), 0, [], []
    classed = set()
    for offset, raw in enumerate(lines):
        number = first_line + offset
        line = raw.strip()
        classed |= classed_in(line)
        if not line or SKIP.match(line):
            continue
        sub = SUBGRAPH.match(line)
        if sub:
            if sub.group(1):
                groups.add(sub.group(1))
            continue
        line = clean(line.rstrip(";"))
        if not line:
            continue
        if INVISIBLE.search(line):
            # `A ~~~ B` only places boxes: count them, not the link.
            sides = [ids_in(side) for side in INVISIBLE.split(line)]
            if any(ids is None for ids in sides):
                unread.append(number)
            else:
                for ids in sides:
                    boxes.update(ids)
            continue
        links = [m for m in LINK.finditer(line) if m.group(0).strip()]
        if not links:
            ids = ids_in(line)
            if ids is None:
                unread.append(number)
            else:
                boxes.update(ids)
            continue
        sides, position = [], 0
        for link in links:
            sides.append(line[position:link.start()])
            position = link.end()
        sides.append(line[position:])
        side_ids = [ids_in(side) for side in sides]
        if any(ids is None for ids in side_ids):
            unread.append(number)
            continue
        for ids in side_ids:
            boxes.update(ids)
        for index, link in enumerate(links):
            count = len(side_ids[index]) * len(side_ids[index + 1])
            arrows += count
            labelled = bool((link.group("mid") or "").strip()) or MARK in (link.group("pipe") or "")
            if not labelled:
                unlabeled.append(number)
    boxes -= groups
    return len(boxes), arrows, unlabeled, unread, sorted(boxes - classed)


def unclassed_states(lines):
    """States with no class. The start and end dots, [*], take none."""
    states, classed = set(), set()
    for raw in lines:
        line = raw.strip()
        classed |= classed_in(line)
        for pattern in (STATE_AS, STATE_ID):
            match = pattern.match(line)
            if match:
                states.add(match.group(1))
        match = STATE_LINK.match(line)
        if match:
            states.update(side for side in match.groups() if side != "[*]")
    return sorted(states - classed)


BLOCK_EDGE = re.compile(r'^([A-Za-z_]\w*)\s*(<?[-=.]{2,}(?:\s*"[^"]*"\s*[-=.]{2,})?>?)\s*([A-Za-z_]\w*)$')
BLOCK_ITEM = re.compile(r'\s*(space(?::\d+)?|[A-Za-z_]\w*(?:\[\(|\(\[|\(\(|\[|\()?(?:\s*"[^"]*"\s*|[^\s"\[\]()]*)?(?:\)\]|\]\)|\)\)|\]|\))?(?::\d+)?)(?=\s|$)')
BLOCK_SKIP = re.compile(r'^(columns\b|end$|classDef\b|style\b|%%|block(-beta)?$|block:|block\[)')


def check_blocks(lines, first_line):
    """Count boxes and arrows in a block diagram; find unlabelled arrows,
    unclassed boxes and lines that cannot be read."""
    boxes, arrows, unlabeled, unread, classed = [], 0, [], [], set()
    for offset, raw in enumerate(lines):
        line = raw.strip()
        number = first_line + offset
        if not line or BLOCK_SKIP.match(line):
            continue
        m = re.match(r"^class\s+(.+?)\s+[\w-]+\s*;?$", line)
        if m:
            classed.update(part.strip() for part in m.group(1).split(","))
            continue
        m = BLOCK_EDGE.match(line)
        if m:
            arrows += 1
            if '"' not in m.group(2):
                unlabeled.append(number)
            continue
        rest, found = line, []
        while rest:
            item = BLOCK_ITEM.match(rest)
            if not item or not item.group(1):
                found = None
                break
            found.append(item.group(1))
            rest = rest[item.end():].lstrip()
        if found is None:
            unread.append(number)
            continue
        boxes.extend(re.match(r"[A-Za-z_]\w*", f).group(0) for f in found if not f.startswith("space"))
    unclassed = [b for b in boxes if b not in classed]
    return len(boxes), arrows, unlabeled, unread, unclassed


def check(label, first_line, source):
    findings, notes = [], []
    header = HEADER.match(source)
    body = source[header.end():] if header else source
    body_line = first_line + (source[:header.end()].count("\n") if header else 0)
    title = TITLE.search(header.group(1)) if header else None
    title_text = title.group(1).strip().strip("\"'") if title else ""
    if not title_text:
        findings.append("no title in the header")
    elif len(title_text.split()) < 3 or "<" in title_text:
        findings.append("the title names a topic or is still the placeholder: state the finding in a sentence")
    if not header or not re.search(r"^\s*theme:\s*base\s*$", header.group(1), re.M):
        findings.append("no house header (theme: base): it would draw in Mermaid's default look")

    lines = body.splitlines()
    for offset, raw in enumerate(lines):
        tags = sorted({t.lower() for t in TAG.findall(raw)} - SAFE_TAGS)
        if tags:
            findings.append("line %d: HTML tag %s in a label: some viewers print it as text; use <br> only"
                            % (body_line + offset, ", ".join("<%s>" % t for t in tags)))
    kind = next((l.strip().split()[0] for l in lines if l.strip() and not l.strip().startswith("%%")), "")
    if kind in ("flowchart", "graph"):
        start = next(i for i, l in enumerate(lines) if l.strip() and not l.strip().startswith("%%"))
        boxes, arrows, unlabeled, unread, unclassed = check_flowchart(lines[start + 1:], body_line + start + 1)
        notes.append("%d boxes, %d arrows" % (boxes, arrows))
        for number in unlabeled:
            findings.append("line %d: an arrow has no label" % number)
        if boxes > GUIDE_BOXES or arrows > GUIDE_ARROWS:
            notes.append("over the size guide of %d boxes and %d arrows: fine for a recreation; "
                         "for a new diagram, consider a split or phase views" % (GUIDE_BOXES, GUIDE_ARROWS))
        for number in unread:
            findings.append("line %d: could not be read, so it was not counted" % number)
        if unclassed:
            findings.append("no class on %s: a viewer that drops the header draws it in its own theme; give it part, store or external"
                            % ", ".join(unclassed))
    elif kind in ("block-beta", "block"):
        start = next(i for i, l in enumerate(lines) if l.strip() and not l.strip().startswith("%%"))
        boxes, arrows, unlabeled, unread, unclassed = check_blocks(lines[start + 1:], body_line + start + 1)
        notes.append("block diagram: %d boxes, %d arrows; render it to see its size and how much of it the boxes cover" % (boxes, arrows))
        for number in unlabeled:
            findings.append("line %d: an arrow has no label" % number)
        for number in unread:
            findings.append("line %d: could not be read, so it was not counted" % number)
        if unclassed:
            findings.append("no class on %s: give it part, store or external on a `class` line" % ", ".join(unclassed))
    elif kind == "stateDiagram-v2" or kind == "stateDiagram":
        unclassed = unclassed_states(lines)
        notes.append("type %s: the title, the header, label tags and classes are checked" % kind)
        if unclassed:
            findings.append("no class on %s: a viewer that drops the header draws it in its own theme; add a `class … part` line"
                            % ", ".join(unclassed))
    elif kind:
        notes.append("type %s: only the title, the header and label tags are checked" % kind)
    else:
        findings.append("empty diagram")
    return findings, notes


def main(paths):
    if not paths:
        sys.stderr.write(__doc__)
        return 2
    worst = 0
    for path in paths:
        try:
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
        except OSError as error:
            print("%s: cannot read (%s)" % (path, error.strerror))
            worst = max(worst, 2)
            continue
        blocks = blocks_in(path, text)
        if not blocks:
            print("%s: no mermaid block found" % path)
            worst = max(worst, 2)
            continue
        for label, first_line, source in blocks:
            findings, notes = check(label, first_line, source)
            status = "ok" if not findings else "%d to fix" % len(findings)
            print("%s, %s (line %d): %s%s" % (path, label, first_line, status, "; " + "; ".join(notes) if notes else ""))
            for finding in findings:
                print("  - " + finding)
            if findings:
                worst = max(worst, 1)
    return worst


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

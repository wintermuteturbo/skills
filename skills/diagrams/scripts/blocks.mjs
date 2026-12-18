// Draw a Mermaid block diagram (`block-beta`) in the house style, with the
// placement its source gives. No packages needed.
//
// Used by render.mjs; it can also be imported on its own:
//   import { drawBlocks, outlineBlocks } from './blocks.mjs';
//
// What the source controls, as in Mermaid:
//   columns N            how many columns the enclosing block has
//   ID["text"]:N         a box spanning N columns; <br> breaks lines
//   space, space:N       an empty cell
//   block:ID["Title"]:N  a group with a frame and a title; `end` closes it
//   block ... end        a block with no title: it only arranges what is inside
//   A -- "label" --> B   arrows: --> plain, --- no head, <--> both heads,
//                        -.-> dashed, ==> thick; the label is optional
//   classDef, class      colours: fill, stroke, stroke-width, color,
//                        stroke-dasharray; stroke:none draws no frame
//
// What the drawing adds, which Mermaid's own block drawing does not do:
//   - a group's title, first line bold, other lines muted
//   - a box with one line is a centred chip; with more, its first line is the
//     name in bold and the rest are left-aligned facts
//   - boxes in a row share one height, columns share the row's width, and a
//     group given more room spreads it over its columns, so the grid stays tidy
//   - arrows run straight across the gap between two neighbours, or bend once
//     through that gap; the gap widens to fit the arrow's label
//   - text widths are estimated from Helvetica metrics, so the picture needs no
//     browser; the font is Helvetica, then Arial

const FONT = 'Helvetica, Arial, sans-serif';
const SIZE = { name: 15, text: 14, title: 15, label: 12 };
const LINE = 1.4;
const PAD = { boxX: 14, boxY: 10, chipY: 8, group: 14, titleGap: 8, margin: 16 };
const GAP = { plain: 16, chips: 10, edge: 36, labelled: 44, minOverlap: 24 };
const INK = { fg: '#1f2328', muted: '#57606a', line: '#6e7781', border: '#8c959f', bg: '#ffffff' };

// Helvetica advance widths per 1000 em for ASCII 32-126 (Arial has the same).
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const OTHER_WIDTHS = { '·': 278, '°': 400, '–': 556, '—': 1000, '↔': 1000, '→': 1000, '’': 222, '“': 333, '”': 333 };

function textWidth(text, size, bold = false) {
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    units += code >= 32 && code <= 126 ? WIDTHS[code - 32] : (OTHER_WIDTHS[ch] ?? 600);
  }
  // Bold is about 8% wider; 4% more absorbs the difference between system fonts.
  return (units / 1000) * size * (bold ? 1.08 : 1) * 1.04;
}

const escapeXml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function decode(text) {
  return text
    .replace(/#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/#quot;/g, '"')
    .replace(/&amp;/g, '&');
}

function labelLines(text) {
  return text.split(/<br\s*\/?>/i).map((line) => decode(line).trim()).filter((line) => line !== '');
}

function parseProps(text) {
  const props = {};
  for (const part of text.split(',')) {
    const [key, ...rest] = part.split(':');
    if (key && rest.length) props[key.trim()] = rest.join(':').trim();
  }
  return props;
}

// ---------------------------------------------------------------- parsing

const OPENERS = { '[(': ')]', '([': '])', '((': '))', '[': ']', '(': ')' };
const SHAPES = { '[(': 'store', '([': 'stadium', '((': 'circle', '[': 'rect', '(': 'round' };

function parseItems(line) {
  const items = [];
  let rest = line;
  while ((rest = rest.trimStart())) {
    let m = rest.match(/^space(?::(\d+))?(?=\s|$)/);
    if (m) {
      items.push({ kind: 'space', span: m[1] ? Number(m[1]) : 1 });
      rest = rest.slice(m[0].length);
      continue;
    }
    m = rest.match(/^[A-Za-z_]\w*/);
    if (!m) return null;
    const id = m[0];
    rest = rest.slice(id.length);
    let label = id;
    let shape = 'rect';
    const open = Object.keys(OPENERS).find((o) => rest.startsWith(o));
    if (open) {
      const close = OPENERS[open];
      shape = SHAPES[open];
      rest = rest.slice(open.length);
      const quoted = rest.match(/^\s*"([^"]*)"\s*/);
      if (quoted) {
        label = quoted[1];
        rest = rest.slice(quoted[0].length);
      } else {
        const at = rest.indexOf(close);
        if (at < 0) return null;
        label = rest.slice(0, at).trim();
        rest = rest.slice(at);
      }
      if (!rest.startsWith(close)) return null;
      rest = rest.slice(close.length);
    }
    let span = 1;
    m = rest.match(/^:(\d+)/);
    if (m) {
      span = Number(m[1]);
      rest = rest.slice(m[0].length);
    }
    if (rest && !/^\s/.test(rest)) return null;
    items.push({ kind: 'leaf', id, lines: labelLines(label), shape, span });
  }
  return items;
}

const EDGE = /^([A-Za-z_]\w*)\s*(<?[-=.]{2,}(?:\s*"[^"]*"\s*[-=.]{2,})?>?)\s*([A-Za-z_]\w*)$/;

export function parseBlocks(body) {
  const root = { kind: 'group', id: null, title: [], columns: -1, span: 1, children: [], parent: null, root: true };
  const nodes = new Map();
  const edges = [];
  const classDefs = new Map();
  const classOf = new Map();
  const styleOf = new Map();
  const problems = [];
  const stack = [root];
  let started = false;

  body.split('\n').forEach((raw, index) => {
    const line = raw.replace(/^\s*%%.*$/, '').trim();
    const where = `line ${index + 1}`;
    if (!line) return;
    if (!started) {
      if (/^block(-beta)?$/.test(line)) started = true;
      else problems.push(`${where}: expected block-beta first, found "${line}"`);
      return;
    }
    const top = stack[stack.length - 1];
    let m;
    if ((m = line.match(/^columns\s+(\d+|auto)$/))) {
      top.columns = m[1] === 'auto' ? -1 : Number(m[1]);
    } else if (line === 'end') {
      if (stack.length === 1) problems.push(`${where}: "end" with no open block`);
      else stack.pop();
    } else if ((m = line.match(/^classDef\s+([\w-]+)\s+(.+?);?$/))) {
      classDefs.set(m[1], parseProps(m[2]));
    } else if ((m = line.match(/^class\s+(\w+(?:\s*,\s*\w+)*)\s+([\w-]+);?$/))) {
      for (const id of m[1].split(',')) classOf.set(id.trim(), m[2]);
    } else if ((m = line.match(/^style\s+(\w+)\s+(.+?);?$/))) {
      styleOf.set(m[1], parseProps(m[2]));
    } else if ((m = line.match(/^block(?::([A-Za-z_]\w*))?(?:\[\s*"([^"]*)"\s*\])?(?::(\d+))?$/))) {
      const group = {
        kind: 'group', id: m[1] ?? null, title: m[2] ? labelLines(m[2]) : [],
        columns: -1, span: m[3] ? Number(m[3]) : 1, children: [], parent: top,
      };
      top.children.push(group);
      if (group.id) nodes.set(group.id, group);
      stack.push(group);
    } else if ((m = line.match(EDGE))) {
      const connector = m[2];
      const bare = connector.replace(/"[^"]*"/, '').replace(/\s+/g, '');
      edges.push({
        from: m[1], to: m[3], line: index + 1,
        label: decode(connector.match(/"([^"]*)"/)?.[1] ?? ''),
        start: bare.startsWith('<'), end: bare.endsWith('>'),
        dashed: bare.includes('.'), thick: bare.includes('='),
      });
    } else {
      const items = parseItems(line);
      if (!items) {
        problems.push(`${where}: cannot read "${line}"`);
        return;
      }
      for (const item of items) {
        item.parent = top;
        top.children.push(item);
        if (item.kind === 'leaf') {
          if (nodes.has(item.id)) problems.push(`${where}: ${item.id} is declared twice`);
          nodes.set(item.id, item);
        }
      }
    }
  });
  if (!started) problems.push('no block-beta line');
  if (stack.length > 1) problems.push(`${stack.length - 1} block(s) not closed with "end"`);
  for (const edge of edges) {
    for (const id of [edge.from, edge.to]) {
      if (!nodes.has(id)) problems.push(`line ${edge.line}: arrow names ${id}, which is not a box or a block id`);
    }
  }
  for (const [id, cls] of classOf) {
    const node = nodes.get(id);
    if (node) node.props = { ...(classDefs.get(cls) ?? {}), ...(node.props ?? {}) };
    if (node) node.cls = cls;
  }
  for (const [id, props] of styleOf) {
    const node = nodes.get(id);
    if (node) node.props = { ...(node.props ?? {}), ...props };
  }
  return { root, nodes, edges, problems };
}

// ---------------------------------------------------------------- layout

const framed = (group) => !group.root && group.title.length > 0;
const isChip = (leaf) => leaf.lines.length === 1;
const noFrame = (node) => (node.props?.stroke ?? '') === 'none';

function placeGrid(group) {
  const total = group.children.reduce((sum, c) => sum + c.span, 0);
  const columns = group.columns > 0 ? group.columns : Math.max(1, total);
  const rows = [];
  let row = [];
  let col = 0;
  for (const child of group.children) {
    const span = Math.min(child.span, columns);
    if (col + span > columns) {
      rows.push(row);
      row = [];
      col = 0;
    }
    Object.assign(child, { col, cols: span, row: rows.length });
    row.push(child);
    col += span;
  }
  if (row.length) rows.push(row);
  group.C = columns;
  group.rows = rows;
  // A set of one-line chips sits closer together than boxes with facts.
  const chips = group.children.every((c) => c.kind === 'leaf' && c.lines.length === 1);
  group.colGap = Array(columns).fill(chips ? GAP.chips : GAP.plain);
  group.rowGap = Array(rows.length).fill(chips ? GAP.chips : GAP.plain);
  for (const child of group.children) if (child.kind === 'group') placeGrid(child);
}

function chain(node) {
  const list = [];
  for (let n = node; n; n = n.parent) list.push(n);
  return list;
}

// Which gap of which block an arrow crosses: the block that holds both ends,
// and the two of its cells that hold one end each.
function gapFor(edge, nodes) {
  const a = nodes.get(edge.from);
  const b = nodes.get(edge.to);
  if (!a || !b || a === b) return null;
  const up = chain(a);
  const down = chain(b);
  const holder = up.find((n) => down.includes(n));
  if (holder === a || holder === b) return null;
  const ca = up[up.indexOf(holder) - 1];
  const cb = down[down.indexOf(holder) - 1];
  if (ca.row === cb.row) {
    const [left, right] = ca.col < cb.col ? [ca, cb] : [cb, ca];
    return { holder, kind: 'col', k: left.col + left.cols, a, b, ca, cb, left, right };
  }
  const [upper, lower] = ca.row < cb.row ? [ca, cb] : [cb, ca];
  return { holder, kind: 'row', k: upper.row + 1, a, b, ca, cb, upper, lower };
}

function widenGaps(edges, nodes) {
  for (const edge of edges) {
    const gap = gapFor(edge, nodes);
    edge.gap = gap;
    if (!gap || gap.k >= (gap.kind === 'col' ? gap.holder.C : gap.holder.rows.length)) continue;
    const list = gap.kind === 'col' ? gap.holder.colGap : gap.holder.rowGap;
    const need = gap.kind === 'col'
      ? Math.max(GAP.edge, edge.label ? textWidth(edge.label, SIZE.label) + 20 : 0)
      : (edge.label ? GAP.labelled : GAP.edge);
    list[gap.k] = Math.max(list[gap.k], need);
  }
}

function titleSize(lines) {
  if (!lines.length) return { w: 0, h: 0 };
  const w = Math.max(...lines.map((l, i) => textWidth(l, i ? SIZE.text : SIZE.title, i === 0)));
  const h = SIZE.title * LINE + (lines.length - 1) * SIZE.text * LINE;
  return { w, h };
}

function measure(node) {
  if (node.kind === 'space') return (node.nat = { w: 0, h: 0 });
  if (node.kind === 'leaf') {
    if (isChip(node)) {
      const bold = node.cls === 'focus';
      return (node.nat = {
        w: Math.max(72, textWidth(node.lines[0], SIZE.text, bold) + 2 * PAD.boxX),
        h: SIZE.text * LINE + 2 * PAD.chipY,
      });
    }
    const t = titleSize(node.lines);
    return (node.nat = { w: Math.max(96, t.w + 2 * PAD.boxX), h: t.h + 2 * PAD.boxY });
  }
  const g = node;
  g.children.forEach(measure);
  const colW = Array(g.C).fill(0);
  for (const c of g.children) if (c.cols === 1) colW[c.col] = Math.max(colW[c.col], c.nat.w);
  for (const c of g.children) {
    if (c.cols === 1) continue;
    let have = 0;
    for (let k = c.col; k < c.col + c.cols; k++) have += colW[k] + (k > c.col ? g.colGap[k] : 0);
    const short = c.nat.w - have;
    if (short > 0) for (let k = c.col; k < c.col + c.cols; k++) colW[k] += short / c.cols;
  }
  // A grid of one-line chips gets equal columns: it reads as one set.
  const chips = g.children.every((c) => c.kind === 'leaf' && c.cols === 1 && isChip(c));
  if (chips && g.children.length > 1) colW.fill(Math.max(...colW));
  const rowH = g.rows.map((row) => Math.max(0, ...row.map((c) => c.nat.h)));
  const pad = g.root ? PAD.margin : framed(g) ? PAD.group : 0;
  const t = framed(g) ? titleSize(g.title) : { w: 0, h: 0 };
  const titleH = t.h ? t.h + PAD.titleGap : 0;
  const innerW = colW.reduce((s, v) => s + v, 0) + g.colGap.slice(1).reduce((s, v) => s + v, 0);
  const innerH = rowH.reduce((s, v) => s + v, 0) + g.rowGap.slice(1).reduce((s, v) => s + v, 0);
  Object.assign(g, { colW, rowH, pad, titleH, innerW });
  return (g.nat = { w: Math.max(innerW, t.w) + 2 * pad, h: titleH + innerH + 2 * pad });
}

function arrange(node, x, y, w, h) {
  node.box = { x, y, w, h };
  if (node.kind !== 'group') return;
  const g = node;
  const extraW = w - 2 * g.pad - g.innerW;
  const cw = g.colW.map((v) => v + Math.max(0, extraW) / g.C);
  // A framed group keeps its rows at their own height and leaves spare room at
  // the bottom; a block with no frame spreads it, so its boxes line up with a
  // taller neighbour.
  const extraH = Math.max(0, h - g.nat.h);
  const rh = g.rowH.map((v) => v + (framed(g) || g.root ? 0 : extraH / g.rows.length));
  const colX = [];
  let cx = x + g.pad;
  for (let k = 0; k < g.C; k++) {
    if (k) cx += g.colGap[k];
    colX.push(cx);
    cx += cw[k];
  }
  const rowY = [];
  let cy = y + g.pad + g.titleH;
  for (let r = 0; r < g.rows.length; r++) {
    if (r) cy += g.rowGap[r];
    rowY.push(cy);
    cy += rh[r];
  }
  Object.assign(g, { colX, cw, rowY, rh });
  for (const c of g.children) {
    const last = c.col + c.cols - 1;
    arrange(c, colX[c.col], rowY[c.row], colX[last] + cw[last] - colX[c.col], rh[c.row]);
  }
}

// ---------------------------------------------------------------- arrows

function route(edge) {
  const gap = edge.gap;
  if (!gap) return null;
  const A = gap.a.box;
  const B = gap.b.box;
  const g = gap.holder;
  let points;
  let labelAt;
  if (gap.kind === 'row') {
    const aUp = gap.ca === gap.upper;
    const up = aUp ? A : B;
    const low = aUp ? B : A;
    const k = gap.k;
    const mid = (g.rowY[k - 1] + g.rh[k - 1] + g.rowY[k]) / 2;
    const lo = Math.max(up.x, low.x);
    const hi = Math.min(up.x + up.w, low.x + low.w);
    if (hi - lo >= GAP.minOverlap) {
      const xm = (lo + hi) / 2;
      points = [[xm, up.y + up.h], [xm, low.y]];
    } else {
      const ux = up.x + up.w / 2;
      const lx = low.x + low.w / 2;
      points = [[ux, up.y + up.h], [ux, mid], [lx, mid], [lx, low.y]];
    }
    if (!aUp) points.reverse();
    const from = points[0];
    // An arrow can start on a box inside a group; keep its label in the gap
    // between the rows, off that group's border.
    const top = g.rowY[k - 1] + g.rh[k - 1];
    const edgeY = Math.min(Math.max(from[1], top), g.rowY[k]);
    labelAt = { x: from[0] + 6, y: (edgeY + mid) / 2, anchor: 'start' };
  } else {
    const aLeft = gap.ca === gap.left;
    const left = aLeft ? A : B;
    const right = aLeft ? B : A;
    const k = gap.k;
    const mid = (g.colX[k - 1] + g.cw[k - 1] + g.colX[k]) / 2;
    const lo = Math.max(left.y, right.y);
    const hi = Math.min(left.y + left.h, right.y + right.h);
    if (hi - lo >= GAP.minOverlap) {
      const ym = (lo + hi) / 2;
      points = [[left.x + left.w, ym], [right.x, ym]];
    } else {
      const ly = left.y + left.h / 2;
      const ry = right.y + right.h / 2;
      points = [[left.x + left.w, ly], [mid, ly], [mid, ry], [right.x, ry]];
    }
    if (!aLeft) points.reverse();
    labelAt = { x: mid, y: points[0][1] - 6, anchor: 'middle' };
  }
  return { points, labelAt };
}

// ---------------------------------------------------------------- drawing

function textLines(lines, x, top, { anchor = 'start', firstBold = true, colour = INK.fg, mutedRest = false, chipSize = null } = {}) {
  const out = [];
  let y = top;
  lines.forEach((line, i) => {
    const size = chipSize ?? (i === 0 ? SIZE.name : SIZE.text);
    const height = size * LINE;
    const baseline = y + height / 2 + size * 0.35;
    const weight = i === 0 && firstBold ? ' font-weight="bold"' : '';
    const fill = i > 0 && mutedRest ? INK.muted : colour;
    out.push(`<text x="${x.toFixed(1)}" y="${baseline.toFixed(1)}" font-size="${size}"${weight} fill="${escapeXml(fill)}" text-anchor="${anchor}">${escapeXml(line)}</text>`);
    y += height;
  });
  return out.join('');
}

function frame(box, props, { radius, defaultFill, defaultStroke, defaultWidth }) {
  const stroke = props.stroke ?? defaultStroke;
  const fill = props.fill ?? defaultFill;
  if (stroke === 'none' && (fill === 'none' || fill === 'transparent')) return '';
  const width = parseFloat(props['stroke-width'] ?? defaultWidth);
  const dash = props['stroke-dasharray'] ? ` stroke-dasharray="${escapeXml(props['stroke-dasharray'])}"` : '';
  return `<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" rx="${radius}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${width}"${dash}/>`;
}

function drawGroup(g, out) {
  if (!g.root) {
    const props = g.props ?? {};
    if (framed(g)) {
      out.push(frame(g.box, props, { radius: 10, defaultFill: 'none', defaultStroke: INK.border, defaultWidth: 1.25 }));
      out.push(textLines(g.title, g.box.x + (noFrame(g) ? 0 : g.pad), g.box.y + g.pad, { colour: props.color ?? INK.fg, mutedRest: true }));
    }
  }
  for (const c of g.children) {
    if (c.kind === 'group') drawGroup(c, out);
    else if (c.kind === 'leaf') drawLeaf(c, out);
  }
}

function drawLeaf(leaf, out) {
  const props = leaf.props ?? {};
  const b = leaf.box;
  out.push(frame(b, props, { radius: 8, defaultFill: INK.bg, defaultStroke: INK.border, defaultWidth: 1.25 }));
  const colour = props.color ?? INK.fg;
  if (isChip(leaf) && !noFrame(leaf)) {
    const y = b.y + (b.h - SIZE.text * LINE) / 2;
    out.push(textLines(leaf.lines, b.x + b.w / 2, y, { anchor: 'middle', firstBold: leaf.cls === 'focus', colour, chipSize: SIZE.text }));
  } else if (isChip(leaf)) {
    out.push(textLines(leaf.lines, b.x, b.y + (b.h - SIZE.text * LINE) / 2, { firstBold: false, colour, chipSize: SIZE.text }));
  } else {
    out.push(textLines(leaf.lines, b.x + PAD.boxX, b.y + PAD.boxY, { colour }));
  }
}

function drawEdges(edges) {
  const lines = [];
  const labels = new Map();
  for (const edge of edges) {
    const r = route(edge);
    if (!r) continue;
    const width = edge.thick ? 2.5 : 1.5;
    const dash = edge.dashed ? ' stroke-dasharray="6 4"' : '';
    const heads = (edge.start ? ' marker-start="url(#head)"' : '') + (edge.end ? ' marker-end="url(#head)"' : '');
    const pts = r.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    lines.push(`<polyline points="${pts}" fill="none" stroke="${INK.line}" stroke-width="${width}"${dash}${heads} data-from="${edge.from}" data-to="${edge.to}"/>`);
    if (edge.label) {
      const key = `${edge.label}|${Math.round(r.labelAt.x)}|${Math.round(r.labelAt.y)}`;
      if (!labels.has(key)) labels.set(key, { text: edge.label, ...r.labelAt });
    }
  }
  const tags = [...labels.values()].map(({ text, x, y, anchor }) => {
    const w = textWidth(text, SIZE.label) + 8;
    const left = anchor === 'middle' ? x - w / 2 : x - 4;
    const top = anchor === 'middle' ? y - SIZE.label - 1 : y - SIZE.label / 2 - 3;
    const base = anchor === 'middle' ? y - 3 : y + SIZE.label / 2 - 2;
    return `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${SIZE.label + 6}" rx="3" fill="${INK.bg}"/>` +
      `<text x="${(anchor === 'middle' ? x : x).toFixed(1)}" y="${base.toFixed(1)}" font-size="${SIZE.label}" fill="${INK.muted}" text-anchor="${anchor}">${escapeXml(text)}</text>`;
  });
  return lines.join('') + tags.join('');
}

export function drawBlocks(body, title = '') {
  const model = parseBlocks(body);
  if (model.problems.length) {
    const error = new Error(model.problems.join('\n'));
    error.problems = model.problems;
    throw error;
  }
  const { root, nodes, edges } = model;
  placeGrid(root);
  widenGaps(edges, nodes);
  measure(root);
  arrange(root, 0, 0, root.nat.w, root.nat.h);
  const W = Math.ceil(root.box.w);
  const H = Math.ceil(root.box.h);
  const shapes = [];
  drawGroup(root, shapes);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img">`,
    title ? `<title>${escapeXml(title)}</title>` : '',
    `<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${INK.line}"/></marker></defs>`,
    `<rect width="100%" height="100%" fill="${INK.bg}"/>`,
    shapes.join(''),
    drawEdges(edges),
    '</svg>',
  ].join('');
  const boxes = [...nodes.values()].filter((n) => n.kind === 'leaf').length;
  const groups = [...nodes.values()].filter((n) => n.kind === 'group').length;
  return { svg, width: W, height: H, boxes, groups, arrows: edges.length, fill: fillRatio(root) };
}

// How much of the picture is boxes: a low number means empty space.
function fillRatio(root) {
  let used = 0;
  const walk = (n) => {
    if (n.kind === 'leaf') used += n.nat.w * n.nat.h;
    if (n.kind === 'group') n.children.forEach(walk);
  };
  walk(root);
  return used / (root.box.w * root.box.h);
}

export function outlineBlocks(body) {
  const model = parseBlocks(body);
  if (model.problems.length) throw new Error(model.problems.join('\n'));
  placeGrid(model.root);
  const out = [];
  const walk = (n, depth) => {
    const indent = '  '.repeat(depth);
    if (n.kind === 'group') {
      if (!n.root) out.push(`${indent}[${n.id ?? '(no title)'}] ${n.title[0] ?? ''}  row ${n.row + 1}, col ${n.col + 1}${n.cols > 1 ? `-${n.col + n.cols}` : ''}`);
      n.rows.forEach((row, r) => out.push(`${indent}  row ${r + 1}: ${row.map((c) => (c.kind === 'space' ? '·' : c.kind === 'group' ? `[${c.id ?? '…'}]` : c.id) + (c.cols > 1 ? `:${c.cols}` : '')).join('  ')}`));
      n.children.filter((c) => c.kind === 'group').forEach((c) => walk(c, depth + 1));
    }
  };
  walk(model.root, 0);
  for (const e of model.edges) out.push(`${e.from} ${e.start ? '<' : ''}${e.dashed ? '-.-' : '---'}${e.end ? '>' : ''} ${e.to}${e.label ? `  "${e.label}"` : ''}`);
  return out.join('\n');
}

#!/usr/bin/env node
// Render one Mermaid diagram to an SVG picture, in the house colours.
//
// Usage:
//   node render.mjs <file.mmd | file.md> [--block N] [--out file.svg]
//   node render.mjs <file.mmd | file.md> [--block N] --ascii
//
// A Markdown file is searched for ```mermaid blocks; --block picks one (default 1).
// Without --out the picture is written beside the input: diagram.mmd -> diagram.svg,
// doc.md -> doc-1.svg. With --ascii a text drawing is printed and no file is written.
//
// Needs Node 18 or later and the npm package `beautiful-mermaid`, found from this
// script's folder or from the folder you run it in. The script installs nothing.
// A block diagram (`block-beta`) needs no package: blocks.mjs, beside this
// script, draws it with the placement its source gives.
//
// Exit codes: 0 done, 1 bad arguments or unreadable input, 2 the diagram could
// not be drawn, 3 beautiful-mermaid is not installed.
//
// What the script changes on the way:
//   - every box with a class is painted from its classDef, since the renderer
//     colours flowchart boxes only
//   - the header block (--- ... ---) is removed, because the renderer rejects it;
//     its title is kept as the SVG's <title> and printed for the caption
//   - the whole Mermaid source, header included, is stored in the SVG in
//     <metadata id="mermaid-source">, so the file alone gives an agent the diagram;
//     viewers draw nothing from it
//   - the renderer's web-font import is removed, so the picture never calls out
//     to the network; text falls back to the reader's system font
//   - brackets inside a quoted label, as in A("API (api-server)"), are passed to
//     the renderer as character codes and put back in the picture, because the
//     renderer ends a label at its first closing bracket
//   - an invisible link, A ~~~ B, is drawn as a plain line so the layout uses it,
//     then that line is taken out of the picture: the renderer has no invisible link
//   - an arrow that crosses a group's edge inside another group is moved to where
//     ELK put it: the renderer draws it as if its points were relative to the whole
//     picture, when ELK gives them relative to the group that holds both ends

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HOUSE = {
  bg: '#ffffff',
  fg: '#1f2328',
  line: '#6e7781',
  accent: '#0969da',
  muted: '#57606a',
  surface: '#f6f8fa',
  border: '#8c959f',
};

function fail(code, message) {
  process.stderr.write(message + '\n');
  process.exit(code);
}

function parseArgs(argv) {
  const args = { input: null, block: 1, out: null, ascii: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--ascii') args.ascii = true;
    else if (arg === '--block') args.block = Number(argv[(i += 1)]);
    else if (arg === '--out') args.out = argv[(i += 1)];
    else if (arg.startsWith('--')) fail(1, `unknown option ${arg}`);
    else if (args.input === null) args.input = arg;
    else fail(1, 'give one input file');
  }
  if (args.input === null) fail(1, 'usage: node render.mjs <file.mmd | file.md> [--block N] [--out file.svg] [--ascii]');
  if (!Number.isInteger(args.block) || args.block < 1) fail(1, '--block takes a number, 1 or more');
  if (args.out === undefined) fail(1, '--out takes a file path');
  return args;
}

function mermaidBlocks(markdown) {
  const blocks = [];
  let current = null;
  for (const line of markdown.split('\n')) {
    if (current === null) {
      if (/^\s*```+\s*mermaid\s*$/.test(line)) current = [];
    } else if (/^\s*```+\s*$/.test(line)) {
      blocks.push(current.join('\n') + '\n');
      current = null;
    } else {
      current.push(line);
    }
  }
  return blocks;
}

// The package's entry file, looked for in node_modules from the current folder
// upwards. Node itself only looks upwards from this script's own folder.
function entryFromCurrentFolder() {
  let folder = process.cwd();
  for (;;) {
    const manifest = join(folder, 'node_modules', 'beautiful-mermaid', 'package.json');
    if (existsSync(manifest)) {
      const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
      const declared = pkg.exports?.['.']?.import;
      const entry = typeof declared === 'string' ? declared : (declared?.default ?? pkg.main ?? 'dist/index.js');
      return pathToFileURL(join(dirname(manifest), entry)).href;
    }
    const parent = dirname(folder);
    if (parent === folder) return null;
    folder = parent;
  }
}

async function loadRenderer() {
  try {
    return await import('beautiful-mermaid');
  } catch {
    const entry = entryFromCurrentFolder();
    if (entry !== null) return import(entry);
  }
  return fail(
    3,
    'beautiful-mermaid is not installed, so no picture was made.\n' +
      'Deliver the Mermaid block alone and say the picture was not rendered.\n' +
      'To render, the user can run: npm install beautiful-mermaid',
  );
}

// Brackets in a quoted label become character codes the renderer passes through as
// text; restoreBrackets turns them back into brackets in the finished SVG.
const BRACKETS = { '(': 40, ')': 41, '[': 91, ']': 93, '{': 123, '}': 125 };
function protectBrackets(body) {
  return body.replace(/"([^"\n]*)"/g, (all, inner) =>
    '"' + inner.replace(/[()[\]{}]/g, (ch) => `#${BRACKETS[ch]};`) + '"');
}
function restoreBrackets(svg) {
  const back = Object.fromEntries(Object.entries(BRACKETS).map(([ch, code]) => [String(code), ch]));
  return svg.replace(/#(40|41|91|93|123|125);/g, (all, code) => back[code]);
}

// `A ~~~ B` and `A & B ~~~ C`: returns the body with each ~~~ drawn as ---, and the
// pairs of ids those lines join, so they can be taken out of the picture.
function invisibleLinks(body) {
  const pairs = [];
  const lines = body.split('\n').map((raw) => {
    if (!/~{3,}/.test(raw) || /^\s*%%/.test(raw)) return raw;
    const bare = raw.replace(/"[^"]*"/g, '""');
    const sides = bare.trim().split(/\s*~{3,}\s*/).map((side) =>
      side.split('&').map((part) => part.trim().match(/^[\w-]+/)?.[0]).filter(Boolean));
    for (let i = 0; i + 1 < sides.length; i += 1) {
      for (const from of sides[i]) for (const to of sides[i + 1]) pairs.push([from, to]);
    }
    return raw.replace(/~{3,}/g, '---');
  });
  return { body: lines.join('\n'), pairs };
}
function dropInvisible(svg, pairs) {
  let result = svg;
  for (const [from, to] of pairs) {
    const line = new RegExp(`\\s*<polyline class="edge" data-from="${from}" data-to="${to}" data-style="solid" ` +
      `data-arrow-start="false" data-arrow-end="false" points="[^"]*"[^>]*/>`);
    result = result.replace(line, '');
  }
  return result;
}

// The group each box or group sits in, read as the renderer reads the source: a box
// belongs to the group where its id first appears.
function groupParents(body) {
  const parent = new Map();
  const stack = [];
  for (const raw of body.split('\n')) {
    let line = raw.trim();
    if (!line || line.startsWith('%%')) continue;
    const sub = line.match(/^subgraph\s+([\w-]+)/);
    if (sub) {
      if (!parent.has(sub[1])) parent.set(sub[1], stack.at(-1) ?? null);
      stack.push(sub[1]);
      continue;
    }
    if (/^end\s*$/.test(line)) {
      stack.pop();
      continue;
    }
    if (/^(flowchart|graph|classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/.test(line)) continue;
    line = line.replace(/"[^"]*"/g, '').replace(/\|[^|]*\|/g, '').replace(/:::[\w-]+/g, '');
    for (let before = ''; before !== line; ) {
      before = line;
      line = line.replace(/\[[^\[\]]*\]|\([^()]*\)|\{[^{}]*\}/g, '');
    }
    for (const id of line.match(/[A-Za-z_][\w-]*/g) ?? []) {
      if (!parent.has(id)) parent.set(id, stack.at(-1) ?? null);
    }
  }
  return parent;
}

function moveNestedEdges(svg, body) {
  // With a `direction` inside a group the renderer lays groups out apart and
  // places these arrows itself; leave that case alone.
  if (/^\s*direction\s/m.test(body)) return svg;
  const parent = groupParents(body);
  const groups = new Set([...body.matchAll(/^\s*subgraph\s+([\w-]+)/gm)].map((m) => m[1]));
  const origin = {};
  for (const m of svg.matchAll(/<g class="subgraph" data-id="([^"]+)"[^>]*>\s*<rect x="([\d.-]+)" y="([\d.-]+)"/g)) {
    origin[m[1]] = [Number(m[2]), Number(m[3])];
  }
  const ancestors = (id) => {
    const found = [];
    for (let at = parent.get(id) ?? null; at; at = parent.get(at) ?? null) found.push(at);
    return found;
  };
  const shiftFor = (from, to) => {
    // The renderer lays out an arrow between two boxes of the same group inside
    // that group, and places it right.
    if (!groups.has(from) && !groups.has(to) && parent.get(from) && parent.get(from) === parent.get(to)) return null;
    const theirs = new Set(ancestors(to));
    const holder = ancestors(from).find((group) => theirs.has(group));
    return holder && origin[holder] ? origin[holder] : null;
  };
  let result = svg.replace(/<polyline class="edge" data-from="([^"]+)" data-to="([^"]+)"([^>]*?)points="([^"]*)"/g,
    (all, from, to, middle, points) => {
      const shift = shiftFor(from, to);
      if (!shift) return all;
      const moved = points.split(' ').map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return `${x + shift[0]},${y + shift[1]}`;
      }).join(' ');
      return `<polyline class="edge" data-from="${from}" data-to="${to}"${middle}points="${moved}"`;
    });
  result = result.replace(/(<g class="edge-label" data-from="([^"]+)" data-to="([^"]+)"[^>]*>)([\s\S]*?)(<\/g>)/g,
    (all, open, from, to, inner, close) => {
      const shift = shiftFor(from, to);
      if (!shift) return all;
      const moved = inner
        .replace(/\b(x)="([\d.-]+)"/g, (m, name, value) => `x="${Number(value) + shift[0]}"`)
        .replace(/\b(y)="([\d.-]+)"/g, (m, name, value) => `y="${Number(value) + shift[1]}"`);
      return open + moved + close;
    });
  return result;
}

const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The renderer applies classDef colours to flowcharts only; a state diagram's
// boxes come out uncoloured. Paint every classed box from its classDef, found by
// the data-id the renderer puts on each node, so all types share one look.
function classesIn(source) {
  const defs = {};
  const classOf = {};
  for (const raw of source.split('\n')) {
    const line = raw.trim().replace(/;$/, '');
    let match = line.match(/^classDef\s+([\w-]+)\s+(.+)$/);
    if (match) {
      defs[match[1]] = Object.fromEntries(
        match[2].split(',').map((pair) => pair.split(':').map((part) => part.trim())),
      );
      continue;
    }
    match = line.match(/^class\s+(.+?)\s+([\w-]+)$/);
    if (match) {
      for (const id of match[1].split(',')) classOf[id.trim()] = match[2];
      continue;
    }
    // `id("label"):::kind`: drop labels and shapes so the class sits next to its id.
    let bare = line.replace(/"[^"]*"/g, '');
    for (let before = ''; before !== bare; ) {
      before = bare;
      bare = bare.replace(/\[[^\[\]]*\]|\([^()]*\)|\{[^{}]*\}/g, '');
    }
    for (const found of bare.matchAll(/([A-Za-z0-9_][\w.-]*):::([\w-]+)/g)) classOf[found[1]] = found[2];
  }
  return { defs, classOf };
}

function setAttribute(attributes, name, value) {
  const pattern = new RegExp(`\\s${name}="[^"]*"`);
  return pattern.test(attributes)
    ? attributes.replace(pattern, ` ${name}="${value}"`)
    : `${attributes} ${name}="${value}"`;
}

function paintClasses(source, svg) {
  const { defs, classOf } = classesIn(source);
  return svg.replace(/(<g class="node" data-id="([^"]+)"[^>]*>)([\s\S]*?)(<\/g>)/g, (all, open, id, inner, close) => {
    const style = defs[classOf[id]];
    if (!style) return all;
    const painted = inner
      .replace(/<(rect|path|polygon|ellipse|circle)\b([^>]*?)\s*(\/?)>/g, (shape, tag, attributes, slash) => {
        let result = attributes;
        if (style.fill) result = setAttribute(result, 'fill', style.fill);
        if (style.stroke) result = setAttribute(result, 'stroke', style.stroke);
        if (style['stroke-width']) result = setAttribute(result, 'stroke-width', style['stroke-width']);
        if (style['stroke-dasharray']) result = setAttribute(result, 'stroke-dasharray', style['stroke-dasharray']);
        return `<${tag}${result} ${slash}>`;
      })
      .replace(/(<text\b[^>]*?)\sfill="[^"]*"/g, (text, start) => (style.color ? `${start} fill="${style.color}"` : text));
    return open + painted + close;
  });
}

// The source goes in a CDATA section, so it reads as written; a "]]>" in it is split
// across two sections, the one sequence CDATA cannot hold.
function withSource(svg, source) {
  const cdata = source.trim().replace(/]]>/g, ']]]]><![CDATA[>');
  const element = `<metadata id="mermaid-source"><![CDATA[\n${cdata}\n]]></metadata>`;
  return /<\/title>/.test(svg)
    ? svg.replace(/<\/title>/, `</title>${element}`)
    : svg.replace(/(<svg\b[^>]*>)/, `$1${element}`);
}

const args = parseArgs(process.argv.slice(2));
const inputPath = resolve(args.input);
let text;
try {
  text = readFileSync(inputPath, 'utf8');
} catch (error) {
  fail(1, `cannot read ${args.input}: ${error.code ?? error.message}`);
}

const isMarkdown = ['.md', '.markdown'].includes(extname(inputPath).toLowerCase());
let source = text;
if (isMarkdown) {
  const blocks = mermaidBlocks(text);
  if (blocks.length === 0) fail(1, `${args.input} has no mermaid block`);
  if (args.block > blocks.length) fail(1, `${args.input} has ${blocks.length} mermaid block(s), not ${args.block}`);
  source = blocks[args.block - 1];
}

const header = source.match(/^\s*---\s*\n([\s\S]*?)\n---\s*\n/);
const titleLine = header ? header[1].match(/^title:\s*(.+?)\s*$/m) : null;
const title = titleLine ? titleLine[1].replace(/^["']|["']$/g, '') : '';
const body = header ? source.slice(header[0].length) : source;
const stem = basename(inputPath, extname(inputPath));
const outPath = args.out
  ? resolve(args.out)
  : join(dirname(inputPath), isMarkdown ? `${stem}-${args.block}.svg` : `${stem}.svg`);

const kind = body.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('%%'))?.split(/\s/)[0] ?? '';
if (kind === 'block-beta' || kind === 'block') {
  const blocks = await import(pathToFileURL(join(dirname(new URL(import.meta.url).pathname), 'blocks.mjs')).href);
  if (args.ascii) {
    try {
      process.stdout.write(blocks.outlineBlocks(body) + '\n');
    } catch (error) {
      fail(2, `could not read the block diagram:\n${error.message}`);
    }
    process.exit(0);
  }
  let drawn;
  try {
    drawn = blocks.drawBlocks(body, title);
  } catch (error) {
    fail(2, `could not draw the block diagram:\n${error.message}`);
  }
  drawn.svg = withSource(drawn.svg, source);
  writeFileSync(outPath, drawn.svg);
  console.log(`wrote ${outPath} (${Buffer.byteLength(drawn.svg)} bytes)`);
  console.log(title ? `title, for the caption and the alt text: ${title}` : 'no title in the header: write the caption by hand');
  console.log(`${drawn.width} x ${drawn.height} pixels; ${drawn.boxes} boxes, ${drawn.groups} blocks, ${drawn.arrows} arrows; boxes cover ${Math.round(drawn.fill * 100)}% of the picture`);
  if (drawn.width > 1000) console.log('wider than 1000 pixels: a page column will shrink the text; use fewer columns');
  if (drawn.fill < 0.3) console.log('under 30% of the picture is boxes: look for empty cells, a tall neighbour or a wide span to move');
  process.exit(0);
}

const invisible = invisibleLinks(body);
const drawable = protectBrackets(invisible.body);

const renderer = await loadRenderer();

if (args.ascii) {
  try {
    process.stdout.write(renderer.renderMermaidASCII(drawable) + '\n');
  } catch (error) {
    fail(2, `could not draw the diagram: ${error.message ?? error}`);
  }
  process.exit(0);
}

let svg;
try {
  svg = renderer.renderMermaidSVG(drawable, HOUSE);
} catch (error) {
  fail(2, `could not draw the diagram: ${error.message ?? error}`);
}

svg = svg.replace(/^\s*@import url\('https:\/\/fonts\.googleapis\.com[^\n]*\n/gm, '');
svg = paintClasses(body, restoreBrackets(dropInvisible(moveNestedEdges(svg, invisible.body), invisible.pairs)));
if (title) svg = svg.replace(/(<svg\b[^>]*>)/, `$1<title>${escapeXml(title)}</title>`);
svg = withSource(svg, source);

writeFileSync(outPath, svg);

console.log(`wrote ${outPath} (${Buffer.byteLength(svg)} bytes)`);
console.log(title ? `title, for the caption and the alt text: ${title}` : 'no title in the header: write the caption by hand');
const width = Number(svg.match(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+)/)?.[1] ?? 0);
if (width > 1000) {
  console.log(`the picture is ${Math.round(width)} pixels wide, so a Markdown column shrinks it: turn the flow top down or shorten the arrow labels`);
}

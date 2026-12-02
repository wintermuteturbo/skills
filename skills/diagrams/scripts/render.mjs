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
//
// Exit codes: 0 done, 1 bad arguments or unreadable input, 2 the diagram could
// not be drawn, 3 beautiful-mermaid is not installed.
//
// What the script changes on the way:
//   - every box with a class is painted from its classDef, since the renderer
//     colours flowchart boxes only
//   - the header block (--- ... ---) is removed, because the renderer rejects it;
//     its title is kept as the SVG's <title> and printed for the caption
//   - the renderer's web-font import is removed, so the picture never calls out
//     to the network; text falls back to the reader's system font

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

const renderer = await loadRenderer();

if (args.ascii) {
  try {
    process.stdout.write(renderer.renderMermaidASCII(body) + '\n');
  } catch (error) {
    fail(2, `could not draw the diagram: ${error.message ?? error}`);
  }
  process.exit(0);
}

let svg;
try {
  svg = renderer.renderMermaidSVG(body, HOUSE);
} catch (error) {
  fail(2, `could not draw the diagram: ${error.message ?? error}`);
}

svg = svg.replace(/^\s*@import url\('https:\/\/fonts\.googleapis\.com[^\n]*\n/gm, '');
svg = paintClasses(body, svg);
if (title) svg = svg.replace(/(<svg\b[^>]*>)/, `$1<title>${escapeXml(title)}</title>`);

const stem = basename(inputPath, extname(inputPath));
const outPath = args.out
  ? resolve(args.out)
  : join(dirname(inputPath), isMarkdown ? `${stem}-${args.block}.svg` : `${stem}.svg`);
writeFileSync(outPath, svg);

console.log(`wrote ${outPath} (${Buffer.byteLength(svg)} bytes)`);
console.log(title ? `title, for the caption and the alt text: ${title}` : 'no title in the header: write the caption by hand');
const width = Number(svg.match(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+)/)?.[1] ?? 0);
if (width > 1000) {
  console.log(`the picture is ${Math.round(width)} pixels wide, so a Markdown column shrinks it: turn the flow top down or shorten the arrow labels`);
}

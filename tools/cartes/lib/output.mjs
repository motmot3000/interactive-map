// Puts the results in the site: each map inside its page, each thumbnail in assets/img/.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SITE } from './paths.mjs';

const START = '<!-- map:start -->';
const END = '<!-- map:end -->';

async function write(file, content, what) {
  await writeFile(file, content);
  console.log(`${path.relative(SITE, file)}: ${what}`);
}

const sizeOf = (text) => `${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`;

/** Replaces the map of maps/<id>/index.html; the rest of the page is written by hand. */
export async function writeMap(id, svg) {
  const file = path.join(SITE, 'maps', id, 'index.html');
  const page = await readFile(file, 'utf8');
  const start = page.indexOf(START);
  const end = page.indexOf(END);
  if (start === -1 || end === -1) throw new Error(`${START} or ${END} not found in ${file}`);
  const before = page.slice(0, start + START.length);
  await write(file, `${before}\n${svg}\n${page.slice(end)}`, `map, ${sizeOf(svg)}`);
}

export async function writeThumbnail(id, svg) {
  await write(path.join(SITE, 'assets/img', `plaque-${id}.svg`), svg, `thumbnail, ${sizeOf(svg)}`);
}

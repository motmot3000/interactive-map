// Downloads the source data into tools/cartes/.sources/ (ignored by git).
//
// Each file is checked against the sum of the one the current maps were built from: the same command gives the same
// maps, today or in two years. When a publisher releases a new edition, the script stops and says so: write its sum
// here, build, and look at the maps it gives.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '.sources');

const files = [
  {
    // Natural Earth 1:10m, countries as seen by France (Ukrainian Crimea, one Cyprus, Kosovo). Edition 5.1.1.
    name: 'ne_10m_admin_0_countries_fra.zip',
    url: 'https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries_fra.zip',
    sha256: 'e5537c00e42ef027db1be55f3cadaf97441a8edea7435c3731c742175267d48c',
    unzip: 'ne_countries_fra',
  },
  {
    // Edition 5.0.0
    name: 'ne_10m_lakes.zip',
    url: 'https://naciscdn.org/naturalearth/10m/physical/ne_10m_lakes.zip',
    sha256: '0803a06f9c3cb4671d89b68c48b142aad9366ba40f665245e12a913fbc61722a',
    unzip: 'ne_lakes',
  },
  {
    // Departments: IGN Admin Express COG, through github.com/gregoiredavid/france-geojson (commit of 2018-08-01).
    name: 'departements.geojson',
    url: 'https://raw.githubusercontent.com/gregoiredavid/france-geojson/45daa2d069a8da3ec4efb6672388fc3dc02e36e2/departements.geojson',
    sha256: '6f551c26ebe6a02ebbab47ca4309b03a8a6c5b24d454713a00d921210c105279',
  },
];

const sumOf = (content) => createHash('sha256').update(content).digest('hex');

await mkdir(dir, { recursive: true });
for (const { name, url, sha256, unzip } of files) {
  const target = path.join(dir, name);
  const current = await readFile(target).catch(() => null);
  if (current && sumOf(current) === sha256) {
    console.log(`already there: ${name}`);
  } else {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    const content = Buffer.from(await response.arrayBuffer());
    const sum = sumOf(content);
    if (sum !== sha256) throw new Error(`${name} is not the file the maps were built from.\n  expected ${sha256}\n  received ${sum}`);
    // Under another name first: a download that is cut short never passes for the real file.
    await writeFile(`${target}.part`, content);
    await rename(`${target}.part`, target);
    console.log(`downloaded: ${name}`);
  }
  if (unzip) execFileSync('unzip', ['-o', '-q', target, '-d', path.join(dir, unzip)]);
}
console.log('Sources ready in', dir);

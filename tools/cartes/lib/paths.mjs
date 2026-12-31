// Where the source data is, and where the site is.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Root of the site. */
export const SITE = path.resolve(here, '../../..');

/** Files downloaded by `npm run sources`. */
export const DOWNLOADS = path.resolve(here, '../.sources');
export const COUNTRIES = path.join(DOWNLOADS, 'ne_countries_fra/ne_10m_admin_0_countries_fra.shp');
export const LAKES = path.join(DOWNLOADS, 'ne_lakes/ne_10m_lakes.shp');
export const DEPARTMENTS = path.join(DOWNLOADS, 'departements.geojson');

/** Swiss boundaries of 2026, from the npm package swiss-maps. */
const swissMaps = path.dirname(createRequire(import.meta.url).resolve('swiss-maps/package.json'));
export const SWISS_CANTONS = path.join(swissMaps, '2026/cantons.shp');
export const SWISS_LAKES = path.join(swissMaps, '2026/lakes.shp');

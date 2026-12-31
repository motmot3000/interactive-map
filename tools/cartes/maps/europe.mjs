// Europe: 47 countries, Lambert azimuthal equal-area projection centred on 52° N, 10° E.
import { draw } from '../lib/drawing.mjs';
import { countriesAround, graticule, grow, placeNames, splitByCode } from '../lib/geometry.mjs';
import { computeNeighbors } from '../lib/neighbors.mjs';
import { writeMap, writeThumbnail } from '../lib/output.mjs';
import { renderMap, renderThumbnail } from '../lib/render.mjs';

const projection = '+proj=laea +lat_0=52 +lon_0=10 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs';
const home = [-1720000, -1960000, 2760000, 2330000];
const frame = [-4700000, -4600000, 6300000, 4600000]; // up to the Arctic and Africa

const COUNTRIES = [
  'AL', 'AD', 'AT', 'BY', 'BE', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IE', 'IT',
  'XK', 'LV', 'LI', 'LT', 'LU', 'MT', 'MD', 'MC', 'ME', 'NL', 'MK', 'NO', 'PL', 'PT', 'RO', 'RU', 'SM', 'RS', 'SK', 'SI',
  'ES', 'SE', 'CH', 'TR', 'UA', 'GB', 'VA',
];

/** Text, longitude, latitude, kind, rank. */
const NAMES = [
  ['Océan Atlantique', -13.5, 47.2, 'sea', 1],
  ['Mer de Norvège', 3, 67.5, 'sea', 1],
  ['Mer du Nord', 3.6, 56.3, 'sea', 1],
  ['Mer Baltique', 19.2, 57.6, 'sea', 1],
  ['Mer Méditerranée', 18.5, 34.6, 'sea', 1],
  ['Mer Noire', 34.2, 43.4, 'sea', 1],
  ['Manche', -2.2, 50.1, 'sea', 2],
  ['Golfe de Gascogne', -4.6, 45.4, 'sea', 2],
  ['Mer Adriatique', 15.6, 42.9, 'sea', 2],
  ['Mer Tyrrhénienne', 12.0, 39.9, 'sea', 2],
  ['Mer Ionienne', 18.6, 37.8, 'sea', 2],
  ['Mer Égée', 25.0, 38.9, 'sea', 2],
  ['Golfe de Botnie', 20.6, 62.6, 'sea', 2],
  ["Mer d'Irlande", -4.9, 53.9, 'sea', 2],
  ['Mer de Barents', 38, 71.2, 'sea', 2],
  ['Océan Arctique', 15, 81, 'sea', 1],
  ['Mer Caspienne', 50.6, 42.2, 'sea', 2],
  ['Mer Rouge', 38.5, 20.5, 'sea', 3],
  ['Golfe Persique', 51.5, 26.8, 'sea', 3],
  ['AFRIQUE', 12, 22, 'country', 2],
  ['ASIE', 75, 50, 'country', 2],
];

export async function buildEurope() {
  const countries = await countriesAround({
    projection,
    frame,
    near: grow(home, 0.12),
    degrees: [-180, -20, 180, 90],
    detail: { near: 4000, far: 20000, nearIslands: 150e6, farIslands: 3000e6 },
  });
  const [regions, context] = splitByCode(countries, COUNTRIES);
  const layers = {
    graticule: await graticule({ projection, frame, interval: 10, tolerance: 2500 }),
    context,
    regions,
  };

  // Regions and neighbouring countries come from the same source: the borders between them are computed too.
  const neighbors = computeNeighbors(regions, context);
  const outside = JSON.parse(context).features.map(({ properties }) => properties);
  const outsideNeighborsOf = (code) => outside
    .filter((country) => neighbors[code]?.includes(country.code))
    .map(({ name }) => name);

  const annotations = await placeNames(NAMES, projection);
  // Fine precision: at 0.1 unit, the Vatican (0.44 km²) would vanish.
  const map = await draw({ frame, home, layers: { ...layers, annotations }, precision: 0.02 });
  await writeMap('europe', renderMap('europe', map, { neighbors, outsideNeighborsOf }));

  const thumbnail = await draw({ frame: home, layers, width: 600, precision: 0.5, simplify: 18, clip: true });
  await writeThumbnail('europe', renderThumbnail('europe', thumbnail, { neighbors }));
}

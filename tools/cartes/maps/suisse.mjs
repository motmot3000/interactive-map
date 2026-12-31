// Switzerland: the 26 cantons, Swiss projection MN95 (EPSG:2056).
import { draw } from '../lib/drawing.mjs';
import {
  countriesAround, graticule, grow, lakesAround, placeNames, run, simplify, splitByCode,
} from '../lib/geometry.mjs';
import { computeNeighbors } from '../lib/neighbors.mjs';
import { writeMap, writeThumbnail } from '../lib/output.mjs';
import { SWISS_CANTONS, SWISS_LAKES } from '../lib/paths.mjs';
import { renderMap, renderThumbnail } from '../lib/render.mjs';

const projection = '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 '
  + '+ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs';
const home = [2468000, 1058000, 2852000, 1312000];
const frame = [2250000, 700000, 3200000, 1680000];
const degrees = [-1, 38.5, 19, 54];

/** In the order of the ids of swiss-maps, which start at 1. */
const CANTONS = [
  '', 'ZH', 'BE', 'LU', 'UR', 'SZ', 'OW', 'NW', 'GL', 'ZG', 'FR', 'SO', 'BS', 'BL', 'SH', 'AR', 'AI', 'SG', 'GR', 'AG',
  'TG', 'TI', 'VD', 'VS', 'NE', 'GE', 'JU',
];

/** French name and rank of the lakes. */
const LAKES = {
  'Greifensee': ['Lac de Greifen', 3],
  'Zürichsee': ['Lac de Zurich', 1],
  'Thunersee': ['Lac de Thoune', 2],
  'Brienzersee': ['Lac de Brienz', 2],
  'Bielersee / Lac de Bienne': ['Lac de Bienne', 2],
  'Lac de Neuchâtel': ['Lac de Neuchâtel', 1],
  'Baldeggersee': ['Lac de Baldegg', 3],
  'Sempachersee': ['Lac de Sempach', 3],
  'Hallwilersee': ['Lac de Hallwil', 3],
  'Zugersee': ['Lac de Zoug', 2],
  'Vierwaldstättersee': ['Lac des Quatre-Cantons', 1],
  'Sihlsee': ['Lac de Sihl', 3],
  'Sarnersee': ['Lac de Sarnen', 3],
  'Walensee': ['Lac de Walenstadt', 2],
  'Aegerisee': ["Lac d'Ägeri", 3],
  'Lac de la Gruyère / Greyerzersee': ['Lac de la Gruyère', 3],
  'Murtensee/Lac de Morat': ['Lac de Morat', 2],
  'Bodensee': ['Lac de Constance', 1],
  'Lago di Lugano': ['Lac de Lugano', 2],
  'Lago Maggiore': ['Lac Majeur', 1],
  'Lac de Joux': ['Lac de Joux', 3],
  'Lac Léman': ['Lac Léman', 1],
};

/** Text, longitude, latitude, kind, rank. */
const NAMES = [
  ['FRANCE', 6.3, 47.05, 'country', 1],
  ['ALLEMAGNE', 8.45, 47.86, 'country', 1],
  ['ITALIE', 9.9, 46.0, 'country', 1],
  ['AUTRICHE', 10.25, 47.3, 'country', 1],
  ['LIECHTENSTEIN', 9.55, 47.155, 'country', 2],
  ['Mer Méditerranée', 6.2, 42.4, 'sea', 1],
  ['Mer Ligure', 8.9, 43.75, 'sea', 2],
  ['Mer Adriatique', 13.6, 44.2, 'sea', 2],
  ['TCHÉQUIE', 14.2, 49.6, 'country', 2],
];

/** Cantons along each border. The two outlines come from different sources, so it cannot be computed. */
const BORDERS = {
  Allemagne: ['AG', 'BL', 'BS', 'SH', 'TG', 'ZH'],
  Autriche: ['GR', 'SG'],
  France: ['BL', 'BS', 'GE', 'JU', 'NE', 'SO', 'VD', 'VS'],
  Italie: ['GR', 'TI', 'VS'],
  Liechtenstein: ['GR', 'SG'],
};

/** Swiss lakes with their French name, and the points where these names are written. */
async function readSwissLakes() {
  const { 'lakes.json': source } = await run([`-i ${SWISS_LAKES}`, simplify(35), '-o format=geojson lakes.json']);
  const lakes = JSON.parse(source);
  lakes.features.forEach(({ properties }) => {
    const [name, rank] = LAKES[properties.name] || [properties.name, 3];
    Object.assign(properties, { name, rank });
  });
  const shapes = JSON.stringify(lakes);
  const { 'names.json': names } = await run(
    ['-i lakes.json -points inner', '-each "text = name; kind = \'lake\'"', '-o format=geojson names.json'],
    { 'lakes.json': shapes },
  );
  return { shapes, names };
}

export async function buildSwitzerland() {
  const { 'regions.json': regions } = await run([
    `-i ${SWISS_CANTONS}`,
    `-each "code = [${CANTONS.map((code) => `'${code}'`).join(',')}][id]; name = code"`,
    simplify(35),
    '-o format=geojson regions.json',
  ]);
  const lakes = await readSwissLakes();
  const countries = await countriesAround({
    projection,
    frame,
    near: grow(home, 0.2),
    degrees,
    detail: { near: 500, far: 3000, nearIslands: 2e6, farIslands: 50e6 },
  });
  const [underlay, context] = splitByCode(countries, ['CH']);
  const layers = {
    graticule: await graticule({ projection, frame, interval: 1, tolerance: 200 }),
    context,
    underlay,
    waterUnder: await lakesAround({ projection, frame, degrees, percent: 12, minArea: 4e6 }),
    regions,
    lakes: lakes.shapes,
  };

  const neighbors = computeNeighbors(regions);
  const outsideNeighborsOf = (code) => Object.keys(BORDERS).filter((country) => BORDERS[country].includes(code));

  const places = await placeNames(NAMES, projection);
  const annotations = JSON.stringify({
    type: 'FeatureCollection',
    features: [...JSON.parse(lakes.names).features, ...JSON.parse(places).features],
  });
  const map = await draw({ frame, home, layers: { ...layers, annotations } });
  await writeMap('suisse', renderMap('suisse', map, { neighbors, outsideNeighborsOf, landlocked: true }));

  const thumbnail = await draw({ frame: home, layers, width: 600, precision: 0.5, simplify: 18, clip: true });
  await writeThumbnail('suisse', renderThumbnail('suisse', thumbnail, { neighbors, landlocked: true }));
}

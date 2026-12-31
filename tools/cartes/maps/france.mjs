// France: the 96 departments of metropolitan France, Lambert-93 projection (EPSG:2154).
import { draw } from '../lib/drawing.mjs';
import {
  countriesAround, graticule, grow, lakesAround, placeNames, project, run, simplify, splitByCode,
} from '../lib/geometry.mjs';
import { computeNeighbors } from '../lib/neighbors.mjs';
import { writeMap, writeThumbnail } from '../lib/output.mjs';
import { DEPARTMENTS } from '../lib/paths.mjs';
import { renderMap, renderThumbnail } from '../lib/render.mjs';

const projection = '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 '
  + '+towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
const home = [30000, 6000000, 1310000, 7150000];
const frame = [-800000, 5000000, 2400000, 8150000];
const degrees = [-25, 25, 40, 66];

/** Text, longitude, latitude, kind, rank. */
const NAMES = [
  ['Manche', -1.2, 50.15, 'sea', 1],
  ['Océan Atlantique', -5.0, 46.2, 'sea', 1],
  ['Mer Méditerranée', 5.4, 42.35, 'sea', 1],
  ['Golfe de Gascogne', -3.2, 44.6, 'sea', 2],
  ['Mer du Nord', 3.6, 54.6, 'sea', 1],
  ['Golfe du Lion', 3.9, 43.05, 'sea', 2],
  ['Mer Tyrrhénienne', 11.8, 40.3, 'sea', 2],
  ['Mer Adriatique', 15.4, 43.1, 'sea', 3],
  ['Mer Baltique', 18.5, 56.5, 'sea', 3],
  ['PAYS-BAS', 5.6, 52.4, 'country', 2],
  ['IRLANDE', -8, 53, 'country', 2],
  ['PORTUGAL', -8.1, 39.6, 'country', 2],
  ['MAROC', -5.2, 34.2, 'country', 2],
  ['ALGÉRIE', 3.2, 34.6, 'country', 2],
  ['TUNISIE', 9.4, 34.9, 'country', 3],
  ['AUTRICHE', 14.3, 47.6, 'country', 2],
  ['TCHÉQUIE', 15.2, 49.8, 'country', 2],
  ['DANEMARK', 9.2, 56, 'country', 2],
  ['POLOGNE', 17.5, 52.3, 'country', 2],
  ['CROATIE', 16.2, 45.5, 'country', 3],
  ['HONGRIE', 19.2, 47.2, 'country', 3],
  ['Mer Ligure', 8.7, 43.75, 'sea', 2],
  ['Mer des Baléares', 2.5, 40.4, 'sea', 2],
  ['ESPAGNE', -1.4, 42.25, 'country', 1],
  ['ITALIE', 8.2, 44.75, 'country', 1],
  ['SUISSE', 7.75, 46.85, 'country', 1],
  ['ALLEMAGNE', 8.7, 49.3, 'country', 1],
  ['BELGIQUE', 4.7, 50.55, 'country', 1],
  ['ROYAUME-UNI', -0.9, 51.25, 'country', 1],
  ['LUXEMBOURG', 6.1, 49.78, 'country', 2],
  ['ANDORRE', 1.55, 42.55, 'country', 2],
  ['MONACO', 7.42, 43.75, 'country', 2],
];

/** Departments along each border. The two outlines come from different sources, so it cannot be computed. */
const BORDERS = {
  Allemagne: ['57', '67', '68'],
  Andorre: ['09', '66'],
  Belgique: ['02', '08', '54', '55', '59'],
  Espagne: ['09', '31', '64', '65', '66'],
  Italie: ['04', '05', '06', '73', '74'],
  Luxembourg: ['54', '57'],
  Monaco: ['06'],
  Suisse: ['01', '25', '39', '68', '74', '90'],
};

export async function buildFrance() {
  const { 'regions.json': regions } = await run([
    `-i ${DEPARTMENTS}`,
    "-filter \"code.indexOf('97') != 0\"", // without the overseas departments
    '-each "name = nom"',
    project(projection),
    simplify(8, 6e6),
    '-o format=geojson regions.json',
  ]);
  const countries = await countriesAround({
    projection,
    frame,
    near: grow(home, 0.15),
    degrees,
    detail: { near: 2000, far: 8000, nearIslands: 6e6, farIslands: 300e6 },
  });
  const [underlay, context] = splitByCode(countries, ['FR']);
  const layers = {
    graticule: await graticule({ projection, frame, interval: 2, tolerance: 700 }),
    context,
    underlay,
    waterUnder: await lakesAround({ projection, frame, degrees, percent: 9, minArea: 20e6 }),
    regions,
  };

  const neighbors = computeNeighbors(regions);
  const outsideNeighborsOf = (code) => Object.keys(BORDERS).filter((country) => BORDERS[country].includes(code));

  const annotations = await placeNames(NAMES, projection);
  const map = await draw({ frame, home, layers: { ...layers, annotations } });
  await writeMap('france', renderMap('france', map, { neighbors, outsideNeighborsOf }));

  const thumbnail = await draw({ frame: home, layers, width: 600, precision: 0.5, simplify: 12, clip: true });
  await writeThumbnail('france', renderThumbnail('france', thumbnail, { neighbors }));
}

// Geometry: reading the sources, projecting, cutting, simplifying. All the hard work is done by mapshaper
// (https://github.com/mbloch/mapshaper), driven by its command line syntax.
//
// Between two steps, a layer is GeoJSON text. A box is [west, south, east, north], in metres of the projection.
import mapshaper from 'mapshaper';
import { COUNTRIES, LAKES } from './paths.mjs';

/**
 * Runs mapshaper commands.
 * @param {string[]} commands
 * @param {Record<string, string>} [inputs] files given by name, instead of being read from disk
 * @returns {Promise<Record<string, string>>} content of each output file
 */
export async function run(commands, inputs) {
  const files = Object.entries(await mapshaper.applyCommands(commands.join(' '), inputs));
  return Object.fromEntries(files.map(([name, content]) => [name, Buffer.from(content).toString('utf8')]));
}

/* ------------------------------------------------------------------ Commands */
export const project = (projection) => `-proj ${JSON.stringify(projection)}`;

export const cut = (box) => `-clip bbox=${box.join(',')}`;

/**
 * Keeps a share of the points, in percent (weighted Visvalingam), and drops the islands smaller than `minIsland` m².
 * Each source is simplified in its own run: several -simplify on the same dataset would add up.
 */
export const simplify = (percent, minIsland = 0) => [
  `-simplify ${percent}% weighted keep-shapes`,
  minIsland ? `-filter-islands min-area=${minIsland} remove-empty` : '',
].join(' ');

/* ------------------------------------------------------------------ Boxes and points */
/** A box larger on every side, by a share of its size. */
export function grow([west, south, east, north], share) {
  const dx = (east - west) * share;
  const dy = (north - south) * share;
  return [west - dx, south - dy, east + dx, north + dy];
}

const collection = (features) => JSON.stringify({ type: 'FeatureCollection', features });

export function boxToGeoJSON([west, south, east, north], properties = {}) {
  const ring = [[west, south], [east, south], [east, north], [west, north], [west, south]];
  return collection([{ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } }]);
}

/** Every point of a shape, made of one polygon or several. */
export function pointsOf({ type, coordinates }) {
  const polygons = type === 'Polygon' ? [coordinates] : coordinates;
  return polygons.flat(2);
}

/** Splits a layer in two: the shapes whose code is in the list, and the others. */
export function splitByCode(layer, codes) {
  const { features } = JSON.parse(layer);
  const isListed = ({ properties }) => codes.includes(properties.code);
  return [
    collection(features.filter(isListed)),
    collection(features.filter((feature) => !isListed(feature))),
  ];
}

/* ------------------------------------------------------------------ Layers shared by the maps */
/**
 * Countries of Natural Earth, with their `code` and their French `name`. They fill the screen around the map, so they
 * are drawn in full detail near the country and with coarse lines far from it: the page stays light.
 * @param {object} options
 * @param {string} options.projection
 * @param {number[]} options.degrees what to read, as a box of longitudes and latitudes
 * @param {number[]} options.frame what is drawn
 * @param {number[]} options.near where the full detail stops
 * @param {{ near: number, far: number, nearIslands: number, farIslands: number }} options.detail distance between two
 *   points of a line, in metres, and area of the smallest islands kept, in m²
 */
export async function countriesAround({ projection, degrees, frame, near, detail }) {
  const { 'countries.json': countries } = await run([
    `-i ${COUNTRIES} name=countries`,
    cut(degrees),
    // Åland (ALD) goes with Finland; Natural Earth writes -99 for the countries without an ISO code.
    "-each \"code = ADM0_A3 == 'ALD' ? 'FI' : (ISO_A2_EH == '-99' ? ADM0_A3 : ISO_A2_EH); name = NAME_FR\"",
    '-dissolve code copy-fields=name',
    project(projection),
    cut(frame),
    '-o format=geojson countries.json',
  ]);
  // The two parts of each country share their arcs, so they join without a seam.
  const { 'result.json': result } = await run([
    '-i countries.json near.json combine-files',
    '-union target=countries,near name=mosaic',
    '-filter target=mosaic "code != null"',
    `-simplify variable interval="near == 1 ? ${detail.near} : ${detail.far}" keep-shapes`,
    '-filter target=mosaic "near == 1" + name=close',
    '-filter target=mosaic "near != 1" + name=distant',
    `-filter-islands target=close min-area=${detail.nearIslands} remove-empty`,
    `-filter-islands target=distant min-area=${detail.farIslands} remove-empty`,
    '-merge-layers target=close,distant name=all',
    '-dissolve target=all code copy-fields=name',
    '-o target=all format=geojson result.json',
  ], { 'countries.json': countries, 'near.json': boxToGeoJSON(near, { near: 1 }) });
  return result;
}

/** Lakes of Natural Earth; `minArea` in m². */
export async function lakesAround({ projection, degrees, frame, percent, minArea }) {
  const { 'lakes.json': lakes } = await run([
    `-i ${LAKES}`,
    cut(degrees),
    project(projection),
    cut(frame),
    simplify(percent),
    `-filter "this.area > ${minArea}"`,
    '-o format=geojson lakes.json',
  ]);
  return lakes;
}

/** Meridians and parallels, every `interval` degrees; `tolerance` is the largest error of a line, in metres. */
export async function graticule({ projection, frame, interval, tolerance }) {
  const { 'graticule.json': lines } = await run([
    `-graticule interval=${interval}`,
    project(projection),
    cut(frame),
    `-simplify dp interval=${tolerance}`,
    '-o format=geojson graticule.json',
  ]);
  return lines;
}

/**
 * Names written on the map (seas, lakes, neighbouring countries).
 * @param {[string, number, number, 'sea' | 'lake' | 'country', 1 | 2 | 3][]} names text, longitude, latitude, kind, rank;
 *   rank 1 is always shown, 2 and 3 once zoomed in
 */
export async function placeNames(names, projection) {
  const points = names.map(([text, longitude, latitude, kind, rank]) => ({
    type: 'Feature',
    properties: { text, kind, rank },
    geometry: { type: 'Point', coordinates: [longitude, latitude] },
  }));
  const { 'names.json': projected } = await run(
    ['-i points.json', project(projection), '-o format=geojson names.json'],
    { 'points.json': collection(points) },
  );
  return projected;
}

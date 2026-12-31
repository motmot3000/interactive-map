// World, Equal Earth projection: only the thumbnail of the home page for now, the map is to come.
import { draw } from '../lib/drawing.mjs';
import { graticule, pointsOf, project, run, simplify } from '../lib/geometry.mjs';
import { writeThumbnail } from '../lib/output.mjs';
import { COUNTRIES } from '../lib/paths.mjs';
import { renderThumbnail } from '../lib/render.mjs';

const projection = '+proj=eqearth +lon_0=0 +datum=WGS84 +units=m +no_defs';
const MARGIN = 250000; // metres, on the left and on the right

/** A box around the countries, 4:3 like the other thumbnails: sea is added at the top and at the bottom. */
function frameAround(countries) {
  const points = JSON.parse(countries).features.flatMap(({ geometry }) => pointsOf(geometry));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const west = Math.min(...xs) - MARGIN;
  const east = Math.max(...xs) + MARGIN;
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
  const halfHeight = (east - west) * 0.375;
  return [west, middle - halfHeight, east, middle + halfHeight];
}

export async function buildWorld() {
  const { 'regions.json': regions } = await run([
    `-i ${COUNTRIES}`,
    "-filter \"CONTINENT != 'Antarctica'\"",
    '-each "code = ADM0_A3"',
    project(projection),
    simplify(0.45, 6e9),
    '-o format=geojson regions.json',
  ]);
  const frame = frameAround(regions);
  const layers = { graticule: await graticule({ projection, frame, interval: 30, tolerance: 50000 }), regions };
  const thumbnail = await draw({ frame, layers, width: 600, precision: 0.5 });
  await writeThumbnail('monde', renderThumbnail('monde', thumbnail));
}

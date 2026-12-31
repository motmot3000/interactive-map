// Builds the maps of the site from open data: the SVG of each page, and the thumbnails of the home page.
//
//   npm install && npm run sources       once: installs the tools, downloads and checks the source data
//   npm run build                        every map
//   node build.mjs europe                only one
//
// maps/ has one file per map, with its settings: projection, frame, names of the seas... lib/ has the steps they share:
//   geometry.mjs    reads the sources, projects, cuts and simplifies, with mapshaper
//   neighbors.mjs   finds the neighbours and gives a tint to every region
//   drawing.mjs     turns the layers into SVG paths
//   render.mjs      writes the SVG
//   output.mjs      puts it in the site
//
// Sources: Natural Earth 1:10m (public domain, French point of view), swiss-maps (FSO/swisstopo, generalised boundaries
// 2026), france-geojson (IGN Admin Express COG, Licence Ouverte).
import { buildEurope } from './maps/europe.mjs';
import { buildFrance } from './maps/france.mjs';
import { buildWorld } from './maps/monde.mjs';
import { buildSwitzerland } from './maps/suisse.mjs';

const BUILDS = { europe: buildEurope, france: buildFrance, suisse: buildSwitzerland, monde: buildWorld };

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !BUILDS[id]);
if (unknown.length) throw new Error(`Unknown map: ${unknown.join(', ')}. Maps: ${Object.keys(BUILDS).join(', ')}`);

for (const id of wanted.length ? wanted : Object.keys(BUILDS)) await BUILDS[id]();

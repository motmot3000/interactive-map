// Writes the SVG: the map of a page, and its thumbnail on the home page.
//
// What the page expects from the SVG of a map (read by assets/js/map/map-view.js):
//   svg       data-width, data-height   size of the drawing, in its own units
//             data-home                 "x y width height" of the country, framed at the start
//             data-km                   km per unit, for the scale bar
//   .region   data-code                 key of the region in data.js
//             data-tint                 pastel of the political atlas, 0 to 4
//             data-lx, data-ly          where the name goes
//             data-neighbors            codes of the neighbours, separated by spaces
//             data-neighbors-ctx        names of the neighbours outside the map, separated by |
//   .ctx      data-name                 neighbouring country
//   script.map-annotations              names of seas, lakes and neighbours: [{ text, kind, rank, x, y }]
import { round } from './drawing.mjs';
import { TINTS, tintRegions } from './neighbors.mjs';

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** An element without content. Attributes without a value are left out. */
function tag(name, attributes) {
  const written = Object.entries(attributes)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => ` ${key}="${escape(value)}"`);
  return `<${name}${written.join('')}/>`;
}

/** The lines of a group, or nothing when it is empty. */
const group = (className, elements) => (elements.length ? [`<g class="${className}">`, ...elements, '</g>'] : []);

/** One path per shape. */
const paths = (className, shapes) => shapes.map(({ d }) => tag('path', { class: className, d }));

/** One path per shape, with its name: the page shows it beside the mouse. */
const namedPaths = (className, shapes) => shapes.map((shape) => (
  tag('path', { class: className, 'data-name': shape['data-name'], d: shape.d })
));

/** All the lines of a layer in a single path. */
const joinedPath = (className, shapes) => tag('path', { class: className, d: shapes.map(({ d }) => d).join('') });

/** Hatching and dots of the corrected map. */
const PATTERNS = '<defs>'
  + '<pattern id="hatch-map" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
  + '<rect class="pattern-bg" width="7" height="7"/><rect class="pattern-ink" width="2.6" height="7"/></pattern>'
  + '<pattern id="dots-map" width="6" height="6" patternUnits="userSpaceOnUse">'
  + '<rect class="pattern-bg" width="6" height="6"/><circle class="pattern-ink" cx="3" cy="3" r="1.15"/></pattern>'
  + '</defs>';

/**
 * The map of a page.
 * @param {string} id folder of the map
 * @param {object} drawing see drawing.mjs. Layers, bottom to top: graticule, context (neighbouring countries), underlay
 *   (the country in one piece, which fills the hairline gaps under the regions), waterUnder (lakes under the regions),
 *   regions, lakes
 * @param {object} options
 * @param {Record<string, string[]>} options.neighbors codes of the neighbours of each region
 * @param {(code: string) => string[]} options.outsideNeighborsOf names of the neighbours that are not on the map
 * @param {boolean} [options.landlocked] no sea around: the gaps are painted like the neighbouring countries
 */
export function renderMap(id, drawing, { neighbors, outsideNeighborsOf, landlocked = false }) {
  const { width, height, home, kmPerUnit } = drawing;
  const {
    graticule, context, underlay = [], waterUnder = [], regions, lakes = [], labels, annotations,
  } = drawing.layers;
  const codes = regions.map((region) => region.id);
  const tints = tintRegions(codes, neighbors);
  const labelOf = Object.fromEntries(labels.map((label) => [label.id, label]));

  const regionTag = ({ id: code, d }) => tag('path', {
    class: 'region',
    id: `r-${code}`,
    'data-code': code,
    'data-tint': tints[code],
    'data-lx': round(labelOf[code].cx),
    'data-ly': round(labelOf[code].cy),
    'data-neighbors': (neighbors[code] || []).filter((other) => codes.includes(other)).sort().join(' '),
    'data-neighbors-ctx': outsideNeighborsOf(code).sort((a, b) => a.localeCompare(b, 'fr')).join('|'),
    d,
  });

  const names = annotations.map((point) => ({
    text: point['data-text'],
    kind: point['data-kind'],
    rank: Number(point['data-rank']),
    x: round(point.cx),
    y: round(point.cy),
  }));

  return [
    `<svg class="map-svg" xmlns="http://www.w3.org/2000/svg" data-map="${id}"`
      + ` data-width="${width}" data-height="${height}" data-home="${home.join(' ')}" data-km="${kmPerUnit}"`
      + ' aria-hidden="true" focusable="false">',
    PATTERNS,
    `<g class="map-camera"><g class="map-content" id="map-content-${id}">`,
    tag('rect', { class: 'map-sea', x: 0, y: 0, width, height }),
    joinedPath('graticule', graticule),
    ...group('map-context', namedPaths('ctx', context)),
    ...group('map-underlay', paths(landlocked ? 'ctx-under' : 'land-underlay', underlay)),
    ...group('map-water', paths('lake lake--context', waterUnder)),
    ...group('map-regions', regions.map(regionTag)),
    ...group('map-lakes', namedPaths('lake', lakes)),
    '</g></g>',
    '</svg>',
    `<script type="application/json" class="map-annotations">${JSON.stringify(names)}</script>`,
  ].join('\n');
}

/** Styles of a thumbnail: s sea, g graticule, c neighbouring countries, u underlay, r regions, t0 to t4 tints, l lakes. */
const THUMBNAIL_CSS = '.s{fill:#a9d4ea}.s--land{fill:#efe5cd}.g{fill:none;stroke:#fff;stroke-opacity:.55;stroke-width:.7}'
  + '.c{fill:#efe5cd;stroke:#d8c39b;stroke-width:.6}.u{fill:#f8f0dc}.uc{fill:#efe5cd}'
  + '.r{fill:#f8f0dc;stroke:#fff;stroke-width:.8;stroke-linejoin:round}'
  + TINTS.map((colour, i) => `.t${i}{fill:${colour}}`).join('')
  + '.l{fill:#a9d4ea;stroke:#7fb3d0;stroke-width:.4}';

/**
 * The thumbnail of a map: a standalone file, styles included.
 * @param {object} [options] `neighbors` to tint the regions, `landlocked` as for the map
 */
export function renderThumbnail(id, { width, height, layers }, { neighbors, landlocked = false } = {}) {
  const { graticule, context = [], underlay = [], waterUnder = [], regions, lakes = [] } = layers;
  const tints = neighbors && tintRegions(regions.map((region) => region.id), neighbors);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" class="plate-svg" data-plate="${id}" viewBox="0 0 ${width} ${height}"`
      + ` role="img" aria-label="Carte : ${id}">`,
    `<style>${THUMBNAIL_CSS}</style>`,
    tag('rect', { class: landlocked ? 's s--land' : 's', width, height }),
    joinedPath('g', graticule),
    ...paths('c', context),
    ...paths(landlocked ? 'uc' : 'u', underlay),
    ...paths('l', waterUnder),
    ...regions.map((region) => tag('path', { class: tints ? `r t${tints[region.id]}` : 'r', d: region.d })),
    ...paths('l', lakes),
    '</svg>',
  ].join('');
}

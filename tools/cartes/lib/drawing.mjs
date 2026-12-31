// From GeoJSON layers to a drawing: { width, height, home, kmPerUnit, layers }, where each layer is a list of shapes
// ({ id, d } for a path, { id, cx, cy } for a point) in the units of the drawing.
import { boxToGeoJSON, run, simplify as simplifyCommand } from './geometry.mjs';

/** One decimal is enough for the positions. */
export const round = (value) => Math.round(Number(value) * 10) / 10;

/**
 * Draws layers.
 * @param {object} options
 * @param {number[]} options.frame box to draw. For a map it is much larger than the country: no screen shows its edge
 * @param {number[]} [options.home] box of the country, framed at the start
 * @param {Record<string, string>} options.layers GeoJSON by name. `regions` also gives the layer `labels`: one point per
 *   region, well inside the shape, where its name goes. With `annotations` (see placeNames), the drawing keeps the names
 * @param {number} [options.width] width of `home` in the drawing: the precision does not depend on the frame
 * @param {number} [options.precision] smallest step between two coordinates
 * @param {number} [options.simplify] share of the points to keep, in percent
 * @param {boolean} [options.clip] cut the shapes that stick out of the frame
 */
export async function draw({ frame, home = frame, layers, width = 1000, precision = 0.1, simplify, clip = false }) {
  const inputs = { frame: boxToGeoJSON(frame), ...layers };
  const names = Object.keys(inputs);
  const shapes = Object.keys(layers).filter((name) => name !== 'annotations');
  const points = layers.annotations ? 'labels,annotations' : 'labels';
  const [west, south, east, north] = frame;
  const fullWidth = Math.round(width * (east - west) / (home[2] - home[0]));

  const { 'drawing.svg': svg } = await run([
    `-i ${names.map((name) => `${name}.json`).join(' ')} combine-files`,
    ...(clip ? shapes.map((name) => `-clip target=${name} frame`) : []),
    simplify ? simplifyCommand(simplify) : '',
    '-points target=regions inner + name=labels',
    `-style target=${points} r=1`, // a point without a size is not written
    `-o target=${names.join(',')},labels format=svg width=${fullWidth} margin=0 fit-extent=frame`,
    `precision=${precision} id-field=code ${layers.annotations ? 'svg-data=name,text,kind,rank' : ''} drawing.svg`,
  ], Object.fromEntries(Object.entries(inputs).map(([name, layer]) => [`${name}.json`, layer])));

  const drawing = readSvg(svg);
  for (const shape of Object.values(drawing.layers).flat()) {
    if (shape.d) shape.d = compactPath(shape.d, precision);
  }
  const scaleX = drawing.width / (east - west);
  const scaleY = drawing.height / (north - south);
  return {
    ...drawing,
    home: [
      (home[0] - west) * scaleX,
      (north - home[3]) * scaleY,
      (home[2] - home[0]) * scaleX,
      (home[3] - home[1]) * scaleY,
    ].map(round),
    kmPerUnit: Math.round((east - west) / 1000 / drawing.width * 1e5) / 1e5,
  };
}

/* ------------------------------------------------------------------ Reading what mapshaper writes */
/** mapshaper writes "Mer d&apos;Irlande": names are read back as plain text, or they would be escaped twice. */
const ENTITIES = { apos: "'", quot: '"', lt: '<', gt: '>', amp: '&' };
const unescape = (text) => text.replace(/&(apos|quot|lt|gt|amp);/g, (_, entity) => ENTITIES[entity]);

const readAttributes = (text) => Object.fromEntries(
  [...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, unescape(value)]),
);

function readSvg(svg) {
  const [, , width, height] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const layers = {};
  for (const [, name, content] of svg.matchAll(/<g id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g)) {
    const shapes = [...content.matchAll(/<(?:path|circle)\s([^>]*?)\/>/g)];
    layers[name] = shapes.map(([, attributes]) => readAttributes(attributes));
  }
  return { width, height, layers };
}

/* ------------------------------------------------------------------ Making the paths shorter */
/**
 * Rewrites a path ("M x y x y ... Z", absolute) in relative coordinates, without useless spaces.
 * The differences are computed on integers, in steps of the precision: they stay exact, so shared borders still match.
 */
function compactPath(path, precision) {
  if (/[^MLZe\d\s.+-]/.test(path)) throw new Error(`Unexpected command in a path: ${path.slice(0, 80)}`);
  const decimals = precision >= 1 ? 0 : Math.ceil(-Math.log10(precision) - 1e-9);
  const steps = 10 ** decimals;

  /** 50 steps of 0.01 are written ".5". */
  const write = (value) => {
    let text = (value / steps).toFixed(decimals);
    if (decimals) text = text.replace(/\.?0+$/, '');
    text = text.replace(/^(-?)0\./, '$1.');
    return text === '-0' ? '0' : text;
  };

  return path.match(/M[^M]+/g).map((line) => {
    const values = line.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g).map((value) => Math.round(Number(value) * steps));
    const moves = values.slice(2).map((value, i) => write(value - values[i])); // from the previous x, or the previous y
    const start = joinNumbers(values.slice(0, 2).map(write));
    return `M${start}${moves.length ? `l${joinNumbers(moves)}` : ''}${line.includes('Z') ? 'z' : ''}`;
  }).join('');
}

/** SVG needs no space before a minus sign, nor between ".5" and ".5". */
function joinNumbers(numbers) {
  return numbers.map((number, i) => {
    const needsSpace = i > 0 && number[0] !== '-' && !(number[0] === '.' && numbers[i - 1].includes('.'));
    return (needsSpace ? ' ' : '') + number;
  }).join('');
}

// Who touches whom, and the colours that follow from it.
import { pointsOf } from './geometry.mjs';

/** Political atlas: five pastel tints. Same values as --tint-0 to --tint-4 in assets/css/base.css. */
export const TINTS = ['#f3d27f', '#f2a98d', '#a9d38f', '#c6b3e3', '#ecb6d1'];

/** Every pair of a list, as "A|B" in alphabetical order. */
const pairsOf = (codes) => codes.flatMap((a, i) => codes.slice(i + 1).map((b) => [a, b].sort().join('|')));

/**
 * Neighbours: two shapes that share at least two points, once simplified. One shared point is only a corner.
 * @param {...string} layers GeoJSON whose shapes have a `code`
 * @returns {Record<string, string[]>} codes of the neighbours of each shape
 */
export function computeNeighbors(...layers) {
  const owners = new Map(); // point -> codes of the shapes that go through it
  for (const layer of layers) {
    for (const { properties, geometry } of JSON.parse(layer).features) {
      if (!geometry) continue;
      for (const [x, y] of pointsOf(geometry)) {
        const point = `${Math.round(x)}:${Math.round(y)}`;
        if (!owners.has(point)) owners.set(point, new Set());
        owners.get(point).add(properties.code);
      }
    }
  }

  const sharedPoints = new Map(); // pair -> number of points
  for (const codes of owners.values()) {
    pairsOf([...codes]).forEach((pair) => sharedPoints.set(pair, (sharedPoints.get(pair) || 0) + 1));
  }

  const neighbors = {};
  for (const [pair, count] of sharedPoints) {
    if (count < 2) continue;
    const [a, b] = pair.split('|');
    (neighbors[a] ||= []).push(b);
    (neighbors[b] ||= []).push(a);
  }
  return neighbors;
}

/**
 * Gives a tint to every region, so that two neighbours never look alike and every tint is used about as often.
 * @returns {Record<string, number>} index in TINTS
 */
export function tintRegions(codes, neighbors) {
  const neighborsOf = (code) => (neighbors[code] || []).filter((other) => codes.includes(other));
  // The regions with the most neighbours choose first: they have the least choice.
  const order = [...codes].sort((a, b) => neighborsOf(b).length - neighborsOf(a).length || a.localeCompare(b));
  const all = TINTS.map((_, index) => index);
  const uses = TINTS.map(() => 0);
  const tints = {};
  for (const code of order) {
    const taken = neighborsOf(code).map((other) => tints[other]);
    const free = all.filter((tint) => !taken.includes(tint));
    const [leastUsed] = (free.length ? free : all).toSorted((a, b) => uses[a] - uses[b] || a - b);
    tints[code] = leastUsed;
    uses[leastUsed] += 1;
  }
  return tints;
}

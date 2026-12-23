import { isAssetId } from '../catalog.ts';
import type { ScatterPack } from './types.ts';

export class ScatterPackError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid scatter pack:\n  - ${issues.join('\n  - ')}`);
    this.name = 'ScatterPackError';
    this.issues = issues;
  }
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const PACK_KEYS = ['id', 'label', 'biomes', 'elevationUnit', 'layers'];
const LAYER_KEYS = [
  'id', 'asset', 'spacing', 'density', 'slope', 'elevation', 'falloff', 'biomes', 'water', 'cluster', 'near',
  'avoid', 'scale', 'align', 'tilt', 'sink', 'faceDownhill', 'tint', 'maxCount',
];

/** Check untrusted JSON and report every problem at once, with its path. */
export function parseScatterPack(input: unknown): ScatterPack {
  const issues: string[] = [];
  const fail = (path: string, message: string): void => void issues.push(`${path}: ${message}`);
  const keys = (o: Json, allowed: string[], path: string): void => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`${path}.${k}`, 'unknown property');
  };
  const text = (v: unknown, path: string): void => {
    if (typeof v !== 'string' || v.trim() === '') fail(path, 'must be a non-empty string');
  };
  const number = (v: unknown, path: string, min: number, max: number, optional = false): void => {
    if (v === undefined && optional) return;
    if (!isNumber(v) || v < min || v > max) fail(path, `must be a number from ${min} to ${max}`);
  };
  const range = (v: unknown, path: string, min: number, max: number, optional = false): void => {
    if (v === undefined && optional) return;
    if (!Array.isArray(v) || v.length !== 2 || !v.every(isNumber)) fail(path, 'must be [min, max]');
    else if (v[0] > v[1]) fail(path, 'min is greater than max');
    else if (v[0] < min || v[1] > max) fail(path, `must stay within ${min} to ${max}`);
  };
  const strings = (v: unknown, path: string, optional = false): void => {
    if (v === undefined && optional) return;
    if (!Array.isArray(v) || v.length === 0) fail(path, 'must be a non-empty array of strings');
    else v.forEach((s, i) => text(s, `${path}[${i}]`));
  };

  if (!isObject(input)) throw new ScatterPackError(['pack: must be an object']);
  keys(input, PACK_KEYS, 'pack');
  text(input.id, 'pack.id');
  text(input.label, 'pack.label');
  strings(input.biomes, 'pack.biomes');
  if (input.elevationUnit !== 'normalized' && input.elevationUnit !== 'meters') {
    fail('pack.elevationUnit', 'must be "normalized" or "meters"');
  }
  const earlier = new Set<string>();
  if (!Array.isArray(input.layers) || input.layers.length === 0) fail('pack.layers', 'must be a non-empty array');
  else {
    input.layers.forEach((layer: unknown, i) => {
      const at = `layers[${i}]`;
      if (!isObject(layer)) return fail(at, 'must be an object');
      keys(layer, LAYER_KEYS, at);
      text(layer.id, `${at}.id`);
      if (earlier.has(String(layer.id))) fail(`${at}.id`, `duplicate layer id "${String(layer.id)}"`);
      if (!isAssetId(layer.asset)) fail(`${at}.asset`, `unknown asset "${String(layer.asset)}"`);
      number(layer.spacing, `${at}.spacing`, 0.1, 10000);
      number(layer.density, `${at}.density`, 0, 1);
      range(layer.slope, `${at}.slope`, 0, 90);
      range(layer.elevation, `${at}.elevation`, -100000, 100000);
      number(layer.falloff, `${at}.falloff`, 0, 0.5, true);
      strings(layer.biomes, `${at}.biomes`, true);
      range(layer.scale, `${at}.scale`, 0.01, 100, true);
      number(layer.align, `${at}.align`, 0, 1, true);
      number(layer.tilt, `${at}.tilt`, 0, 90, true);
      number(layer.sink, `${at}.sink`, -10, 10, true);
      number(layer.maxCount, `${at}.maxCount`, 1, 1000000, true);
      if (layer.faceDownhill !== undefined && typeof layer.faceDownhill !== 'boolean') fail(`${at}.faceDownhill`, 'must be true or false');
      if (layer.tint !== undefined && !(Array.isArray(layer.tint) && layer.tint.length === 2 && layer.tint.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)))) {
        fail(`${at}.tint`, 'must be two "#rrggbb" colours');
      }
      if (layer.water !== undefined) {
        if (!isObject(layer.water)) fail(`${at}.water`, 'must be an object');
        else {
          keys(layer.water, ['height', 'distance'], `${at}.water`);
          number(layer.water.height, `${at}.water.height`, -1000, 1000, true);
          number(layer.water.distance, `${at}.water.distance`, 0, 1000, true);
        }
      }
      if (layer.cluster !== undefined) {
        if (!isObject(layer.cluster)) fail(`${at}.cluster`, 'must be an object');
        else {
          keys(layer.cluster, ['size', 'coverage', 'strength', 'key'], `${at}.cluster`);
          number(layer.cluster.size, `${at}.cluster.size`, 0.5, 10000);
          number(layer.cluster.coverage, `${at}.cluster.coverage`, 0, 1);
          number(layer.cluster.strength, `${at}.cluster.strength`, 0, 1);
          if (layer.cluster.key !== undefined) text(layer.cluster.key, `${at}.cluster.key`);
        }
      }
      for (const rule of ['near', 'avoid'] as const) {
        const r = layer[rule];
        if (r === undefined) continue;
        if (!isObject(r)) {
          fail(`${at}.${rule}`, 'must be an object');
          continue;
        }
        keys(r, ['layers', 'distance'], `${at}.${rule}`);
        number(r.distance, `${at}.${rule}.distance`, 0, 1000);
        strings(r.layers, `${at}.${rule}.layers`);
        if (Array.isArray(r.layers)) {
          for (const id of r.layers) if (!earlier.has(String(id))) fail(`${at}.${rule}.layers`, `"${String(id)}" is not an earlier layer`);
        }
      }
      earlier.add(String(layer.id));
    });
  }
  if (issues.length > 0) throw new ScatterPackError(issues);
  return input as unknown as ScatterPack;
}

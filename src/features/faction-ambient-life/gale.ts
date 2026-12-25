// Gale's own: long ribbons that show the wind on the parapets, and high cloud that crosses with it. One draw call each.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { airMaterial, card, pool, type Air, type Pool } from './air.ts'
import { CLOUD, STREAMER } from './looks.ts'
import { within, type Spot } from './places.ts'

/** Pieces along a ribbon. */
const STEPS = 16

/** Ribbon and pole in one shape. x: 0..1 along the ribbon or up the pole, y: -1..1 across, z: 0 ribbon, 1 and 2 the
 *  pole's two crossed boards. */
export function streamerShape(steps = STEPS): THREE.BufferGeometry {
  const at: number[] = []
  const index: number[] = []
  const strip = (n: number, part: number): void => {
    const from = at.length / 3
    for (let i = 0; i <= n; i++) at.push(i / n, -1, part, i / n, 1, part)
    for (let i = 0; i < n; i++) {
      const k = from + i * 2
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  strip(steps, 0)
  strip(1, 1)
  strip(1, 2)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setIndex(index)
  return g
}

export function makeStreamers(spots: readonly Spot[], air: Air, pace: number, seed: number): Pool {
  const rnd = makeRng(seed + 859)
  const colors = STREAMER.colors.map((c) => new THREE.Color(c))
  const m = airMaterial('ambient-streamers', air, pace, {}, /* glsl */ `
    attribute vec4 aFoot; // the pole's foot, and the ribbon's length
    attribute vec4 aLook; // colour, phase
    varying vec4 vColor;  // and how far it is turned to the light
    void main() {
      float t = uTime * uPace;
      float s = position.x;
      vec3 p = aFoot.xyz;
      vec3 along = vec3(uWindDir.x, 0.0, uWindDir.y);
      vec3 across = vec3(along.z, 0.0, -along.x);
      if (position.z > 0.5) {
        p.y += s * ${STREAMER.pole.toFixed(2)};
        p += (position.z > 1.5 ? along : across) * position.y * mix(0.045, 0.025, s);
        vColor = vec4(vec3(0.16, 0.11, 0.07), 0.8);
      } else {
        // waves run out along it and grow; between two gusts it sinks a little
        float gust = 0.5 + 0.5 * sin(t * 0.37 + aLook.w * 0.6) * sin(t * 0.83 + aLook.w);
        float run = s * 9.0 - t * (4.2 + uWind) + aLook.w;
        float grow = s * (0.35 + 0.65 * s);
        float swing = sin(run) + 0.45 * sin(run * 1.9 + 1.3);
        p.y += ${(STREAMER.pole - 0.12).toFixed(2)};
        p += along * s * aFoot.w * mix(0.86, 0.97, gust);
        p += across * swing * grow * 0.42;
        p.y += sin(run * 0.8 + 2.0) * grow * 0.3 - s * s * aFoot.w * mix(0.3, 0.04, gust);
        // the cloth stands on edge, rolls over toward its end and runs out narrow
        float roll = sin(run * 0.6) * 1.1 * s;
        vec3 wide = vec3(0.0, cos(roll), 0.0) + across * sin(roll);
        p += wide * position.y * ${STREAMER.width.toFixed(2)} * (1.0 - 0.72 * s);
        vColor = vec4(aLook.rgb, 0.72 + 0.28 * cos(run));
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vClear = clearAt(mv);
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */ `
    varying vec4 vColor;
    void main() {
      paint(mix(uFog, vColor.rgb * (uSky * 0.42 + uSunCol * 0.2) * vColor.a, vClear), 1.0, 0.0);
    }`, true)
  return pool('ambient-streamers', streamerShape(), {
    aFoot: [spots.flatMap((p) => [p.x, p.y, p.z, within(rnd, STREAMER.length)]), 4],
    aLook: [spots.flatMap((_, i) => [...colors[i % colors.length].toArray(), rnd() * 6.283]), 4],
  }, m, 0)
}

export function makeClouds(count: number, air: Air, pace: number, seed: number): Pool {
  const rnd = makeRng(seed + 863)
  // strewn evenly, so that some are always over the horizon: along the wind one after another, across it in turn
  const sheets = Array.from({ length: count }, (_, i) => ({
    along: ((i + rnd() * 0.7) / count) * CLOUD.span, across: (((i * 0.618) % 1) - 0.5) * CLOUD.span * 0.8,
    y: within(rnd, CLOUD.y), long: within(rnd, CLOUD.long), wide: within(rnd, CLOUD.wide), salt: rnd(),
  }))
  const half = CLOUD.span / 2
  const m = airMaterial('ambient-clouds', air, pace, {}, /* glsl */ `
    attribute vec4 aPlace; // along the wind, across it, height, its own number
    attribute vec2 aSize;
    varying vec3 vP;
    varying float vFade;
    void main() {
      float x = mod(aPlace.x + uTime * uPace * ${CLOUD.speed.toFixed(1)} * (0.7 + 0.6 * aPlace.w), ${CLOUD.span.toFixed(1)}) - ${half.toFixed(1)};
      vec2 along = uWindDir;
      vec2 across = vec2(along.y, -along.x);
      vec2 at = along * (x + position.x * aSize.x) + across * (aPlace.y + position.y * aSize.y);
      vec4 mv = modelViewMatrix * vec4(at.x, aPlace.z, at.y, 1.0);
      // it forms and wears away out over the land, never at an edge
      vFade = smoothstep(${half.toFixed(1)}, ${(half * 0.72).toFixed(1)}, abs(x));
      vClear = 1.0;
      vP = vec3(position.xy, aPlace.w);
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */ `
    uniform sampler2D uNoise;
    varying vec3 vP;
    varying float vFade;
    void main() {
      float r = dot(vP.xy, vP.xy);
      // drawn out along the wind, torn at the edges
      vec2 uv = vec2(vP.x * 0.22, vP.y * 0.4) + vP.z * vec2(5.3, 3.1);
      float n = texture2D(uNoise, uv + vec2(uTime * uPace * 0.0016, 0.0)).r;
      float f = texture2D(uNoise, uv * vec2(1.7, 3.6)).g;
      float body = 1.0 - r + (n - 0.5) * 1.7 + (f - 0.5) * 0.8;
      float a = smoothstep(0.25, 1.35, body) * smoothstep(1.0, 0.55, r) * vFade * 0.5;
      paint(uSky * 0.55 + uSunCol * (0.16 + 0.1 * f), a, 0.0);
    }`)
  return pool('ambient-clouds', card(), {
    aPlace: [sheets.flatMap((s) => [s.along, s.across, s.y, s.salt]), 4],
    aSize: [sheets.flatMap((s) => [s.long / 2, s.wide / 2]), 2],
  }, m, 1)
}

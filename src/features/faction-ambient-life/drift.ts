// What rises, blows or hangs in one faction's city: one instanced card each, moved in the vertex shader.
import * as THREE from 'three'
import { airMaterial, card, pool, type Air, type Pool } from './air.ts'
import { EMBER, MOTES, SPRAY } from './looks.ts'
import type { Speck } from './places.ts'

export type DriftKind = 'ember' | 'spray' | 'mote'

const HEAD = /* glsl */ `
  attribute vec4 aHome; // where it sets out, and its kind
  attribute vec4 aSalt;
  varying vec2 vP;
  varying vec3 vLook;   // strength, kind, its own number
  // a card that faces the eye and is never thinner than about a pixel; one that has to grow for it grows paler
  void face(vec3 p, float size) {
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float shown = max(size, -mv.z * 0.0021);
    vLook.x *= sqrt(size / shown);
    mv.xy += position.xy * shown;
    vClear = clearAt(mv);
    vP = position.xy;
    gl_Position = projectionMatrix * mv;
  }
`
const TAIL = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vP;
  varying vec3 vLook;
`

const SHADERS: Readonly<Record<DriftKind, { color: string; order: number; vertex: string; fragment: string }>> = {
  // sparks on hot air: fast off the coals, then slower, wandering wider and with the wind until they are ash
  ember: {
    color: EMBER.color, order: 7,
    vertex: /* glsl */ `
    void main() {
      float t = uTime * uPace;
      float life = fract(t * (0.12 + aSalt.y * 0.08) + aSalt.x);
      float high = mix(3.4, 7.5, aSalt.z);
      vec3 p = aHome.xyz + vec3(0.0, 0.1 + high * (1.0 - pow(1.0 - life, 1.6)), 0.0);
      float a = aSalt.w * 6.283 + life * (3.0 + aSalt.y * 4.0);
      p.xz += vec2(sin(a), cos(a)) * (0.1 + life * 0.75) + uWindDir * pow(life, 1.6) * (0.8 + uWind * 2.6);
      float beat = 0.72 + 0.28 * sin(t * (7.0 + aSalt.w * 6.0) + aSalt.x * 40.0);
      vLook = vec3(smoothstep(0.0, 0.05, life) * pow(1.0 - life, 0.8) * beat, 0.0, life);
      face(p, mix(0.04, 0.085, aSalt.y));
    }`,
    fragment: /* glsl */ `
    void main() {
      float a = (1.0 - smoothstep(0.15, 1.0, length(vP))) * vLook.x;
      paint(uColor * mix(2.6, 0.9, vLook.z), min(1.0, a * 1.5) * vClear, 0.85);
    }`,
  },
  // powder snow torn off the parapets, and between it thin sheets of spray that spill over the wall and sink down its face
  spray: {
    color: SPRAY.color, order: 8,
    vertex: /* glsl */ `
    void main() {
      float t = uTime * uPace;
      bool sheet = aHome.w > 0.5;
      float life = fract(t * (sheet ? 0.055 + aSalt.y * 0.025 : 0.16 + aSalt.y * 0.1) + aSalt.x);
      // it comes in gusts that run along the wall
      float gust = 0.35 + 0.65 * smoothstep(-0.25, 0.8, sin(t * 0.5 - dot(aHome.xz, vec2(0.11, 0.07))));
      vec3 p = aHome.xyz;
      float gone = sheet ? 3.2 : 5.0 + aSalt.z * 5.0;
      p.xz += uWindDir * life * gone * (0.8 + uWind * 0.5);
      if (sheet) {
        p.y += sin(life * 3.14) * 1.3 - life * life * aHome.y * 0.55;
        vLook = vec3(sin(life * 3.14) * 0.9 * gust, 1.0, aSalt.w);
      } else {
        float a = t * (1.1 + aSalt.w) + aSalt.z * 6.283;
        p += vec3(sin(a) * 0.3, sin(life * 3.14) * 0.6 * aSalt.w - life * life * aHome.y * 0.85, cos(a * 0.8) * 0.3) * (0.3 + life);
        vLook = vec3(smoothstep(0.0, 0.08, life) * (1.0 - life * life) * gust, 0.0, aSalt.w);
      }
      p.y = max(p.y, 0.05);
      face(p, sheet ? mix(1.7, 3.0, aSalt.y) * (0.6 + life * 0.7) : mix(0.03, 0.065, aSalt.y));
      // (a sheet right before the eye would only be a white picture)
      if (sheet) vLook.x *= smoothstep(3.0, 9.0, gl_Position.w);
    }`,
    fragment: /* glsl */ `
    uniform sampler2D uNoise;
    void main() {
      float r = length(vP);
      float a = 1.0 - smoothstep(0.2, 1.0, r);
      if (vLook.y > 0.5) {
        vec2 uv = vP * vec2(0.16, 0.24) + vLook.z * 7.0;
        float n = texture2D(uNoise, uv + vec2(uTime * uPace * 0.02, 0.0)).r;
        a *= smoothstep(0.28, 0.56, n);
      }
      vec3 c = uColor * (uSky * 0.8 + uSunCol * 0.2);
      paint(mix(uFog, c, vClear), a * vLook.x, 0.0);
    }`,
  },
  // dust that hangs where the light falls in: the bundles lie along the plaza's own beams
  mote: {
    color: MOTES.color, order: 7,
    vertex: /* glsl */ `
    uniform vec3 uBeam;
    uniform float uBeamK;
    void main() {
      float t = uTime * uPace;
      float up = fract(aSalt.x + t * 0.006 * (0.6 + aSalt.y));
      float a = aSalt.z * 6.283 + t * 0.05 * (aSalt.y - 0.5);
      vec3 p = aHome.xyz + uBeam * (0.4 + up * ${MOTES.long.toFixed(1)});
      p.xz += vec2(sin(a), cos(a)) * sqrt(aSalt.w) * ${MOTES.wide.toFixed(1)};
      p += vec3(sin(t * 0.31 + aSalt.x * 40.0), sin(t * 0.23 + aSalt.y * 40.0) * 0.6, cos(t * 0.27 + aSalt.z * 40.0)) * 0.22;
      p.y = max(p.y, 0.1);
      // each turns over in the light by itself; toward the light all of them burn brighter
      float turn = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(t * (0.6 + aSalt.y) + aSalt.w * 40.0), 3.0);
      vec3 sun = normalize((viewMatrix * vec4(uBeam, 0.0)).xyz);
      vec3 eye = normalize((modelViewMatrix * vec4(p, 1.0)).xyz);
      float into = 0.55 + 1.1 * pow(max(0.0, dot(sun, eye)), 3.0);
      vLook = vec3(smoothstep(0.0, 0.12, up) * smoothstep(1.0, 0.75, up) * turn * into * min(1.0, 0.12 + uBeamK), 0.0, 0.0);
      face(p, mix(0.034, 0.068, aSalt.y));
    }`,
    fragment: /* glsl */ `
    void main() {
      float a = (1.0 - smoothstep(0.1, 1.0, length(vP))) * vLook.x;
      paint(uColor * (uSunCol * 0.6 + uSky * 0.3), min(0.9, a) * vClear, 0.6);
    }`,
  },
}

/** Called `city-motes`, as the city's own drift is: whoever thins that (the Particles setting in `faction-atmosphere`, the
 *  frame guard in `performance-guard`) thins this too. */
export function makeDrift(kind: DriftKind, specks: readonly Speck[], air: Air, pace: number): Pool {
  const { color, order, vertex, fragment } = SHADERS[kind]
  const m = airMaterial(`ambient-${kind}`, air, pace, { uColor: { value: new THREE.Color(color) } }, HEAD + vertex, TAIL + fragment)
  return pool('city-motes', card(), {
    aHome: [specks.flatMap((s) => [s.x, s.y, s.z, s.kind]), 4],
    aSalt: [specks.flatMap((s) => [...s.salt]), 4],
  }, m, order)
}

// The squad shields' surfaces: a wall of flame, a barrier of flowing water frozen through in places, a dome of
// whirling wind, and the light each throws on the ground. All shields of a faction are one instanced draw call; the
// vertex shader bends one flat grid into the wall or dome. Look them up in visuals.ts, which feeds the attributes.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'
import { rockMaterial, patchRock } from '../../../game/earth-visuals.ts'
import { MARCH } from './look.ts'

export type Surface = 'FLAME' | 'TIDE' | 'GALE' | 'GROUND'

/** Shared by every surface: the clock, and whether the finer layers are drawn (a uniform, never another program). */
export const SHARED = { uTime: { value: 0 }, uRich: { value: 1 } }

const f = (n: number): string => n.toFixed(3)

const VERT = /* glsl */ `
  attribute vec4 aPlace;  // x, y, z, yaw
  attribute vec4 aSize;   // reach, height, level, layer (on the ground: which faction)
  attribute vec4 aState;  // strength, seed, breaking 0..1, cover
  attribute vec4 aHitA;   // angle, height share, age, power
  attribute vec4 aHitB;
  uniform float uTime;
  varying vec3 vAt;       // angle, height share, metres along
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec4 vSize;
  varying vec4 vState;
  varying vec4 vHitA;
  varying vec4 vHitB;
  vec3 turned(vec3 p) {
    float c = cos(aPlace.w), s = sin(aPlace.w);
    return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
  }
  void main() {
    float u = position.x, v = position.y;
    float up = max(v, 0.0);
    float R = aSize.x, H = aSize.y, L = aSize.z, B = aState.z;
    float ang; vec3 p; vec3 n;
    #if defined(GROUND)
      ang = (u - 0.5) * 6.28318;
      float gr = R * (0.25 + 1.35 * v);
      p = vec3(sin(ang) * gr, 0.1, cos(ang) * gr);
      n = vec3(0.0, 1.0, 0.0);
    #elif defined(GALE)
      ang = (u - 0.5) * 6.28318;
      float e = up * 1.5708;
      // fuller than half a ball, so it stands clear of the outer ranks
      float r = R * pow(max(cos(e), 0.0), 0.72) * (1.0 + 0.45 * B) * (0.8 + 0.2 * L) - aSize.w * 0.4;
      r += sin(ang * 5.0 - uTime * 2.6 + up * 7.0) * 0.09;
      p = vec3(sin(ang) * r, v < 0.0 ? v * 4.0 : sin(e) * H * L * (1.0 + 0.2 * B) - aSize.w * 0.25, cos(ang) * r);
      n = normalize(vec3(sin(ang) * cos(e) / R, sin(e) / H + 1e-4, cos(ang) * cos(e) / R));
    #else
      ang = (u - 0.5) * ${f(MARCH.arc)};
      float end = abs(u - 0.5) * 2.0;
      float h = H * L * (1.0 - 0.3 * end * end * end);
      float r = R - aSize.w * 0.45;
      #ifdef TIDE
        h *= (1.0 - 0.9 * B) * (1.0 + 0.05 * sin(ang * 9.0 - uTime * 2.2 + aState.y * 6.0) + 0.03 * sin(ang * 21.0 + uTime * 3.4));
        // a standing breaker: hollow in front, its crest hanging forward over the foe
        r += h * (0.3 * up * up * up - 0.13 * sin(up * 3.14159)) + 0.12 * sin(ang * 6.0 + uTime * 1.6 + up * 2.0) * up + B * (2.4 - up);
      #else
        r += 0.2 * sin(ang * 5.0 - uTime * 2.1 + up * 3.0) * up;
        h *= 1.12 + 0.35 * B;
      #endif
      p = vec3(sin(ang) * r, v < 0.0 ? v * 4.0 : v * h, cos(ang) * r);
      n = vec3(sin(ang), 0.45 * (up - 0.4), cos(ang));
    #endif
    vAt = vec3(ang, v, ang * R);
    vN = turned(normalize(n));
    vec3 w = aPlace.xyz + turned(p);
    vWorld = w;
    vSize = aSize; vState = aState; vHitA = aHitA; vHitB = aHitB;
    vec4 mv = viewMatrix * vec4(w, 1.0);
    #ifdef GROUND
      // drawn a little nearer than it lies, so a rise in the ground does not cut it
      mv.xyz *= 1.0 - min(0.5, 0.9 / max(length(mv.xyz), 0.1));
    #endif
    gl_Position = projectionMatrix * mv;
  }`

const PARS = /* glsl */ `
  uniform float uTime, uRich;
  uniform vec3 uSunW, uSunCol, uSkyCol;
  varying vec3 vAt;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec4 vSize;
  varying vec4 vState;
  varying vec4 vHitA;
  varying vec4 vHitB;
  ${FLOW_GLSL}
  // a blow: x its running ring, y the hot spot where it landed
  vec2 blow(vec4 h) {
    float left = 1.0 - h.z / ${f(MARCH.hit)};
    if (left <= 0.0) return vec2(0.0);
    float a = vAt.x - h.x;
    a -= floor(a / 6.28318 + 0.5) * 6.28318;
    float d = length(vec2(a * vSize.x, (vAt.y - h.y) * vSize.y));
    float ring = (d - 0.4 - h.z * 7.5) / 0.34;
    return vec2(exp(-ring * ring) * left, exp(-d * d / (0.5 + h.w * 1.3)) * left * left) * h.w;
  }
  float dayLight() { return clamp(dot(uSkyCol * 0.5 + uSunCol * 0.6, vec3(0.333)), 0.3, 1.1); }
  // premultiplied; clear right in front of the camera, so nobody looks at a wall of paint from inside
  void done(vec3 c, float a, float keep) {
    a *= vState.w * smoothstep(0.8, 3.2, distance(cameraPosition, vWorld));
    if (a < 0.008) discard;
    gl_FragColor = vec4(c * a, a * keep);
  }`

const FRAG: Record<Surface, string> = {
  // tongues that tear off at the top; weak, it gutters, shows holes and burns a darker red
  FLAME: /* glsl */ `
    void main() {
      vec2 hit = blow(vHitA) + blow(vHitB);
      float y = max(vAt.y, 0.0), hurt = 1.0 - vState.x, seed = vState.y * 7.0 + vSize.w * 0.37;
      float x = vAt.z * 0.115 + seed;
      float yy = y * vSize.y * 0.085;
      float t = uTime * (0.9 + 0.1 * vSize.w);
      vec2 warp = ebNoise(vec2(x * 0.7, yy * 0.8 - t * 0.35)).rg - 0.5;
      float n = ebNoise(vec2(x + warp.x * 0.2, yy * 0.85 - t * 0.55)).r;
      float n2 = ebNoise(vec2(x * 2.3 - warp.y * 0.26, yy * 1.9 - t * 0.95)).g;
      float gutter = ebNoise(vec2(uTime * 0.9 + seed, x * 0.35)).g;
      float edge = (1.0 - abs(vAt.x) / ${f(MARCH.arc / 2)}) * 5.0;
      float body = 0.92 - y * 0.98 + (n - 0.5) * 1.1 + (n2 - 0.5) * 0.42 - smoothstep(0.9, 0.0, edge) * 0.7;
      body -= hurt * (0.16 + 0.62 * smoothstep(0.42, 0.75, gutter)) + vState.z * 1.7 * (0.4 + n);
      body += hit.x * 0.3 - hit.y * 0.55 - smoothstep(0.72, 1.0, y) * 0.6;
      float a = smoothstep(0.02, 0.26, body) * smoothstep(0.0, 0.25, vSize.z);
      float k = body * 0.7 + (n2 - 0.5) * 0.55 - hurt * 0.12;
      // thin bright licks running up through it
      if (uRich > 0.5) k += smoothstep(0.62, 0.95, ebNoise(vec2(x * 1.5 + warp.y * 0.3, yy * 0.7 - t * 0.8)).b) * 0.3 * (1.0 - y);
      k = clamp(k + hit.x * 0.45 + hit.y * 0.3, 0.0, 1.0);
      a *= mix(0.86, 0.6, vSize.w);
      done(ebFire(k) * (1.0 + hit.x * 0.5), a, 0.82);
    }`,
  // water climbing up a hollow face to a breaking crest, frozen through in plates; weak, the plates craze white
  TIDE: /* glsl */ `
    void main() {
      vec2 hit = blow(vHitA) + blow(vHitB);
      float y = max(vAt.y, 0.0), hurt = 1.0 - vState.x, m = y * vSize.y;
      vec2 p = vec2(vAt.z * 0.1 + vState.y * 5.0, m * 0.1);
      vec4 t = ebNoise(p * vec2(0.7, 0.5) - vec2(uTime * 0.02, uTime * 0.16));
      vec4 t2 = ebNoise(p * vec2(1.7, 0.95) + (t.rg - 0.5) * 0.16 - vec2(uTime * 0.03, uTime * 0.3));
      vec4 t3 = ebNoise(p * vec2(4.1, 2.3) + (t2.rg - 0.5) * 0.12 - vec2(0.0, uTime * 0.46));
      // frozen plates: they march with the wall and do not flow
      vec4 i1 = ebNoise(p * 0.62 + 0.31);
      vec4 i2 = ebNoise(p * vec2(2.2, 1.7) + i1.rg * 0.2);
      float ice = smoothstep(0.5, 0.6, i1.g + 0.16 * (0.55 - y) + (i2.r - 0.5) * 0.12) * smoothstep(0.98, 0.72, y);
      float lace = t2.r * 0.55 + t3.g * 0.45;
      float crest = smoothstep(0.72, 1.0, y), foot = smoothstep(0.1, 0.0, y);
      float foam = smoothstep(0.62, 0.76, lace + crest * 0.36 + foot * 0.25 + hit.x * 0.4) * (1.0 - ice * 0.85);
      vec3 eye = normalize(cameraPosition - vWorld);
      vec3 n = normalize(vN * sign(dot(vN, eye) + 1e-4) + vec3(t2.r - t2.g, t3.r - t3.g, t2.g - t3.b) * mix(1.1, 0.35, ice));
      float fres = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 3.0);
      float light = dayLight();
      vec3 water = mix(vec3(0.012, 0.13, 0.24), vec3(0.06, 0.46, 0.62), smoothstep(0.1, 1.0, y * 0.75 + t.r * 0.4));
      // sun gathered into a moving net
      if (uRich > 0.5) water += vec3(0.16, 0.42, 0.46) * pow(clamp(1.0 - abs(t3.b - t2.g) * 3.6, 0.0, 1.0), 3.0) * 0.8;
      vec3 frozen = mix(vec3(0.3, 0.62, 0.8), vec3(0.8, 0.94, 1.0), smoothstep(0.35, 0.8, i2.g));
      float rimIce = ice * (1.0 - ice) * 4.0;
      vec3 c = mix(water, frozen, ice * 0.86) + vec3(0.5, 0.7, 0.75) * rimIce * 0.4;
      c = mix(c, uSkyCol, fres * 0.55);
      c = mix(c, vec3(0.95, 1.0, 1.0), foam);
      // crazed: white lines through ice and water alike, more of them the weaker it is
      float line = max(i2.b, ebNoise(p * 2.9 + 0.7).b * 0.96);
      float crack = smoothstep(1.03 - hurt * 0.2, 1.05 - hurt * 0.1, line + hit.y * 0.3) * smoothstep(0.03, 0.2, hurt + hit.y);
      c = mix(c, vec3(1.0), crack * 0.9);
      c *= light;
      float glint = pow(max(dot(reflect(-eye, n), uSunW), 0.0), 60.0);
      c += uSunCol * glint * 1.8 + vec3(0.5, 0.85, 1.0) * (hit.x * 0.7 + hit.y * 0.45);
      float a = clamp(0.66 + ice * 0.2 + foam * 0.4 + fres * 0.3 + crack * 0.4 + glint, 0.0, 0.95);
      float edge = (1.0 - abs(vAt.x) / ${f(MARCH.arc / 2)}) * 6.0;
      a *= smoothstep(0.0, 0.7, edge + (lace - 0.5) * 0.8);
      a *= smoothstep(0.0, 0.1, 1.0 - y + (lace - 0.62) * 0.3);
      // weak spots run dry
      a *= 1.0 - smoothstep(0.62, 0.2, t.g + (1.0 - hurt) * 0.9) * 0.75;
      a *= 1.0 - smoothstep(0.35, 1.0, vState.z + (lace - 0.5) * 0.5);
      done(c, a, 0.95);
    }`,
  // bands of wind racing round and up; weak, they part and it stutters
  GALE: /* glsl */ `
    void main() {
      vec2 hit = blow(vHitA) + blow(vHitB);
      float y = max(vAt.y, 0.0), hurt = 1.0 - vState.x;
      float turn = vAt.x / 6.28318, way = 1.0 - 2.0 * vSize.w;
      // every layer runs whole tiles round the dome and climbs a whole number of them: no seam where it meets itself
      float q = turn * 2.0 - uTime * (0.24 - 0.07 * vSize.w) * way;
      float climb = turn * 2.0 * way, own = vState.y * 3.0 + vSize.w * 0.4;
      float s = y * 1.3 + own + sin(vAt.x * 3.0 - uTime * 1.7) * 0.012;
      float d = ebNoise(vec2(q, s - climb)).r * 0.6 + ebNoise(vec2(q * 2.0 + 0.3, s * 3.1 - climb * 3.0)).g * 0.42;
      vec2 air = smoothstep(vec2(0.4, 0.56), vec2(0.82, 0.92), vec2(d));
      float line = smoothstep(0.62, 0.95, ebNoise(vec2(q * 0.5, s * 1.7 - climb * 2.0 + 0.2)).b);
      if (uRich > 0.5) line = max(line, 0.75 * smoothstep(0.66, 0.96, ebNoise(vec2(q + 0.4, s * 4.3 - climb * 4.0)).b));
      vec3 eye = normalize(cameraPosition - vWorld);
      float rim = pow(1.0 - abs(dot(normalize(vN), eye)), 2.2);
      float gap = ebNoise(vec2(turn * 2.0 - uTime * 0.13, y * 0.5 + vState.y)).g;
      float hold = 1.0 - smoothstep(0.75, 0.3, gap + (1.0 - hurt) * 0.75) * 0.9;
      hold *= 1.0 - hurt * 0.55 * smoothstep(0.5, 0.75, ebNoise(vec2(uTime * 1.3, vState.y)).g);
      float a = (air.x * 0.34 + air.y * 0.3 + line * 0.55) * (0.55 + 0.75 * rim) + rim * 0.34 + 0.05;
      // the crown opens round the eye of the whirl
      a *= smoothstep(1.0, 0.86, y) * hold;
      float dust = smoothstep(0.16, 0.0, y) * smoothstep(0.25, 0.7, air.x + 0.25);
      a = max(a, dust * 0.5 * hold);
      a = clamp(a + hit.x * 0.6 + hit.y * 0.5, 0.0, 0.92) * smoothstep(0.0, 0.3, vSize.z) * (1.0 - vState.z) * mix(1.0, 0.5, vSize.w);
      vec3 c = mix(vec3(0.5, 0.66, 0.74), vec3(1.0, 1.08, 1.1), clamp(line + air.y * 0.6 + rim * 0.35 + hit.x, 0.0, 1.0));
      c = mix(c, vec3(0.55, 0.47, 0.34), dust * 0.75) * dayLight();
      done(c + hit.x * 0.3, a, 0.9);
    }`,
  // what each shield does to the ground under it: firelight, wet shimmer, thrown soil, chased dust
  GROUND: /* glsl */ `
    void main() {
      float r = 0.25 + 1.35 * vAt.y, which = vSize.w;
      float band = 1.0 - smoothstep(0.0, 0.62, abs(r - 1.0));
      band *= band;
      if (which < 2.5) band *= smoothstep(${f(MARCH.arc / 2 + 0.25)}, ${f(MARCH.arc / 2 - 0.35)}, abs(vAt.x));
      vec2 q = vWorld.xz * 0.09;
      vec4 n = ebNoise(q + vec2(uTime * 0.04, -uTime * 0.03));
      float a = band * vSize.z * (1.0 - vState.z);
      float light = dayLight();
      if (which < 0.5) done(vec3(1.5, 0.42, 0.06) * (0.55 + 0.7 * ebNoise(vec2(uTime * 0.7, vState.y)).r), a * 0.42 * (0.6 + 0.6 * n.r), 0.12);
      else if (which < 1.5) done(vec3(0.1, 0.34, 0.42) * light + vec3(0.25, 0.5, 0.5) * light * smoothstep(0.55, 0.95, n.b), a * 0.5, 0.8);
      else if (which < 2.5) done(vec3(0.17, 0.13, 0.085) * light, a * 0.8 * smoothstep(0.25, 0.7, ebNoise(q * 2.3).r + band * 0.3), 1.0);
      else done(vec3(0.62, 0.55, 0.42) * light, a * 0.42 * smoothstep(0.35, 0.8, ebNoise(vec2(vAt.x * 0.955 - uTime * 0.35, r * 0.6)).r), 0.85);
    }`,
}

/** A shield's surface. Transparent; writes no depth. */
export function surfaceMaterial(kind: Surface): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    defines: { [kind]: '' },
    uniforms: { ...SHARED, ...WATER_LIGHT, uNoise: noiseUniform() },
    vertexShader: VERT,
    fragmentShader: PARS + FRAG[kind],
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
  })
  m.name = `eb-shield-${kind.toLowerCase()}`
  return m
}

/**
 * The game's own rock (`patchRock`), split by cracks with Stone's green light in them. Per slab `aCrack`: how far it
 * has cracked, how brightly the last blow still lights it, and a number of its own.
 */
export function slabMaterial(): THREE.MeshStandardMaterial {
  const m = rockMaterial().clone()
  patchRock(m)
  const rock = m.onBeforeCompile
  m.onBeforeCompile = (sh, renderer) => {
    rock.call(m, sh, renderer)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCrack;\nvarying vec3 vCrack;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrack = aCrack;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCrack;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vCrack.x + vCrack.y > 0.01) {
          vec3 cp = vRockM * 0.95 + vCrack.z * 13.0;
          float bent = ebNoise3(cp * 2.6) - 0.5;
          float d = min(abs(ebNoise3(cp + bent * 0.5) - 0.5), abs(ebNoise3(cp * 1.7 + 5.0 - bent * 0.4) - 0.5) + 0.03);
          float wide = (0.008 + 0.022 * vCrack.x + 0.012 * vCrack.y) * (0.35 + 1.3 * ebNoise3(cp * 0.8 + 9.0));
          float some = smoothstep(0.0, 0.16, vCrack.x + vCrack.y * 0.5);
          float dark = (1.0 - smoothstep(wide * 0.7, wide * 1.5, d)) * some;
          float core = (1.0 - smoothstep(0.0, wide * 0.8, d)) * some;
          diffuseColor.rgb *= 1.0 - 0.85 * dark;
          totalEmissiveRadiance += vec3(0.2, 0.95, 0.16) * core * (0.25 + 0.9 * vCrack.x + 2.2 * vCrack.y);
        }
        totalEmissiveRadiance += vec3(0.05, 0.12, 0.035) * vCrack.y;`)
  }
  m.color.setHex(0xd6d2c8)
  m.customProgramCacheKey = () => 'eb-shield-stone'
  m.name = 'eb-shield-stone'
  return m
}

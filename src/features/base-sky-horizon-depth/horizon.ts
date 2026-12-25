// The land beyond the outer wall as it is drawn: towers and aqueducts, banners, clouds, haze, a draw call each. Light, far
// air and clock are the uniforms of the city's own sky dome (`src/game/sky-dome.ts`), the very same objects, and the fog
// is the scene's, so every hour, faction and weather is right with nothing to do in a frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { skyUniforms } from '../../game/sky-dome.ts'
import { LOOKS, SITE, layClouds, planHorizon, type Detail } from './rules.ts'
import { GLOW, WINDOW, buildBanners, buildWorks } from './shapes.ts'

const SHARED = ['uSun', 'uHorizon', 'uMid', 'uZenith', 'uGlow', 'uCloudLit', 'uCloudShade', 'uClimate', 'uNoise', 'uTime', 'uLight'] as const
export type Sky = Pick<ReturnType<typeof skyUniforms>, (typeof SHARED)[number]>

/** The sky a scene is drawn with, or null when it has none of the game's. */
export function skyOf(scene: THREE.Object3D): Sky | null {
  let sky: Sky | null = null
  scene.traverse((o) => {
    const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms as Sky | undefined
    if (!sky && u && SHARED.every((k) => u[k])) sky = u
  })
  return sky
}

const AIR = /* glsl */ `
  uniform vec3 uSun, uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade, uClimate;
  uniform sampler2D uNoise;
  uniform float uTime, uLight, uCalm;
  uniform vec3 fogColor;
  uniform float fogDensity;
  vec3 lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  // the sky low over the horizon in this direction; at the ground it is the scene's own fog
  vec3 farAir(vec3 d) {
    float toward = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
    vec3 c = mix(mix(uHorizon, uMid, 0.35 * (1.0 - toward)), uMid, smoothstep(0.0, 0.32, max(d.y, 0.0)) * 0.75);
    c += uGlow * pow(clamp(dot(d, uSun), 0.0, 1.0), 9.0) * 0.12;
    return mix(lin(c) * uLight, fogColor, smoothstep(0.0, -0.16, d.y));
  }
  // what is left of a thing's own colour: the air is thick over the ground and thin higher up
  float clearAt(vec3 p) {
    float thick = distance(p, cameraPosition) * fogDensity;
    return exp(-thick * mix(0.95, 0.38, smoothstep(0.0, 72.0, p.y)));
  }
  // the lamps are lit when the sky is dark
  float dusk() { return max(uClimate.y, 1.0 - smoothstep(0.42, 0.72, dot(uHorizon, vec3(0.3, 0.5, 0.2)))); }
  vec3 lit(vec3 stone, vec3 n, float rough) {
    float sun = clamp(dot(n, uSun) * 1.2 + (rough - 0.5) * 0.2, 0.0, 1.0);
    vec3 fill = lin(mix(uMid, uZenith, 0.4)) * 0.7 + lin(uHorizon) * 0.32;
    return stone * (fill * (0.86 + 0.14 * n.y) + lin(uGlow) * sun * 1.12) * uLight;
  }`

const END = /* glsl */ `
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`

/** A material that takes the scene's fog and the sky's numbers. */
function material(name: string, sky: Sky, calm: number, own: Record<string, THREE.IUniform>, more: Partial<THREE.ShaderMaterialParameters>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: `horizon-depth-${name}`, side: THREE.DoubleSide, fog: true,
    uniforms: {
      ...Object.fromEntries(SHARED.map((k) => [k, sky[k]])),
      fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 1000 },
      uCalm: { value: calm }, ...own,
    },
    ...more,
  })
}

const colour = (hex: number): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color(hex) })

const worksMaterial = (sky: Sky, calm: number): THREE.ShaderMaterial => material('works', sky, calm, {}, {
  vertexShader: /* glsl */ `
      attribute vec4 aTone;
      varying vec3 vAt, vNorm;
      varying vec4 vTone;
      void main() {
        vAt = position;
        vNorm = normal;
        vTone = aTone;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
  fragmentShader: /* glsl */ `
      varying vec3 vAt, vNorm;
      varying vec4 vTone;
      ${AIR}
      void main() {
        vec3 d = normalize(vAt - cameraPosition);
        vec3 n = normalize(vNorm);
        n *= dot(n, d) > 0.0 ? -1.0 : 1.0;
        // weathered courses: blotches, and long stains down the wall
        float along = dot(vAt.xz, normalize(vec2(-n.z, n.x) + 1e-4));
        float blot = texture2D(uNoise, vec2(along, vAt.y) * 0.021).r * 0.6 + texture2D(uNoise, vec2(along * 0.11, vAt.y * 0.013)).g * 0.4;
        vec3 col = lit(lin(vTone.rgb) * (0.6 + 0.8 * blot), n, blot);
        float own = vTone.a * 255.0;
        if (own > ${GLOW}.0) {
          // what runs in the channel, slowly
          float run = 0.7 + 0.6 * texture2D(uNoise, vec2((vAt.x + vAt.z) * 0.012 - uTime * 0.02 * uCalm, 0.3)).r;
          col = mix(col, lin(vTone.rgb) * 1.5 * run, (own - ${GLOW}.0) / ${255 - GLOW}.0);
        } else if (own > ${WINDOW / 2}.0) col = mix(col * 0.35, lin(vTone.rgb) * 1.5, 0.12 + 0.88 * dusk());
        float clear = clearAt(vAt);
        // light carries farther through haze than stone does
        if (own > ${WINDOW / 2}.0) clear = mix(clear, 1.0, 0.45 * dusk());
        gl_FragColor = vec4(mix(farAir(d), col, clear), 1.0);${END}
      }`,
})

const clothMaterial = (sky: Sky, calm: number, cloth: number, sign: number): THREE.ShaderMaterial => material('banners', sky, calm, { uCloth: colour(cloth), uSign: colour(sign) }, {
  vertexShader: /* glsl */ `
      attribute vec4 aWeave;
      uniform float uTime, uCalm;
      varying vec3 vAt, vNorm;
      varying vec3 vWeave;
      void main() {
        vWeave = vec3(aWeave.xy, aWeave.w);
        // waves run from the fixed edge to the free one; a flag on a mast beats, a drape on a wall only breathes
        float free = smoothstep(0.0, 0.7, aWeave.y);
        float w = aWeave.y * mix(5.0, 8.5, aWeave.w) + aWeave.x * 0.5 - uTime * uCalm * mix(0.9, 2.6, aWeave.w) + aWeave.z;
        float size = mix(1.0, 2.1, aWeave.w) * free;
        vec3 p = position + normal * (sin(w) * size + mix(1.0, 0.0, aWeave.w) * free);
        p.y -= aWeave.w * aWeave.y * aWeave.y * 2.5;
        vNorm = normalize(normal + vec3(0.0, mix(1.0, 0.25, aWeave.w), 0.0) * cos(w) * 0.35 * free);
        vAt = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
  fragmentShader: /* glsl */ `
      varying vec3 vAt, vNorm;
      varying vec3 vWeave;
      uniform vec3 uCloth, uSign;
      ${AIR}
      void main() {
        vec3 d = normalize(vAt - cameraPosition);
        vec3 n = normalize(vNorm);
        n *= dot(n, d) > 0.0 ? -1.0 : 1.0;
        // a border, a ring with a dot in it, two bars: all that can be told from here
        vec2 p = vec2(vWeave.x, (vWeave.y - 0.36) * 4.6);
        float soft = max(fwidth(p.x), fwidth(p.y)) + 0.02;
        float r = length(p);
        float ring = smoothstep(soft, 0.0, abs(r - 0.48) - 0.1) + smoothstep(soft, 0.0, r - 0.18);
        float bars = smoothstep(soft, 0.0, abs(abs(p.y - 1.75) - 0.24) - 0.1);
        float edge = smoothstep(0.86 - soft, 0.86, abs(vWeave.x));
        float mark = clamp(mix(ring + bars, 0.0, vWeave.z) + edge, 0.0, 1.0);
        vec3 col = lit(mix(uCloth, uSign, mark), n, 0.5) * 1.15;
        gl_FragColor = vec4(mix(farAir(d), col, clearAt(vAt)), 1.0);${END}
      }`,
})

const cloudMaterial = (sky: Sky, calm: number, stain: readonly number[]): THREE.ShaderMaterial => material('clouds', sky, calm, { uStain: { value: new THREE.Vector3().fromArray(stain) } }, {
  transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `
      attribute vec4 aSpot; // angle, metres out, low, half as wide in radians
      attribute vec4 aKind; // high, thickness, drift, phase
      uniform float uTime, uCalm;
      varying vec2 vUv;
      varying vec3 vAt;
      varying vec2 vKind;
      void main() {
        vUv = uv;
        vKind = aKind.yw;
        float a = aSpot.x + aKind.z * uTime * uCalm + (uv.x * 2.0 - 1.0) * aSpot.w;
        vAt = vec3(sin(a) * aSpot.y, aSpot.z + uv.y * aKind.x, ${SITE.z}.0 + cos(a) * aSpot.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
      }`,
  fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vAt;
      varying vec2 vKind;
      uniform vec3 uStain;
      ${AIR}
      void main() {
        // a long heap, its underside flatter than its top, eaten into by the noise; it boils slowly as it goes
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        vec2 q = vec2(p.x * 0.42 + vKind.y - uTime * uCalm * 0.0015, p.y * 0.4 + vKind.y * 3.0);
        float big = texture2D(uNoise, q).r;
        float small = texture2D(uNoise, q * vec2(2.6, 3.4) + big * 0.08).g;
        float y = (p.y - 0.34) / (p.y > 0.34 ? 0.66 : 0.34);
        float body = 1.0 - p.x * p.x - y * y;
        float cover = smoothstep(0.0, 0.55, body * 0.95 + (big - 0.5) * 0.9 + (small - 0.5) * 0.5 - 0.22) * smoothstep(0.0, 0.3, body) * vKind.x;
        if (cover < 0.004) discard;
        vec3 d = normalize(vAt - cameraPosition);
        float light = clamp(0.1 + p.y * 0.85 + (small - 0.5) * 0.6 + 0.35 * pow(clamp(dot(d, uSun), 0.0, 1.0), 6.0), 0.0, 1.0);
        vec3 col = lin(mix(uCloudShade, uCloudLit, light)) * uStain * uLight;
        gl_FragColor = vec4(mix(farAir(d), col, 0.62 + 0.38 * clearAt(vAt)), cover);${END}
      }`,
})

const hazeMaterial = (sky: Sky, calm: number, haze: { high: number; thick: number }): THREE.ShaderMaterial => material('haze', sky, calm, { uHaze: { value: new THREE.Vector2(haze.high, haze.thick) } }, {
  transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `
      varying vec3 vAt;
      void main() {
        vAt = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
  fragmentShader: /* glsl */ `
      varying vec3 vAt;
      uniform vec2 uHaze;
      ${AIR}
      void main() {
        vec3 d = normalize(vAt - cameraPosition);
        // no edge anywhere: thickest on the ground, gone at the top, with slow swells in it (whole turns of the noise)
        float a = atan(vAt.x, vAt.z - ${SITE.z}.0) * 0.1591549;
        float swell = texture2D(uNoise, vec2(a * 2.0 + uTime * uCalm * 0.0004, vAt.y * 0.004)).r;
        float up = clamp(vAt.y / (uHaze.x * (0.7 + 0.6 * swell)), 0.0, 1.0);
        float cover = uHaze.y * (1.0 - up) * (1.0 - up);
        gl_FragColor = vec4(farAir(d), cover);${END}
      }`,
})

/** Rings of haze between the outer wall, the aqueducts and the far citadels, far to near. */
export const SHELLS = [372, 262, 158] as const

function hazeShells(): THREE.BufferGeometry {
  const n = 64
  const position: number[] = []
  const index: number[] = []
  SHELLS.forEach((r, s) => {
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      for (const y of [-4, 82]) position.push(Math.sin(a) * r, y, SITE.z + Math.cos(a) * r)
      if (i === n) continue
      const p = s * (n + 1) * 2 + i * 2
      index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setIndex(index)
  return g
}

/** Four draw calls. It lives as long as it is in a scene: taken out by whoever, it frees itself. */
export class Horizon {
  readonly group = new THREE.Group()
  private gone = false

  /** `still`: for people who asked for less motion nothing drifts or beats. */
  constructor(sky: Sky, faction: FactionId, detail: Detail, still = false) {
    const look = LOOKS[faction]
    const plan = planHorizon(faction, detail)
    const calm = still ? 0 : 1
    this.group.name = 'horizon-depth'

    const works = buildWorks(faction, detail, plan)
    const stone = new THREE.BufferGeometry()
    stone.setAttribute('position', new THREE.BufferAttribute(works.position, 3))
    stone.setAttribute('normal', new THREE.BufferAttribute(works.normal, 3))
    stone.setAttribute('aTone', new THREE.BufferAttribute(works.tone, 4, true))
    this.add('works', new THREE.Mesh(stone, worksMaterial(sky, calm)), 0)

    const woven = buildBanners(plan.banners)
    const cloth = new THREE.BufferGeometry()
    cloth.setAttribute('position', new THREE.BufferAttribute(woven.position, 3))
    cloth.setAttribute('normal', new THREE.BufferAttribute(woven.normal, 3))
    cloth.setAttribute('aWeave', new THREE.BufferAttribute(woven.weave, 4))
    cloth.setIndex(new THREE.BufferAttribute(woven.index, 1))
    this.add('banners', new THREE.Mesh(cloth, clothMaterial(sky, calm, look.cloth, look.sign)), 0)

    // both before everything else one can see through, and after the mountains' own mist (-5)
    this.add('haze', new THREE.Mesh(hazeShells(), hazeMaterial(sky, calm, look.haze)), -4)

    const clouds = layClouds(faction, detail)
    const card = new THREE.PlaneGeometry(1, 1, 10, 1)
    card.setAttribute('aSpot', new THREE.InstancedBufferAttribute(Float32Array.from(clouds.flatMap((c) => [c.angle, c.out, c.low, c.half])), 4))
    card.setAttribute('aKind', new THREE.InstancedBufferAttribute(Float32Array.from(clouds.flatMap((c) => [c.high, c.thick, c.drift, c.phase])), 4))
    const drawn = new THREE.InstancedMesh(card, cloudMaterial(sky, calm, look.stain), clouds.length)
    const one = new THREE.Matrix4()
    for (let i = 0; i < clouds.length; i++) drawn.setMatrixAt(i, one)
    this.add('clouds', drawn, -3)

    // a city empties its scene when it is closed: this goes with it
    this.group.addEventListener('removed', () => this.free())
  }

  private add(name: string, m: THREE.Mesh, order: number): void {
    m.name = `horizon-depth-${name}`
    m.renderOrder = order
    // (it stands all the way round, and nobody aims at it or steps on it)
    m.frustumCulled = false
    m.matrixAutoUpdate = false
    m.raycast = () => {}
    m.userData.noAO = true
    this.group.add(m)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.free()
  }

  private free(): void {
    if (this.gone) return
    this.gone = true
    for (const o of this.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]) {
      o.geometry.dispose()
      o.material.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    }
  }
}

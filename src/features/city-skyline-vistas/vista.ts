// The horizon as it is drawn: one mesh for the land and one instanced mesh for smoke, mist and cloud. Both take their
// light, their far air and their clock from the uniforms of the sky dome they stand before (`src/game/sky-dome.ts`), the
// very same objects, so every hour, faction and rain is right with nothing to do in a frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/types.ts'
import type { skyUniforms } from '../../game/sky-dome.ts'
import { CLEAR, VISTAS } from './looks.ts'
import { layVeils, layVista } from './ranges.ts'

export type Sky = Pick<ReturnType<typeof skyUniforms>, 'uSun' | 'uHorizon' | 'uMid' | 'uZenith' | 'uGlow' | 'uCloudLit' | 'uCloudShade' | 'uNoise' | 'uTime' | 'uLight'>

/** The far fog of a scene, the very object its fog is coloured with. */
export interface Air { value: THREE.Color }

const SHARED = ['uSun', 'uHorizon', 'uMid', 'uZenith', 'uGlow', 'uCloudLit', 'uCloudShade', 'uNoise', 'uTime', 'uLight'] as const

/** The sky a scene is drawn with, or null when it has none of the game's. */
export function skyOf(scene: THREE.Object3D): Sky | null {
  let sky: Sky | null = null
  scene.traverse((o) => {
    if (sky) return
    const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms as Sky | undefined
    if (u && SHARED.every((k) => u[k])) sky = u
  })
  return sky
}

// Always behind everything, however far the camera sees, and always round it: far mountains do not move as you walk.
const PLACE = /* glsl */ `
  vec4 farAway(vec3 p) {
    vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
    at.z = at.w * 0.99999;
    return at;
  }`

const AIR = /* glsl */ `
  uniform vec3 uSun, uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade;
  uniform sampler2D uNoise;
  uniform float uTime, uLight;
  uniform vec3 uFog;
  vec3 lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  // the sky's own colour low over the horizon in this direction, with the glow round the sun
  vec3 farAir(vec3 d) {
    float toward = 0.5 + 0.5 * dot(normalize(d.xz), normalize(uSun.xz + 1e-5));
    vec3 c = mix(mix(uHorizon, uMid, 0.35 * (1.0 - toward)), uMid, smoothstep(0.0, 0.32, max(d.y, 0.0)) * 0.75);
    c += uGlow * pow(clamp(dot(d, uSun), 0.0, 1.0), 9.0) * 0.12;
    // (under the horizon it meets the scene's own ground, which fades into the scene's fog)
    return mix(lin(c) * uLight, uFog, smoothstep(0.03, -0.045, d.y));
  }`

function landMaterial(sky: Sky, air: Air, clear: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'skyline-vista-land',
    uniforms: { ...pick(sky), uFog: air, uClear: { value: clear } },
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      attribute vec2 aExtra;
      varying vec3 vDir, vNorm;
      varying vec4 vColor;
      varying vec2 vExtra;
      ${PLACE}
      void main() {
        vDir = position;
        vNorm = normal;
        vColor = aColor;
        vExtra = aExtra;
        gl_Position = farAway(position);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir, vNorm;
      varying vec4 vColor;
      varying vec2 vExtra;
      uniform float uClear;
      ${AIR}
      void main() {
        vec3 d = normalize(vDir);
        // whole turns of the noise, so there is no seam behind you
        vec2 q = vec2(atan(d.x, d.z) * 0.1591549, d.y * 0.45);
        float grain = texture2D(uNoise, q * vec2(9.0, 9.0)).r * 0.6 + texture2D(uNoise, q * vec2(31.0, 23.0)).g * 0.4;
        vec3 rock = lin(vColor.rgb) * (0.62 + 0.76 * grain);
        // broken rock: half the light falls on whole faces, half runs on over their edges
        vec3 flatN = normalize(cross(dFdx(vDir), dFdy(vDir)));
        flatN *= dot(flatN, d) > 0.0 ? -1.0 : 1.0;
        vec3 n = normalize(normalize(vNorm) + flatN);
        float slope = vDir.y / length(vDir.xz) + (grain - 0.5) * 0.004;
        if (vExtra.y > 0.75) {
          // a green shelf, the wall that holds it, the next shelf
          float at = fract(slope * 72.0);
          float soft = fwidth(slope) * 72.0;
          float wall = smoothstep(0.62 - soft, 0.62 + soft, at) * (1.0 - smoothstep(1.0 - soft, 1.0, at));
          rock = mix(rock * 1.12, vec3(dot(rock, vec3(0.4, 0.5, 0.1))) * vec3(0.62, 0.6, 0.55), wall * 0.85);
        } else if (vExtra.y > 0.25) {
          // level beds of hard and soft rock, the same all the way round
          float bed = sin(slope * 210.0) * 0.5 + sin(slope * 480.0 + 1.3) * 0.32 + sin(slope * 97.0) * 0.35;
          rock *= 0.92 + 0.3 * bed;
        }
        float sun = clamp(dot(n, uSun) * 1.35 - 0.1 + (grain - 0.5) * 0.3, 0.0, 1.0);
        vec3 fill = lin(mix(uMid, uZenith, 0.4)) * 0.75 + lin(uHorizon) * 0.3;
        vec3 col = rock * (fill + lin(uGlow) * sun * 1.12) * uLight;
        // the far air lies over it, thicker toward the foot (the share stands in the colour's fourth number)
        vec3 air = mix(uFog, farAir(d), 0.4 + 0.6 * uClear);
        col = mix(air, col, vColor.a * uClear);
        // molten rock in threads, breathing slowly
        float heat = smoothstep(0.42, 0.95, vExtra.x * (0.45 + grain * 1.1));
        col = mix(col, vec3(1.3, 0.13, 0.01) + vec3(0.8, 0.27, 0.03) * heat * heat, heat * (0.72 + 0.12 * sin(uTime * 0.7 + grain * 9.0)));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

function veilMaterial(sky: Sky, air: Air): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'skyline-vista-veil',
    uniforms: { ...pick(sky), uFog: air, uStain: { value: new THREE.Vector3(1, 1, 1) } },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aSpot; // angle, low, half as wide, high
      attribute vec4 aKind; // plume, thickness, drift, phase
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vDir;
      varying vec4 vKind;
      ${PLACE}
      void main() {
        vUv = uv;
        vKind = aKind;
        float a = aSpot.x + aKind.z * uTime + (uv.x * 2.0 - 1.0) * aSpot.z;
        vDir = vec3(sin(a), aSpot.y + uv.y * aSpot.w, cos(a)) * 480.0;
        gl_Position = farAway(vDir);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vDir;
      varying vec4 vKind;
      uniform vec3 uStain;
      ${AIR}
      void main() {
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float cover, light;
        if (vKind.x > 0.5) {
          // smoke: narrow at the crater, wider and thinner as it climbs, carried off down the wind
          float lean = 0.62 * pow(p.y, 1.6);
          float wide = 0.035 + 0.34 * pow(p.y, 0.85);
          vec2 q = vec2(p.x * 0.42 + vKind.w, p.y * 0.55 - uTime * 0.006);
          float big = texture2D(uNoise, q).r;
          float small = texture2D(uNoise, q * 2.7 + big * 0.12).g;
          float side = (p.x - lean + (big - 0.5) * 0.3 * p.y) / wide;
          float body = 1.0 - side * side;
          cover = smoothstep(0.0, 0.75, body + (big * 0.6 + small * 0.55 - 0.62) * (0.4 + p.y)) * (1.0 - smoothstep(0.35, 0.98, p.y));
          cover *= smoothstep(1.0, 0.8, abs(p.x));
          light = clamp(0.1 + small * 0.4 - side * 0.14, 0.0, 1.0);
        } else {
          // a bank: flat underneath, heaped on top, its ends torn
          vec2 q = vec2(p.x * 0.38 + vKind.w - uTime * 0.0012, p.y * 0.3 + vKind.w * 3.0);
          float big = texture2D(uNoise, q).r;
          float small = texture2D(uNoise, q * vec2(3.1, 2.6)).g;
          float heap = (0.42 + 0.55 * big) * (1.0 - p.x * p.x);
          cover = smoothstep(0.0, 0.3, heap - p.y + (small - 0.5) * 0.28) * smoothstep(0.0, 0.22, p.y) * smoothstep(1.0, 0.7, abs(p.x));
          light = clamp(p.y / max(heap, 0.12) * 0.85 + (small - 0.5) * 0.5, 0.0, 1.0);
        }
        cover *= vKind.y;
        if (cover < 0.004) discard;
        vec3 d = normalize(vDir);
        vec3 col = lin(mix(uCloudShade, uCloudLit, light)) * uStain * uLight;
        gl_FragColor = vec4(mix(farAir(d), col, vKind.x > 0.5 ? 0.85 : 0.6), cover);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

function pick(sky: Sky): Record<string, THREE.IUniform> {
  return Object.fromEntries(SHARED.map((k) => [k, sky[k]]))
}

/** Two draw calls: a faction's horizon round whoever looks. Add `group` to the scene whose sky it was given. */
export class Vista {
  readonly group = new THREE.Group()
  faction: FactionId | null = null
  private readonly land: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly veil: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>

  constructor(sky: Sky, fog: THREE.Color, faction: FactionId, clear: number = CLEAR.city) {
    const air: Air = { value: fog }
    this.group.name = 'skyline-vistas'
    this.group.userData.onTerrain = true
    this.land = new THREE.Mesh(new THREE.BufferGeometry(), landMaterial(sky, air, clear))
    // after the sky, before all that stands in front of it
    this.land.renderOrder = 0.5
    const most = Math.max(...Object.values(VISTAS).map((v) => v.banks.count)) + 8
    this.veil = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 8, 1), veilMaterial(sky, air), most)
    for (let i = 0; i < most; i++) this.veil.setMatrixAt(i, ONE)
    for (const name of ['aSpot', 'aKind']) this.veil.geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4))
    this.veil.renderOrder = -5
    for (const m of [this.land, this.veil]) {
      m.frustumCulled = false
      m.matrixAutoUpdate = false
      m.raycast = () => {}
      m.userData.noAO = true
      m.userData.onTerrain = true
      this.group.add(m)
    }
    this.show(faction)
  }

  /** Another faction's land; the shaders stay. */
  show(faction: FactionId): void {
    if (faction === this.faction) return
    this.faction = faction
    const { position, color, extra, index } = layVista(faction)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(position, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 4, true))
    g.setAttribute('aExtra', new THREE.BufferAttribute(extra, 2, true))
    g.setIndex(new THREE.BufferAttribute(index, 1))
    g.computeVertexNormals()
    this.land.geometry.dispose()
    this.land.geometry = g
    const veils = layVeils(faction)
    const spot = this.veil.geometry.getAttribute('aSpot') as THREE.InstancedBufferAttribute
    const kind = this.veil.geometry.getAttribute('aKind') as THREE.InstancedBufferAttribute
    veils.forEach((v, i) => {
      spot.setXYZW(i, v.angle, v.low, v.half, v.high)
      kind.setXYZW(i, v.plume, v.thick, v.drift, (i * 0.618) % 1)
    })
    spot.needsUpdate = kind.needsUpdate = true
    this.veil.count = veils.length
    ;(this.veil.material.uniforms.uStain.value as THREE.Vector3).fromArray(VISTAS[faction].stain)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.land.geometry.dispose()
    this.land.material.dispose()
    this.veil.geometry.dispose()
    this.veil.material.dispose()
    this.veil.dispose()
  }
}

const ONE = new THREE.Matrix4()

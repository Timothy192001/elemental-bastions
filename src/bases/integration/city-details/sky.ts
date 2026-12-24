// The sky over the city and the land round it, coloured by the hour's look (lighting-atmosphere): one dome, one ring of
// hills and the open ground outside the walls. The dome is also what metal and water mirror (`scene.environment`).
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { sunDirection, type AtmosphereLook } from '../../city-details/lighting-atmosphere/index.ts'
import { BASE_THEMES, LAYOUT } from '../../layout/index.ts'
import { OUTER } from './plan.ts'

const RADIUS = 700

export class CitySky {
  readonly group = new THREE.Group()
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private readonly land: THREE.Mesh[] = []
  private env: THREE.WebGLRenderTarget | null = null

  constructor(faction: FactionId, seed: number) {
    this.group.name = 'city-sky'
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uLow: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying vec3 vDir;\nvoid main() {\n  vDir = position;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
      fragmentShader: `varying vec3 vDir;
uniform vec3 uLow, uTop, uSun, uDir;
uniform float uMoon, uTime;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  vec3 c = mix(uLow, uTop, 1.0 - pow(1.0 - up, 3.2));
  float s = max(dot(d, uDir), 0.0);
  c += uSun * (0.16 * pow(s, 6.0) + 0.5 * pow(s, 90.0)) * (1.0 - 0.75 * uMoon);
  c += uSun * smoothstep(0.9993, 0.9997, s) * mix(5.0, 3.0, uMoon);
  if (d.y > 0.03) {
    vec2 q = d.xz / (d.y + 0.16) * 1.15 + vec2(uTime * 0.004, 0.0);
    float f = n(q) * 0.52 + n(q * 2.3 + 7.0) * 0.28 + n(q * 5.1 + 3.0) * 0.14 + n(q * 11.0) * 0.06;
    float k = smoothstep(0.5, 0.78, f) * smoothstep(0.03, 0.3, d.y);
    c = mix(c, uLow * 1.02 + uSun * (0.1 + 0.18 * pow(s, 3.0)), k * 0.62);
    vec2 g = floor(d.xz / (d.y + 0.4) * 190.0);
    c += vec3(0.75, 0.82, 1.0) * step(0.9975, h(g)) * uMoon * (1.0 - k) * 0.6 * smoothstep(0.08, 0.4, d.y);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 32, 20), material)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    this.group.add(this.dome)

    const { ground } = BASE_THEMES[faction].palette
    // open land outside the walls and the outer quarter: a frame, for the city's own channels lie under y = 0
    const soil = new THREE.MeshStandardMaterial({ color: new THREE.Color(ground).multiplyScalar(0.62), roughness: 1, name: 'city-land' })
    const w = LAYOUT.halfWidth
    const back = -LAYOUT.halfDepth
    const front = OUTER.z + OUTER.halfDepth
    const strips: THREE.BufferGeometry[] = []
    const strip = (x0: number, x1: number, z0: number, z1: number): void => {
      strips.push(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, -0.06, (z0 + z1) / 2))
    }
    strip(-420, 420, front, 420)
    strip(-420, 420, -420, back)
    strip(-420, -w, back, front)
    strip(w, 420, back, front)
    for (const g of strips) this.add(new THREE.Mesh(g, soil)).receiveShadow = true

    // three rings of hills, farther ones higher: they sink into the haze by themselves
    const rng = makeRng(seed * 911 + 7)
    const rock = new THREE.MeshStandardMaterial({ color: new THREE.Color(ground).lerp(new THREE.Color(BASE_THEMES[faction].palette.wall), 0.35).multiplyScalar(0.55), roughness: 1, flatShading: true, name: 'city-hills' })
    for (const [r, high] of [[135, 13], [190, 30], [260, 58]] as const) {
      const n = 72
      const phase = [rng() * 7, rng() * 7, rng() * 7]
      const pos: number[] = []
      const index: number[] = []
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2
        const k = 0.45 + 0.25 * Math.sin(a * 3 + phase[0]) + 0.2 * Math.sin(a * 7 + phase[1]) + 0.16 * Math.sin(a * 17 + phase[2])
        const y = Math.max(0.12, k) * high
        const [sx, sz] = [Math.sin(a), Math.cos(a)]
        pos.push(sx * r, -1, 20 + sz * r, sx * (r + high * 0.7), y * 0.55, 20 + sz * (r + high * 0.7), sx * (r + high * 1.5), y, 20 + sz * (r + high * 1.5))
        if (i < n) for (const j of [0, 1]) {
          const p = i * 3 + j
          index.push(p, p + 1, p + 3, p + 1, p + 4, p + 3)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setIndex(index)
      g.computeVertexNormals()
      const m = this.add(new THREE.Mesh(g, rock))
      rock.side = THREE.DoubleSide
      m.frustumCulled = false
    }
  }

  private add(m: THREE.Mesh): THREE.Mesh {
    this.land.push(m)
    this.group.add(m)
    return m
  }

  update(look: Readonly<AtmosphereLook>, time: number, camera: THREE.Vector3): void {
    const u = this.dome.material.uniforms
    u.uLow.value.setRGB(...look.fogColor)
    // deeper and bluer overhead than the light it gives
    u.uTop.value.setRGB(look.hemiSky[0] * 0.42, look.hemiSky[1] * 0.6, look.hemiSky[2] * 0.95).multiplyScalar(Math.min(1, look.hemiIntensity * 1.25))
    u.uSun.value.setRGB(...look.sunColor)
    u.uDir.value.set(...sunDirection(look.sunAzimuth, look.sunElevation))
    u.uMoon.value = look.moon
    u.uTime.value = time
    this.dome.position.copy(camera)
  }

  /** The dome as the light that comes from all round. Once an hour is reached, not every frame. */
  mirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const maker = new THREE.PMREMGenerator(renderer)
    const only = new THREE.Scene()
    const at = this.dome.position.clone()
    this.dome.position.set(0, 0, 0)
    only.add(this.dome)
    const next = maker.fromScene(only, 0.02, 1, RADIUS * 2)
    this.group.add(this.dome)
    this.dome.position.copy(at)
    maker.dispose()
    scene.environment = next.texture
    this.env?.dispose()
    this.env = next
  }

  dispose(): void {
    this.group.removeFromParent()
    this.dome.geometry.dispose()
    this.dome.material.dispose()
    const mats = new Set<THREE.Material>()
    for (const m of this.land) {
      m.geometry.dispose()
      mats.add(m.material as THREE.Material)
    }
    for (const m of mats) m.dispose()
    this.env?.dispose()
  }
}

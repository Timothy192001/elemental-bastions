// The signposts of a city in the scene, and the light on the ground where the waypoint is. Six draws for all the
// posts together; every part of a kind is one instanced mesh.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRng } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'
import type { CityMap, CityPlace } from './map.ts'
import type { Signpost } from './posts.ts'
import { POST, boardShape, nailShape, postHalf, postShapes } from './shapes.ts'
import { SHEET_NAMES, boardMaterial, freeMaterial, holdSurfaces } from './surfaces.ts'
import { NAV_THEMES } from './theme.ts'

export type NavQuality = 'low' | 'high'

export interface SignpostOptions {
  quality: NavQuality
  shadows: boolean
  groundAt: (x: number, z: number) => number
}

/** A board on its post, in world space, for finding what a tap means. */
export interface HungBoard {
  post: Signpost
  place: CityPlace
  from: THREE.Vector3
  to: THREE.Vector3
}

export const PICK = {
  /** Furthest a sign can be tapped from (m), and how much a finger may miss by: metres, and metres a metre away. */
  range: 26,
  miss: 0.05,
  spread: 0.012,
} as const

export class SignpostSet {
  readonly group = new THREE.Group()
  readonly boards: HungBoard[] = []
  private readonly freeing: (() => void)[] = []

  constructor(map: CityMap, posts: readonly Signpost[], o: SignpostOptions) {
    this.group.name = 'city-signposts'
    if (!posts.length) return
    const { faction } = map
    const fine = o.quality === 'high'
    const held = holdSurfaces(faction, fine ? 256 : 128)
    this.freeing.push(held.release)
    const { kit } = held
    const shapes = postShapes(faction)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, count: number, name: string): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(g, m, count)
      mesh.name = name
      mesh.castShadow = o.shadows
      mesh.receiveShadow = o.shadows
      this.group.add(mesh)
      this.freeing.push(() => {
        g.dispose()
        mesh.dispose()
      })
      return mesh
    }
    const turning = [
      add(shapes.stone, kit.stone, posts.length, 'signpost-foot'),
      add(shapes.wood, kit.wood, posts.length, 'signpost-post'),
      add(shapes.glow, kit.glow, posts.length, 'signpost-lamp'),
    ]
    turning[2].castShadow = false
    const count = posts.reduce((n, p) => n + p.boards.length, 0)
    const iron = add(shapes.iron, kit.iron, posts.length, 'signpost-iron')
    const vane = add(shapes.vane, kit.iron, posts.length, 'signpost-vane')
    const nails = count ? add(nailShape(), kit.iron, count * 2, 'signpost-nails') : null

    // One strip a name; a place past the sheet's end goes without a board.
    const names: string[] = []
    const strips = new Map<string, number>()
    const strip = (name: string): number => {
      let i = strips.get(name)
      if (i === undefined) {
        i = names.push(name) - 1
        strips.set(name, i)
      }
      return i
    }

    const rnd = makeRng(map.seed * 13 + 5)
    const at = new THREE.Matrix4()
    const m = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const euler = new THREE.Euler()
    const one = new THREE.Vector3(1, 1, 1)
    const half = postHalf(faction)
    const hung: THREE.BufferGeometry[] = []
    let n = 0
    posts.forEach((post, i) => {
      const y = o.groundAt(post.x, post.z)
      const size = new THREE.Vector3(post.scale, post.scale, post.scale)
      const foot = new THREE.Vector3(post.x, y, post.z)
      const leaning = (yaw: number): THREE.Matrix4 => at.compose(foot, turn.setFromEuler(euler.set(post.lean, yaw, -post.lean * 0.7, 'XZY')), size)
      leaning(post.yaw)
      for (const mesh of [...turning, iron]) mesh.setMatrixAt(i, at)
      // The lean is the ground's, not the post's: turning the post does not turn it.
      vane.setMatrixAt(i, leaning(0))
      const tone = 0.86 + rnd() * 0.28
      const colour = new THREE.Color(tone, tone * (0.98 + rnd() * 0.04), tone * (0.95 + rnd() * 0.06))
      for (const mesh of [turning[0], turning[1]]) mesh.setColorAt(i, colour)
      // The nearest place hangs highest; boards sit on the side of the post they face.
      const world = leaning(0).clone()
      post.boards.forEach((b, k) => {
        const cell = strip(b.place.name)
        if (cell >= SHEET_NAMES) return
        const up = POST.board + (post.boards.length - 1 - k) * POST.step + Math.max(0, 5 - post.boards.length) * POST.step
        const length = POST.length * (0.94 + rnd() * 0.1)
        // +x is where a board points; yaw 0 is +z.
        const yaw = b.yaw - Math.PI / 2
        const tilt = (rnd() - 0.5) * 0.035
        turn.setFromEuler(euler.set(0, yaw, tilt, 'YXZ'))
        const out = half + POST.thick / 2 - 0.006
        const side = (post.x * 7 + k) % 2 < 1 ? 1 : -1
        const hang = new THREE.Vector3(Math.sin(yaw) * out * side, up, Math.cos(yaw) * out * side)
        m.compose(hang, turn, one).premultiply(world)
        const g = boardShape(cell, length)
        g.applyMatrix4(m)
        const paint = 0.84 + rnd() * 0.26
        g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(paint), 3))
        hung.push(g)
        this.boards.push({ post, place: b.place, from: new THREE.Vector3(0, 0, 0).applyMatrix4(m), to: new THREE.Vector3(length, 0, 0).applyMatrix4(m) })
        if (nails) {
          nails.setMatrixAt(n++, m)
          nails.setMatrixAt(n++, at.copy(m).multiply(new THREE.Matrix4().makeRotationY(Math.PI)))
        }
      })
    })
    if (nails) nails.count = n
    for (const mesh of this.group.children) if (mesh instanceof THREE.InstancedMesh) mesh.computeBoundingSphere()

    if (hung.length) {
      const g = mergeGeometries(hung)
      for (const h of hung) h.dispose()
      const mat = boardMaterial(names, faction, kit.timber, fine ? 1024 : 512)
      const mesh = new THREE.Mesh(g, mat)
      mesh.name = 'signpost-boards'
      mesh.castShadow = mesh.receiveShadow = o.shadows
      this.group.add(mesh)
      this.freeing.push(() => {
        g.dispose()
        freeMaterial(mat)
      })
    }
    this.group.traverse((c) => {
      c.matrixAutoUpdate = false
    })
  }

  /** The board a ray means, forgiving a finger's width; null when it is at none. The nearest of those it could be. */
  pick(ray: THREE.Ray): HungBoard | null {
    let best: HungBoard | null = null
    let bestMiss = 1
    const on = new THREE.Vector3()
    for (const b of this.boards) {
      const far = ray.origin.distanceTo(b.from)
      if (far > PICK.range) continue
      const d = Math.sqrt(Math.max(0, ray.distanceSqToSegment(b.from, b.to, on))) // dead on rounds below zero
      if (on.dot(ray.direction) < ray.origin.dot(ray.direction)) continue
      const miss = d / (POST.height / 2 + PICK.miss + far * PICK.spread)
      if (miss < bestMiss) {
        best = b
        bestMiss = miss
      }
    }
    return best
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const f of this.freeing.splice(0)) f()
    this.group.clear()
    this.boards.length = 0
  }
}

/** A ring of light on the ground at the waypoint, and a thin shaft over it that is seen above the roofs. */
export class WaypointLight {
  readonly group = new THREE.Group()
  private readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly shaft: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>
  private readonly time = { value: 0 }
  private readonly still: boolean

  constructor(reduceMotion: boolean) {
    this.still = reduceMotion
    this.group.name = 'waypoint-light'
    this.group.visible = false
    const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const
    const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
    const color = { value: new THREE.Color() }
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      ...common, uniforms: { uColor: color, uTime: this.time }, vertexShader, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uTime;
        float band(float r, float at, float w){ return smoothstep(w, 0.0, abs(r - at)); }
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
          float cut = smoothstep(0.03, 0.06, abs(sin(a * 2.0)));
          float ticks = band(r, 0.7, 0.035) * smoothstep(0.75, 0.9, sin(a * 24.0));
          float wave = fract(uTime * 0.45);
          float v = band(r, 0.82, 0.03) * cut + ticks * 0.7 + band(r, 0.52, 0.018) * 0.6 + band(r, wave * 0.8, 0.05) * (1.0 - wave) * 0.5 + (1.0 - smoothstep(0.0, 0.85, r)) * 0.12;
          gl_FragColor = vec4(uColor * v, v);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 26, 14, 1, true).translate(0, 13, 0), new THREE.ShaderMaterial({
      ...common, side: THREE.DoubleSide, uniforms: { uColor: color, uTime: this.time },
      vertexShader: `varying vec2 vUv; varying float vFace; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vUv; varying float vFace; uniform vec3 uColor; uniform float uTime;
        void main(){
          float v = pow(1.0 - vUv.y, 1.6) * smoothstep(0.05, 0.95, vFace) * (0.26 + 0.05 * sin(vUv.y * 30.0 - uTime * 2.0));
          gl_FragColor = vec4(uColor * v, v);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    this.ring.renderOrder = 2
    this.shaft.renderOrder = 3
    this.group.add(this.ring, this.shaft)
  }

  show(at: Point | null, y: number, color: number): void {
    this.group.visible = at !== null
    if (!at) return
    this.group.position.set(at.x, y + 0.03, at.z)
    ;(this.ring.material.uniforms.uColor.value as THREE.Color).setHex(color)
  }

  update(dt: number): void {
    if (this.group.visible && !this.still) this.time.value = (this.time.value + dt) % 1000
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.ring, this.shaft]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}

export const waypointColour = (map: CityMap): number => NAV_THEMES[map.faction].accent

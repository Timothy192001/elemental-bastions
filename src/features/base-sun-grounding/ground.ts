// The yard's shadows as they are drawn: a picture of the ground from above, painted again only when the sun or the yard has
// changed, laid over the ground as one thin dark sheet; and everybody's own shadow, a figure lying away from the sun.
// Two draw calls a frame, no light and no shadow map.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { buildShapes, type BaseCollider, type Shape } from '../../bases/walker/index.ts'
import { Footing, SUN, shadowBodies, slopeOf, stepOf, type Slope } from './rules.ts'

const cut = (pts: Shape['pts']): number[][] => THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), [])

const READ = /* glsl */ `
uniform sampler2D tShade;
uniform vec3 uField; // middle x, middle z, half
float shadeAt(vec2 w) {
  vec2 e = abs(w - uField.xy) / uField.z;
  vec2 uv = vec2(0.5) + (w - uField.xy) / (2.0 * uField.z);
  // four looks a pixel apart: the picture's stairs become a soft edge
  float s = texture2D(tShade, uv + vec2(0.7, 0.3) * ${(1 / SUN.pixels).toFixed(7)}).r + texture2D(tShade, uv + vec2(-0.3, 0.7) * ${(1 / SUN.pixels).toFixed(7)}).r
    + texture2D(tShade, uv + vec2(-0.7, -0.3) * ${(1 / SUN.pixels).toFixed(7)}).r + texture2D(tShade, uv + vec2(0.3, -0.7) * ${(1 / SUN.pixels).toFixed(7)}).r;
  return s * 0.25 * (1.0 - smoothstep(0.88, 1.0, max(e.x, e.y))) * (1.0 - smoothstep(${SUN.gate.toFixed(1)}, ${(SUN.gate + 2).toFixed(1)}, w.y));
}
`
const INK = 'vec3(0.012, 0.018, 0.04)'
const sheet = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } as const

export class SunGrounding {
  /** for checks: how often the ground was painted, how many corners it has, how many people have a shadow */
  readonly made = { painted: 0, corners: 0, people: 0 }
  private readonly world: CityWorld
  private readonly target = new THREE.WebGLRenderTarget(SUN.pixels, SUN.pixels, {
    format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  })
  private readonly shared = { tShade: { value: this.target.texture }, uField: { value: new THREE.Vector3(0, 0, SUN.half) }, uSlope: { value: new THREE.Vector2() }, uDark: { value: 0 } }
  private readonly bodies: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly press = new THREE.Scene()
  private readonly eye = new THREE.Camera()
  private readonly ground: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly people: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly at: THREE.InstancedBufferAttribute
  private readonly slope: Slope = { x: 0, z: 0, dark: 0 }
  private readonly footing = new Footing()
  private readonly clear = new THREE.Color()
  private sun: THREE.DirectionalLight | null = null
  /** the view the drawn yard was gathered in; null = gather it anew */
  private standing: CityWorld['view'] | null = null
  private heard: readonly BaseCollider[] | null = null
  private stale = true

  constructor(world: CityWorld) {
    this.world = world
    this.target.texture.anisotropy = 2
    const { shared } = this
    this.bodies = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      name: 'base-sun-bodies', uniforms: { uField: shared.uField, uSlope: shared.uSlope }, side: THREE.DoubleSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
      vertexShader: 'uniform vec3 uField; uniform vec2 uSlope; void main() { gl_Position = vec4((position.xz + uSlope * position.y - uField.xy) / uField.z, 0.0, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    }))
    this.bodies.frustumCulled = false
    this.press.add(this.bodies)

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(SUN.half * 2, SUN.half * 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      name: 'base-sun-ground', uniforms: shared, ...sheet,
      vertexShader: 'varying vec2 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${READ}uniform float uDark; varying vec2 vW; void main() { gl_FragColor = vec4(${INK}, uDark * shadeAt(vW)); }`,
    }))
    this.ground.name = 'base-sun-ground'
    this.ground.frustumCulled = false
    this.ground.renderOrder = 0.5

    const quad = new THREE.InstancedBufferGeometry()
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.12, 0, 0.5, -0.12, 0, 0.5, 1.9, 0, -0.5, 1.9, 0]), 3))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    // x, y of the floor, z, height off it
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(SUN.people * 4), 4)
    this.at.setUsage(THREE.DynamicDrawUsage)
    quad.setAttribute('aAt', this.at)
    quad.instanceCount = 0
    this.people = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      name: 'base-sun-people', uniforms: shared, ...sheet, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aAt;
        uniform vec2 uSlope;
        varying vec2 vP;
        varying vec4 vW;
        void main() {
          vP = position.xy;
          float far = max(0.0001, length(uSlope));
          vec2 away = uSlope / far;
          // up on the ramparts there is little room for it
          float reach = aAt.y > 1.0 ? min(far, 0.6) : far;
          vec2 w = aAt.xz + away * reach * (position.y + aAt.w) + vec2(-away.y, away.x) * position.x;
          vW = vec4(w, aAt.y, clamp(1.0 - aAt.w / 4.0, 0.0, 1.0) * (1.0 - smoothstep(${(SUN.far * 0.7).toFixed(1)}, ${SUN.far.toFixed(1)}, distance(aAt.xyz, cameraPosition))));
          gl_Position = projectionMatrix * viewMatrix * vec4(w.x, aAt.y + 0.034, w.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${READ}
        uniform float uDark;
        varying vec2 vP; // metres across the figure and up it
        varying vec4 vW;
        float limb(vec2 p, vec2 a, vec2 b, float r) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)) - r; }
        void main() {
          vec2 p = vec2(abs(vP.x), vP.y);
          float d = limb(p, vec2(0.13, 0.0), vec2(0.09, 0.85), 0.085);
          d = min(d, limb(p, vec2(0.05, 0.95), vec2(0.09, 1.32), 0.14));
          d = min(d, limb(p, vec2(0.31, 0.86), vec2(0.22, 1.34), 0.055));
          d = min(d, limb(p, vec2(0.0, 1.5), vec2(0.0, 1.62), 0.115));
          // sharp at the boots, softer the further it falls
          float soft = 0.02 + 0.05 * clamp(vP.y, 0.0, 1.8);
          float lit = vW.z > 1.0 ? 1.0 : 1.0 - shadeAt(vW.xy);
          gl_FragColor = vec4(${INK}, uDark * 1.15 * vW.w * lit * (1.0 - smoothstep(-soft, soft, d)));
        }`,
    }))
    this.people.name = 'base-sun-people'
    this.people.frustumCulled = false
    this.people.renderOrder = 0.6
    world.scene.add(this.ground, this.people)
  }

  /** The yard has changed: something was built or taken down, or it is another yard. */
  touch(): void { this.standing = null }

  /** What the walker has just been told stands there: the city's own, and what other features put beside it. */
  hear(all: readonly BaseCollider[]): void {
    this.heard = all
    this.standing = null
  }

  /** Each frame, after the city's own: the same renderer that is about to draw it. */
  update(dt: number, player: { x: number; y?: number; z: number }, renderer: THREE.WebGLRenderer): void {
    const { world, shared, slope } = this
    const sun = (this.sun ??= world.scene.getObjectByName('city-sun') as THREE.DirectionalLight | null)
    if (!sun) return
    const p = sun.position
    const t = sun.target.position
    const { x: wasX, z: wasZ } = slope
    slopeOf(p.x - t.x, p.y - t.y, p.z - t.z, world['air'].look.moon, slope)
    // (what is drawn keeps the slope it was painted with until the sun has really moved)
    if (!this.stale && Math.abs(slope.x - wasX) + Math.abs(slope.z - wasZ) < SUN.moved) {
      slope.x = wasX
      slope.z = wasZ
    } else this.stale = true
    shared.uDark.value = slope.dark
    this.ground.visible = this.people.visible = slope.dark > 0.004
    if (!this.ground.visible) return

    const field = shared.uField.value
    const cx = stepOf(player.x, field.x)
    const cz = stepOf(player.z, field.y)
    if (this.standing !== world.view) this.gather()
    if (cx !== field.x || cz !== field.y) this.stale = true
    if (this.stale) {
      this.stale = false
      field.set(cx, cz, SUN.half)
      shared.uSlope.value.set(slope.x, slope.z)
      this.ground.position.set(cx, 0.03, cz)
      this.paint(renderer)
    }
    this.place(dt, player)
  }

  info(): { painted: number; corners: number; people: number; dark: number } {
    return { ...this.made, dark: this.slope.dark }
  }

  dispose(): void {
    for (const m of [this.ground, this.people, this.bodies]) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
    this.target.dispose()
  }

  private gather(): void {
    const { world } = this
    this.standing = world.view
    this.stale = true
    const { walls } = world.plan.layout
    const raid = world.view === 'defend'
    const shapes = buildShapes((!raid && this.heard) || world.colliders())
    // the ramparts of a raid are not among them: their walls stand where the base's own do
    if (raid) shapes.push(...buildShapes(walls.segments.map((s) => ({ kind: 'poly', points: s.area.map((q) => [q.x, q.z] as const), height: walls.height * 0.8 }))))
    const corners = shadowBodies(shapes, walls.gateOpening, cut)
    this.made.corners = corners.length / 3
    this.bodies.geometry.dispose()
    this.bodies.geometry = new THREE.BufferGeometry()
    this.bodies.geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3))
  }

  private paint(renderer: THREE.WebGLRenderer): void {
    const was = renderer.getRenderTarget()
    const alpha = renderer.getClearAlpha()
    const { autoClear } = renderer
    renderer.getClearColor(this.clear)
    renderer.setRenderTarget(this.target)
    renderer.setClearColor(0x000000, 1)
    renderer.autoClear = true
    renderer.render(this.press, this.eye)
    renderer.setRenderTarget(was)
    renderer.setClearColor(this.clear, alpha)
    renderer.autoClear = autoClear
    this.made.painted++
  }

  private place(dt: number, player: { x: number; y?: number; z: number }): void {
    const { at, world } = this
    const a = at.array
    const up = this.footing.step(player.y ?? 0, dt)
    a[0] = player.x
    a[1] = this.footing.y
    a[2] = player.z
    a[3] = Math.max(0, up)
    let n = 1
    const about = world['active'].citizens?.citizens
    if (about) for (const c of about) {
      if (n >= SUN.people) break
      const dx = c.x - player.x
      const dz = c.z - player.z
      if (dx * dx + dz * dz > SUN.far * SUN.far) continue
      a[n * 4] = c.x
      a[n * 4 + 1] = world.floor.drawn(c.x, c.z)
      a[n * 4 + 2] = c.z
      a[n * 4 + 3] = 0
      n++
    }
    this.people.geometry.instanceCount = n
    this.made.people = n
    at.needsUpdate = true
  }
}

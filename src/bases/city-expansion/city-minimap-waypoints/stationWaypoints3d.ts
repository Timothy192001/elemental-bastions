// A medallion with the station's sign floating over each station, a slowly turning gem under it. Out of the way when one
// gets there: they fade as the player comes near, and what a building hides only shimmers through.
//
// Four draw calls and two programs whatever the city, all in the scene from the start, so nothing is compiled when the
// city grows or a siege begins. No lights.
import * as THREE from 'three'
import { FACTION_COLORS } from '../../core/index.ts'
import { STATION_KINDS, type CityPlan, type Station } from './cityPlan.ts'
import { cssColor, drawIcon } from './icons.ts'
import { WAYPOINT, inSiege, waypointAlpha, waypointSize } from './rules.ts'

/** The most stations a plan can have markers for. */
export const MOST_WAYPOINTS = 24
const CELL = 128
const COLS = 4
const ROWS = 2

const SIGN_VERT = /* glsl */ `
attribute vec4 aAt; // where, and how large
attribute vec2 aLook; // which sign, how much it shows
varying vec2 vUv;
varying float vShow;
void main() {
  vShow = aLook.y;
  vUv = (uv + vec2(mod(aLook.x, ${COLS}.0), ${ROWS - 1}.0 - floor(aLook.x / ${COLS}.0))) / vec2(${COLS}.0, ${ROWS}.0);
  vec4 p = viewMatrix * modelMatrix * vec4(aAt.xyz, 1.0);
  p.xy += position.xy * aAt.w;
  gl_Position = projectionMatrix * p;
}`
const SIGN_FRAG = /* glsl */ `
uniform sampler2D uSigns;
uniform float uShare;
varying vec2 vUv;
varying float vShow;
void main() {
  vec4 c = texture2D(uSigns, vUv);
  gl_FragColor = vec4(c.rgb, c.a * vShow * uShare);
  if (gl_FragColor.a < 0.004) discard;
  #include <colorspace_fragment>
}`
const GEM_VERT = /* glsl */ `
attribute vec4 aAt;
attribute vec2 aLook;
uniform float uTurn;
varying float vShow;
varying float vLit;
void main() {
  vShow = aLook.y;
  float a = uTurn + aLook.x;
  mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec3 p = position;
  vec3 n = normal;
  p.xz = turn * p.xz;
  n.xz = turn * n.xz;
  vLit = 0.62 + 0.38 * dot(normalize(n), normalize(vec3(0.4, 0.8, 0.45)));
  vec4 at = modelMatrix * vec4(aAt.xyz + (p + vec3(0.0, -0.78, 0.0)) * aAt.w, 1.0);
  gl_Position = projectionMatrix * viewMatrix * at;
}`
const GEM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uShare;
varying float vShow;
varying float vLit;
void main() {
  gl_FragColor = vec4(uColor * vLit, 0.9 * vShow * uShare);
  if (gl_FragColor.a < 0.004) discard;
  #include <colorspace_fragment>
}`

export class StationWaypoints3d {
  readonly group = new THREE.Group()
  private stations: readonly Station[] = []
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(MOST_WAYPOINTS * 4), 4)
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MOST_WAYPOINTS * 2), 2)
  private readonly show = new Float32Array(MOST_WAYPOINTS)
  private readonly picture = document.createElement('canvas')
  private readonly signs: THREE.CanvasTexture
  private readonly color = { value: new THREE.Color() }
  private readonly turn = { value: 0 }
  private readonly geometries: THREE.InstancedBufferGeometry[] = []
  private readonly materials: THREE.ShaderMaterial[] = []

  constructor(plan: CityPlan) {
    this.group.name = 'station-waypoints'
    this.picture.width = CELL * COLS
    this.picture.height = CELL * ROWS
    this.signs = new THREE.CanvasTexture(this.picture)
    this.signs.colorSpace = THREE.SRGBColorSpace
    this.signs.anisotropy = 4
    this.at.setUsage(THREE.DynamicDrawUsage)
    this.look.setUsage(THREE.DynamicDrawUsage)

    const sign = this.instanced(new THREE.PlaneGeometry(1, 1))
    const gem = this.instanced(new THREE.OctahedronGeometry(0.13).scale(1, 1.5, 1))
    // first what is behind something, faintly, then what is in the open
    for (const [share, depthFunc, order] of [[WAYPOINT.behind, THREE.GreaterDepth, 3], [1, THREE.LessEqualDepth, 4]] as const) {
      const uShare = { value: share }
      const common = { transparent: true, depthWrite: false, depthFunc } as const
      this.add(gem, new THREE.ShaderMaterial({ ...common, vertexShader: GEM_VERT, fragmentShader: GEM_FRAG, uniforms: { uShare, uColor: this.color, uTurn: this.turn } }), order)
      this.add(sign, new THREE.ShaderMaterial({ ...common, vertexShader: SIGN_VERT, fragmentShader: SIGN_FRAG, uniforms: { uShare, uSigns: { value: this.signs } } }), order)
    }
    this.setPlan(plan)
  }

  private instanced(from: THREE.BufferGeometry): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry()
    g.index = from.index
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, from.getAttribute(name))
    g.setAttribute('aAt', this.at)
    g.setAttribute('aLook', this.look)
    this.geometries.push(g)
    return g
  }

  private add(geometry: THREE.InstancedBufferGeometry, material: THREE.ShaderMaterial, order: number): void {
    const m = new THREE.Mesh(geometry, material)
    m.frustumCulled = false
    m.renderOrder = order
    this.materials.push(material)
    this.group.add(m)
  }

  /** Another city, or the same one grown. */
  setPlan(plan: CityPlan): void {
    this.stations = plan.stations.slice(0, MOST_WAYPOINTS)
    // they come up gently at their new places
    this.show.fill(0)
    for (const g of this.geometries) g.instanceCount = this.stations.length
    const tone = FACTION_COLORS[plan.faction].accent
    this.color.value.setHex(tone)
    const g = this.picture.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, this.picture.width, this.picture.height)
    STATION_KINDS.forEach((kind, i) => {
      const x = ((i % COLS) + 0.5) * CELL
      const y = (Math.floor(i / COLS) + 0.5) * CELL
      g.beginPath()
      g.arc(x, y, CELL * 0.43, 0, Math.PI * 2)
      g.fillStyle = 'rgba(16, 19, 27, 0.8)'
      g.fill()
      g.lineWidth = 6
      g.strokeStyle = cssColor(tone)
      g.stroke()
      drawIcon(g, kind, x, y, CELL * 0.52, '#fffaf0', 2.2)
    })
    this.signs.needsUpdate = true
  }

  /** Once a frame: the player's place in the plan's own frame, and how far the picture is taken from. */
  update(dt: number, time: number, player: { x: number; y: number; z: number }, siege: boolean, still: boolean): void {
    const ease = 1 - Math.exp(-WAYPOINT.ease * dt)
    this.turn.value = still ? 0.4 : (time * 0.8) % (Math.PI * 2)
    this.stations.forEach((s, i) => {
      const d = Math.hypot(s.x - player.x, s.y - player.y, s.z - player.z)
      const want = siege && !inSiege(s.kind) ? 0 : waypointAlpha(d)
      this.show[i] += (want - this.show[i]) * ease
      const size = waypointSize(d)
      const bob = still ? 0 : Math.sin(time * 1.6 + i * 1.7) * WAYPOINT.bob
      // (grown with distance it grows upward, not into the ground)
      this.at.setXYZW(i, s.x, s.y + WAYPOINT.height + (size - WAYPOINT.size) / 2 + bob, s.z, size)
      this.look.setXY(i, STATION_KINDS.indexOf(s.kind), this.show[i])
    })
    this.at.needsUpdate = true
    this.look.needsUpdate = true
  }

  /** How much of each marker shows now, by the station's id. */
  info(): Record<string, number> {
    return Object.fromEntries(this.stations.map((s, i) => [s.id, this.show[i]]))
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    this.signs.dispose()
  }
}

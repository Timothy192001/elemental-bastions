// Build mode in 3D: the city, the grid, the piece in hand as a ghost (green where it fits, red where it does not), the
// picked piece's frame, and the camera that looks down on it all. Reads the controller; decides nothing.
import * as THREE from 'three'
import { MAX_PIECE_LEVEL, PIECES, type PieceKind } from './catalog.ts'
import { BaseCity, ShapeShelf, type BaseCityOptions } from './city.ts'
import type { BaseBuilderController } from './controller.ts'
import { CELL, PLOT_HALF, pieceRoll, pieceSpots, spotOf, type PieceSpot } from './layout-state.ts'

export const GHOST_COLORS = { valid: 0x4ddf7a, blocked: 0xff4a3d, picked: 0xffcf6b } as const
const MOST_PADS = 48

export const BUILD_CAMERA = {
  fov: 38,
  near: 1,
  far: 400,
  minDistance: 16,
  maxDistance: 105,
  /** Radians above the ground, near and far. */
  lowPitch: 0.72,
  highPitch: 1.02,
} as const

export interface BaseBuilderViewOptions extends BaseCityOptions {
  /** Draws the little pictures of the pieces; without it `thumbnail` gives null. */
  renderer?: THREE.WebGLRenderer
}

const ray = new THREE.Raycaster()
const ndc = new THREE.Vector2()
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const v = new THREE.Vector3()
const m = new THREE.Matrix4()
const inverse = new THREE.Matrix4()
const box = new THREE.Box3()
const localRay = new THREE.Ray()

export class BaseBuilderView {
  /** Put this in the scene, and turn or move it as you like. */
  readonly group = new THREE.Group()
  readonly camera = new THREE.PerspectiveCamera(BUILD_CAMERA.fov, 2, BUILD_CAMERA.near, BUILD_CAMERA.far)
  readonly city: BaseCity
  private readonly control: BaseBuilderController
  private readonly renderer: THREE.WebGLRenderer | null
  private readonly tools = new THREE.Group()
  private grid: THREE.LineSegments | null = null
  private gridLevel = -1
  private readonly gridLook = new THREE.LineBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.2, depthWrite: false })
  private readonly pads: THREE.InstancedMesh
  private readonly ghost: THREE.Mesh
  private readonly ghostDepth: THREE.Mesh
  private readonly ghostLook: THREE.ShaderMaterial
  private readonly frame: THREE.LineSegments
  private readonly shapes = new ShapeShelf()
  private shapesOf = ''
  private readonly stop: () => void
  private readonly pictures = new Map<string, string>()
  private readonly aim = new THREE.Vector3(0, 0, 2)
  private yaw = 0.62
  private wantYaw = 0.62
  private distance = 62
  private wantDistance = 62
  private time = 0

  constructor(control: BaseBuilderController, options: BaseBuilderViewOptions = {}) {
    this.control = control
    this.renderer = options.renderer ?? null
    this.city = new BaseCity(control.layout, options)
    this.group.name = 'base-builder'
    this.tools.name = 'build-tools'
    this.group.add(this.city.group, this.tools)

    this.pads = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL * 0.92, CELL * 0.92).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), MOST_PADS,
    )
    this.pads.setColorAt(0, new THREE.Color())
    this.pads.frustumCulled = false
    this.pads.renderOrder = 2

    this.ghostLook = new THREE.ShaderMaterial({
      name: 'base-builder-ghost', transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal; vV = -p.xyz; vY = position.y;
  gl_Position = projectionMatrix * p;
}`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY;
void main() {
  vec3 n = normalize(vN);
  float rim = 1.0 - abs(dot(n, normalize(vV)));
  float lit = 0.4 + 0.6 * max(0.0, dot(n, normalize(vec3(0.3, 0.8, 0.5))));
  float line = smoothstep(0.9, 1.0, sin(vY * 4.0 - uTime * 3.0));
  gl_FragColor = vec4(uColor * (lit + rim * 0.5 + line * 0.25), 0.6 + rim * 0.25);
  #include <colorspace_fragment>
}`,
    })
    this.ghostDepth = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false }))
    this.ghost = new THREE.Mesh(this.ghostDepth.geometry, this.ghostLook)
    this.ghostDepth.renderOrder = 3
    this.ghost.renderOrder = 4
    this.frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: GHOST_COLORS.picked, toneMapped: false }))
    this.tools.add(this.pads, this.ghostDepth, this.ghost, this.frame)

    this.stop = control.subscribe(() => this.sync())
    this.sync()
    this.placeCamera()
  }

  /** Show or hide grid, ghost and frames: the city itself stays. */
  setBuilding(on: boolean): void {
    this.tools.visible = on
  }

  private sync(): void {
    const { layout, selected } = this.control
    const ghost = this.control.ghost
    this.city.setLayout(layout, ghost?.moving ?? null)

    if (this.gridLevel !== layout.plotLevel) {
      this.gridLevel = layout.plotLevel
      this.grid?.geometry.dispose()
      this.grid?.removeFromParent()
      this.grid = new THREE.LineSegments(gridGeometry(PLOT_HALF[layout.plotLevel]), this.gridLook)
      this.grid.renderOrder = 1
      this.tools.add(this.grid)
    }
    this.gridLook.opacity = ghost ? 0.42 : 0.16

    // The ghost and the cells under it.
    this.ghost.visible = this.ghostDepth.visible = ghost !== null
    let pads = 0
    const pad = (x: number, z: number, color: number): void => {
      if (pads >= MOST_PADS) return
      this.pads.setMatrixAt(pads, m.makeTranslation((x + 0.5) * CELL, 0.07, (z + 0.5) * CELL))
      this.pads.setColorAt(pads++, tint.set(color))
    }
    if (ghost) {
      const key = layout.faction
      if (key !== this.shapesOf) this.shapes.clear()
      this.shapesOf = key
      const id = ghost.moving ?? layout.nextId
      const s = spotOf(layout, { id, kind: ghost.kind, x: ghost.x, z: ghost.z, turn: ghost.turn, level: ghost.level })
      const shape = this.shapes.get(layout.faction, s.kind, s.level, s.variant)
      for (const mesh of [this.ghost, this.ghostDepth]) {
        mesh.geometry = shape
        mesh.position.set(s.x, 0.02, s.z)
        mesh.rotation.y = s.yaw
      }
      ;(this.ghostLook.uniforms.uColor.value as THREE.Color).set(ghost.blocked ? GHOST_COLORS.blocked : GHOST_COLORS.valid)
      for (const c of ghost.check.cells) pad(c.x, c.z, c.free && ghost.check.ok ? GHOST_COLORS.valid : c.free ? GHOST_COLORS.picked : GHOST_COLORS.blocked)
    }
    this.frame.visible = !ghost && selected !== null
    if (!ghost && selected) {
      const s = spotOf(layout, selected)
      const h = PIECES[selected.kind].height + 0.6
      this.frame.position.set(s.x, h / 2, s.z)
      this.frame.scale.set(s.width, h, s.depth)
      for (let i = 0; i < s.width / CELL; i++) for (let j = 0; j < s.depth / CELL; j++) pad(selected.x + i, selected.z + j, GHOST_COLORS.picked)
    }
    this.pads.count = pads
    this.pads.visible = pads > 0
    this.pads.instanceMatrix.needsUpdate = true
    this.pads.instanceColor!.needsUpdate = true
  }

  // ---------- pointing ----------

  private cast(nx: number, ny: number): void {
    this.group.updateWorldMatrix(true, false)
    ray.setFromCamera(ndc.set(nx, ny), this.camera)
    localRay.copy(ray.ray).applyMatrix4(inverse.copy(this.group.matrixWorld).invert())
  }

  /** The spot on the ground under a point of the picture (-1..1 both ways), in cells, or null off into the sky. */
  groundAt(nx: number, ny: number): { x: number; z: number } | null {
    this.cast(nx, ny)
    return localRay.intersectPlane(ground, v) ? { x: v.x / CELL, z: v.z / CELL } : null
  }

  private hits(s: PieceSpot): number {
    box.min.set(s.x - s.width / 2, 0, s.z - s.depth / 2)
    box.max.set(s.x + s.width / 2, s.height, s.z + s.depth / 2)
    return localRay.intersectBox(box, v) ? localRay.origin.distanceTo(v) : Infinity
  }

  /** The standing piece under a point of the picture, or null. */
  pieceAt(nx: number, ny: number): number | null {
    this.cast(nx, ny)
    let best: number | null = null
    let near = Infinity
    for (const s of pieceSpots(this.control.layout)) {
      const d = this.hits(s)
      if (d < near) {
        near = d
        best = s.id
      }
    }
    return best
  }

  /** Whether that point is on the piece in hand. */
  overGhost(nx: number, ny: number): boolean {
    const g = this.control.ghost
    if (!g) return false
    this.cast(nx, ny)
    const s = spotOf(this.control.layout, { id: 0, kind: g.kind, x: g.x, z: g.z, turn: g.turn, level: g.level })
    return this.hits({ ...s, width: s.width + 1, depth: s.depth + 1 }) < Infinity
  }

  // ---------- the camera ----------

  /** The picture's size, and how many of its pixels the HUD covers at the top and the bottom. */
  resize(width: number, height: number, top = 0, bottom = 0): void {
    this.camera.aspect = width / Math.max(1, height)
    this.camera.setViewOffset(width, height, 0, (bottom - top) / 2, width, height)
    this.camera.updateProjectionMatrix()
  }

  /** Drag the ground from one point of the picture to another. */
  pan(fromX: number, fromY: number, toX: number, toY: number): void {
    const a = this.groundAt(fromX, fromY)
    const b = this.groundAt(toX, toY)
    if (a && b) this.lookAt(this.aim.x / CELL + Math.max(-12, Math.min(12, a.x - b.x)), this.aim.z / CELL + Math.max(-12, Math.min(12, a.z - b.z)))
  }

  lookAt(x: number, z: number): void {
    const h = PLOT_HALF[this.control.layout.plotLevel]
    const hold = (n: number): number => Math.max(-h, Math.min(h, n)) * CELL
    this.aim.set(hold(x), 0, hold(z))
    this.placeCamera()
  }

  /** What the camera looks at, in cells. */
  get centre(): { x: number; z: number } {
    return { x: this.aim.x / CELL, z: this.aim.z / CELL }
  }

  /** The way the camera faces, as the nearest quarter turn: up on the screen, for arrow keys. */
  get facing(): number {
    return ((Math.round((this.yaw + Math.PI) / (Math.PI / 2)) % 4) + 4) % 4
  }

  /** Closer below 1, farther above. */
  zoom(k: number): void {
    this.wantDistance = Math.max(BUILD_CAMERA.minDistance, Math.min(BUILD_CAMERA.maxDistance, this.wantDistance * k))
  }

  turn(radians: number): void {
    this.wantYaw += radians
  }

  private placeCamera(): void {
    const t = (this.distance - BUILD_CAMERA.minDistance) / (BUILD_CAMERA.maxDistance - BUILD_CAMERA.minDistance)
    const pitch = BUILD_CAMERA.lowPitch + (BUILD_CAMERA.highPitch - BUILD_CAMERA.lowPitch) * t
    const flat = Math.cos(pitch) * this.distance
    v.set(this.aim.x + Math.sin(this.yaw) * flat, Math.sin(pitch) * this.distance, this.aim.z + Math.cos(this.yaw) * flat)
    this.group.updateWorldMatrix(true, false)
    this.camera.position.copy(this.group.localToWorld(v))
    this.camera.lookAt(this.group.localToWorld(v.copy(this.aim)))
    this.camera.updateMatrixWorld()
  }

  /** Once a frame while building; `dt` in seconds. */
  update(dt: number): void {
    this.time += dt
    this.ghostLook.uniforms.uTime.value = this.time
    const k = 1 - Math.exp(-dt * 11)
    this.yaw += (this.wantYaw - this.yaw) * k
    this.distance += (this.wantDistance - this.distance) * k
    this.placeCamera()
    this.city.update(this.camera.position)
  }

  // ---------- pictures for the HUD ----------

  /** A small picture of a piece in the base's own style, as a data address. Drawn once and kept. */
  thumbnail(kind: PieceKind, size = 144): string | null {
    const renderer = this.renderer
    if (!renderer) return null
    const { faction, seed } = this.control.layout
    const key = `${faction}|${seed}|${kind}|${size}`
    const kept = this.pictures.get(key)
    if (kept) return kept
    const shelf = new ShapeShelf()
    const shape = shelf.get(faction, kind, MAX_PIECE_LEVEL - 2, Math.floor(pieceRoll(seed, 1) * PIECES[kind].variants))
    const scene = new THREE.Scene()
    scene.add(new THREE.Mesh(shape, this.city.material))
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x8a7458, 2.4))
    const sun = new THREE.DirectionalLight(0xfff0d8, 3.4)
    sun.position.set(-3, 5, 6)
    scene.add(sun)
    const { center, radius } = shape.boundingSphere!
    const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 200)
    camera.position.copy(center).addScaledVector(v.set(0.62, 0.42, 1).normalize(), radius * 4.3)
    camera.lookAt(center)
    const target = new THREE.WebGLRenderTarget(size, size, { samples: 4 })
    const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() }
    const pixels = new Uint8Array(size * size * 4)
    renderer.setRenderTarget(target)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels)
    renderer.setRenderTarget(before.target)
    renderer.setClearColor(before.color, before.alpha)
    target.dispose()
    sun.dispose()
    shelf.clear()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const pen = canvas.getContext('2d')
    if (!pen) return null
    const image = pen.createImageData(size, size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = ((size - 1 - y) * size + x) * 4
        const to = (y * size + x) * 4
        // The target holds linear light, times its own cover at the edges.
        const a = pixels[from + 3] / 255
        for (let c = 0; c < 3; c++) image.data[to + c] = a ? 255 * Math.min(1, pixels[from + c] / 255 / a) ** (1 / 2.2) : 0
        image.data[to + 3] = pixels[from + 3]
      }
    }
    pen.putImageData(image, 0, 0)
    const url = canvas.toDataURL('image/png')
    this.pictures.set(key, url)
    return url
  }

  dispose(): void {
    this.stop()
    this.city.dispose()
    this.shapes.clear()
    this.grid?.geometry.dispose()
    this.gridLook.dispose()
    this.pads.geometry.dispose()
    ;(this.pads.material as THREE.Material).dispose()
    this.pads.dispose()
    this.ghostLook.dispose()
    ;(this.ghostDepth.material as THREE.Material).dispose()
    this.frame.geometry.dispose()
    ;(this.frame.material as THREE.Material).dispose()
    this.pictures.clear()
    this.group.clear()
    this.group.removeFromParent()
  }
}

const tint = new THREE.Color()

function gridGeometry(half: number): THREE.BufferGeometry {
  const p: number[] = []
  const e = half * CELL
  for (let i = -half; i <= half; i++) p.push(i * CELL, 0.06, -e, i * CELL, 0.06, e, -e, 0.06, i * CELL, e, 0.06, i * CELL)
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
}

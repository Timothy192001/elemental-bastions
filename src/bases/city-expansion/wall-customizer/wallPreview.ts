// The customizer's live picture: the whole fortress of the player's base in the open air, turned with a finger. It has its
// own renderer, made when the screen opens and given back when it closes.
import {
  ACESFilmicToneMapping, CircleGeometry, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshStandardMaterial, PCFSoftShadowMap,
  PMREMGenerator, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { clamp, type FactionId } from '../../core/index.ts'
import type { BaseLayout } from '../../layout/index.ts'
import { createFortress, type FortPart, type FortQuality, type Fortress } from './towerCustomizer.ts'
import type { WallCustomizer } from './wallStyleStore.ts'

export type PreviewView = 'whole' | 'walls' | 'towers' | 'gate' | 'banners' | 'cannons'

export interface WallPreview {
  look(view: PreviewView): void
  readonly fortress: Fortress
  dispose(): void
}

/** The air round each faction's base: sky, ground, sun. */
const AIR: Readonly<Record<FactionId, { sky: number; ground: number; sun: number; fill: number }>> = {
  tide: { sky: 0xa9c3d6, ground: 0x9fb0b6, sun: 0xfff1dc, fill: 0xbfd8ea },
  stone: { sky: 0xb4bfae, ground: 0x6f6e4c, sun: 0xffe6bc, fill: 0xc6d2c0 },
  flame: { sky: 0xb99a86, ground: 0x4d443f, sun: 0xffd0a0, fill: 0xd0b8ac },
  gale: { sky: 0xa8c6dc, ground: 0x87955f, sun: 0xfff0d4, fill: 0xcfe0ee },
}

interface Aim { at: [number, number, number]; yaw: number; pitch: number; far: number }

/** Where to stand for each view, worked out from where things are. */
function aimAt(view: PreviewView, { plan }: Fortress): Aim {
  const { gate } = plan
  const front = gate.z + gate.depth / 2
  const corner = plan.towers.find((t) => t.id === 'corner-front-right') ?? plan.towers[0]
  const door = plan.towers.find((t) => t.id === 'gate-right') ?? plan.towers[0]
  if (view === 'gate') return { at: [gate.x, gate.height * 0.47, front], yaw: 0.22, pitch: 0.07, far: 27 }
  if (view === 'towers') return { at: [corner.x, corner.height * 0.82, corner.z], yaw: 0.5, pitch: 0.13, far: 27 }
  if (view === 'banners') return { at: [door.x, door.height - 4, door.z + 2], yaw: 0.2, pitch: 0.03, far: 14 }
  if (view === 'walls') {
    // the stretch of front wall between the gate and the first tower after it
    const next = plan.towers.filter((t) => t.x > door.x + 1 && Math.abs(t.z - door.z) < 3).sort((a, b) => a.x - b.x)[0] ?? corner
    return { at: [(door.x + next.x) / 2, 4.3, front], yaw: 0.42, pitch: 0.12, far: 19 }
  }
  if (view === 'cannons') {
    const c = plan.cannons.filter((k) => k.x > gate.x && k.yaw === 0).sort((a, b) => a.x - b.x)[0] ?? plan.cannons[0]
    return { at: [c.x, c.y + 1.1, c.z], yaw: 2.35, pitch: 0.3, far: 7.5 }
  }
  return { at: [gate.x, 3, front - 34], yaw: 0.45, pitch: 0.4, far: 150 }
}

export interface WallPreviewOptions {
  layout: Pick<BaseLayout, 'walls' | 'solids'>
  quality?: FortQuality
  /** A tap on the fortress: which part was touched. */
  onPick?(part: FortPart): void
}

/** Null if this device has no WebGL to spare. */
export function createWallPreview(host: HTMLElement, customizer: WallCustomizer, options: WallPreviewOptions): WallPreview | null {
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true })
  } catch {
    return null
  }
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-hidden', 'true')
  host.append(canvas)
  const low = options.quality === 'low'
  renderer.setPixelRatio(Math.min(low ? 1.5 : 2, window.devicePixelRatio || 1))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  // nothing that casts a shadow moves but the cloth: shadows are drawn anew only when something changes
  renderer.shadowMap.autoUpdate = false

  const air = AIR[customizer.faction]
  const scene = new Scene()
  scene.background = new Color(air.sky)
  scene.fog = new Fog(air.sky, 130, 420)
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.3
  scene.add(new HemisphereLight(air.fill, air.ground, 0.75))
  const sun = new DirectionalLight(air.sun, 2.9)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(low ? 1024 : 2048)
  sun.shadow.bias = -0.0005
  scene.add(sun, sun.target)
  const groundGeo = new CircleGeometry(600, 48).rotateX(-Math.PI / 2)
  const groundMat = new MeshStandardMaterial({ color: air.ground, roughness: 1 })
  const ground = new Mesh(groundGeo, groundMat)
  ground.receiveShadow = true
  scene.add(ground)

  const fortress = createFortress({ layout: options.layout, style: customizer.style, quality: options.quality }).follow(customizer)
  scene.add(fortress.root)
  const unfollow = customizer.onChange(() => { renderer.shadowMap.needsUpdate = true })

  const camera = new PerspectiveCamera(36, 1, 0.3, 700)
  let aim = aimAt('whole', fortress)
  const now = { at: new Vector3(...aim.at), yaw: aim.yaw, pitch: aim.pitch, far: aim.far }
  const want = { at: new Vector3(...aim.at), yaw: aim.yaw, pitch: aim.pitch, zoom: 1 }

  function look(view: PreviewView): void {
    aim = aimAt(view, fortress)
    want.at.set(...aim.at)
    want.yaw = aim.yaw
    // the short way round, however often it has been turned
    now.yaw = want.yaw + Math.atan2(Math.sin(now.yaw - want.yaw), Math.cos(now.yaw - want.yaw))
    want.pitch = aim.pitch
    want.zoom = 1
    // the sun's shadow map covers what is looked at, so that close views get sharp ones
    const reach = clamp(aim.far * 0.72, 14, 66)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 260 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = reach / 500
    sun.position.copy(want.at).add(new Vector3(-62, 78, 70))
    sun.target.position.copy(want.at)
    renderer.shadowMap.needsUpdate = true
  }

  // ---------- turning, pinching and tapping ----------
  const pointers = new Map<number, [number, number]>()
  let moved = 0
  const spread = (): number => {
    const [a, b] = [...pointers.values()]
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!pointers.size) moved = 0
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  })
  canvas.addEventListener('pointermove', (e) => {
    const was = pointers.get(e.pointerId)
    if (!was) return
    const before = spread()
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    moved += Math.hypot(e.clientX - was[0], e.clientY - was[1])
    if (pointers.size > 1) {
      moved += 99
      if (before > 0) want.zoom = clamp(want.zoom * (spread() / before), 0.6, 2.4)
      return
    }
    want.yaw -= (e.clientX - was[0]) * 0.007
    want.pitch = clamp(want.pitch + (e.clientY - was[1]) * 0.005, -0.12, 1.25)
  })
  const ray = new Raycaster()
  canvas.addEventListener('pointerup', (e) => {
    if (pointers.delete(e.pointerId) && !pointers.size) {
      canvas.style.cursor = 'grab'
      if (moved < 8 && options.onPick) {
        const r = canvas.getBoundingClientRect()
        ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
        const hit = ray.intersectObject(fortress.root, true)[0]
        const part = hit && fortress.partOf(hit.object)
        if (part) options.onPick(part)
      }
    }
  })
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId) })
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    want.zoom = clamp(want.zoom * Math.exp(-e.deltaY * 0.0013), 0.6, 2.4)
  }, { passive: false })

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let raf = 0
  let last = 0
  let size = ''
  const frame = (t: number): void => {
    raf = requestAnimationFrame(frame)
    const dt = clamp((t - last) / 1000, 0, 0.1)
    last = t
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    fortress.update(dt)
    // a tall narrow picture stands further back, so that as much fits across
    const far = (aim.far / want.zoom) * clamp(1.25 / camera.aspect, 1, 1.9)
    const k = still ? 1 : 1 - Math.exp(-dt * 6)
    now.at.lerp(want.at, k)
    now.yaw += (want.yaw - now.yaw) * k
    now.pitch += (want.pitch - now.pitch) * k
    now.far += (far - now.far) * k
    const c = Math.cos(now.pitch)
    camera.position.set(now.at.x + Math.sin(now.yaw) * c * now.far, Math.max(0.7, now.at.y + Math.sin(now.pitch) * now.far), now.at.z + Math.cos(now.yaw) * c * now.far)
    camera.lookAt(now.at)
    renderer.render(scene, camera)
  }
  look('whole')
  raf = requestAnimationFrame(frame)

  return {
    look,
    fortress,
    dispose() {
      cancelAnimationFrame(raf)
      unfollow()
      fortress.dispose()
      env.dispose()
      groundGeo.dispose()
      groundMat.dispose()
      sun.dispose()
      renderer.dispose()
      // phones allow only a few contexts at once
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

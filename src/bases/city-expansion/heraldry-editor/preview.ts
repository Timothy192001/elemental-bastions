// The editor's picture of the real thing: a banner, flag or shield against a city wall, turned with a finger. It has its
// own small renderer, made when the screen opens and given back when it closes.
import {
  ACESFilmicToneMapping, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, RepeatWrapping, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer, type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { clamp } from '../../core/index.ts'
import type { HeraldryEditor } from './editor.ts'
import { createHeraldryProps, POLE } from './props.ts'
import type { HeraldryKind } from './shapes.ts'

export interface HeraldryPreview {
  show(kind: HeraldryKind): void
  dispose(): void
}

/** Where each stands in the little scene, what the camera looks at, and how much of it must fit (m). */
const STAGE: Readonly<Record<HeraldryKind, { x: number; look: [number, number]; fit: [number, number]; turn: number }>> = {
  banner: { x: 0, look: [0, 1.98], fit: [1.5, 2.35], turn: 0.3 },
  flag: { x: 12, look: [12.78, POLE.flag + 0.08], fit: [2.15, 1.75], turn: -0.2 },
  shield: { x: -12, look: [-12, 1.7], fit: [1.35, 1.55], turn: 0.42 },
}

/** Null if this device has no WebGL to spare. */
export function createHeraldryPreview(host: HTMLElement, editor: HeraldryEditor, options: { textures?: string; still?: boolean } = {}): HeraldryPreview | null {
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
  } catch {
    return null
  }
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-hidden', 'true')
  host.append(canvas)
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap

  const scene = new Scene()
  scene.background = new Color(0x8fa0ab)
  scene.fog = new Fog(0x8fa0ab, 14, 40)
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.45
  scene.add(new HemisphereLight(0xc4d6e6, 0x6b5a44, 0.7))
  const sun = new DirectionalLight(0xffe7c4, 3.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 14 })
  scene.add(sun, sun.target)

  const loader = new TextureLoader()
  const textures: Texture[] = []
  const stoneTexture = (name: string, color: boolean): Texture => {
    const t = loader.load(`${options.textures ?? './textures'}/${name}`)
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(3, 2)
    t.anisotropy = 8
    if (color) t.colorSpace = SRGBColorSpace
    textures.push(t)
    return t
  }
  const wallMat = new MeshStandardMaterial({
    color: 0xb9b3a8, map: stoneTexture('japanese_stone_wall_col.jpg', true), normalMap: stoneTexture('japanese_stone_wall_nor.jpg', false), roughness: 0.94,
  })
  const wallGeo = new PlaneGeometry(9, 6)
  // the flag flies clear of the wall
  const walls = ([['banner', -0.19], ['shield', -0.005], ['flag', -2.4]] as const).map(([kind, z]) => {
    const wall = new Mesh(wallGeo, wallMat)
    wall.position.set(STAGE[kind].x, 2.4, z)
    wall.receiveShadow = true
    scene.add(wall)
    return wall
  })

  const skin = editor.createSkin()
  const props = createHeraldryProps(editor, [
    { kind: 'banner', x: 0, y: 3.02, z: 0 }, { kind: 'flag', x: STAGE.flag.x, y: 0, z: 0 }, { kind: 'shield', x: STAGE.shield.x, y: 1.7, z: 0 },
  ], { skin })
  scene.add(props.group)

  const camera = new PerspectiveCamera(30, 1, 0.1, 60)
  let kind: HeraldryKind = 'banner'
  let yaw = 0
  let pitch = 0
  let turnTo = STAGE.banner.turn
  let tiltTo = 0.04
  let zoom = 1
  const target = new Vector3()
  /** Pixels at the bottom that the screen's own buttons cover. */
  const COVERED = 58

  const pointers = new Map<number, [number, number]>()
  const spread = (): number => {
    const [a, b] = [...pointers.values()]
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0
  }
  const down = (e: PointerEvent): void => {
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  const moved = (e: PointerEvent): void => {
    const was = pointers.get(e.pointerId)
    if (!was) return
    const before = spread()
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.size > 1) {
      if (before > 0) zoom = clamp(zoom * (spread() / before), 1, 2.6)
      return
    }
    turnTo = clamp(turnTo - (e.clientX - was[0]) * 0.008, -1.15, 1.15)
    tiltTo = clamp(tiltTo + (e.clientY - was[1]) * 0.005, -0.35, 0.5)
  }
  const up = (e: PointerEvent): void => {
    pointers.delete(e.pointerId)
    if (!pointers.size) canvas.style.cursor = 'grab'
  }
  const wheel = (e: WheelEvent): void => {
    e.preventDefault()
    zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0014), 1, 2.6)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', moved)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { passive: false })

  let raf = 0
  let last = 0
  let time = 0
  let size = ''
  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.setViewOffset(w, h, 0, COVERED / 2, w, h)
      camera.updateProjectionMatrix()
    }
    time += dt
    editor.work()
    skin.setWind(options.still ? 2 : time, options.still ? 0.2 : 0.8)
    const ease = 1 - Math.exp(-dt * 9)
    yaw += (turnTo - yaw) * ease
    pitch += (tiltTo - pitch) * ease
    const s = STAGE[kind]
    const half = Math.tan((camera.fov * Math.PI) / 360)
    const far = Math.max((s.fit[1] / 2 / half) * (h / Math.max(80, h - COVERED)), s.fit[0] / 2 / (half * camera.aspect)) / zoom
    target.set(s.look[0], s.look[1], 0)
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * far, target.y + Math.sin(pitch) * far, Math.cos(yaw) * Math.cos(pitch) * far)
    camera.lookAt(target)
    renderer.render(scene, camera)
  }
  const show = (next: HeraldryKind): void => {
    kind = next
    zoom = 1
    turnTo = STAGE[next].turn
    tiltTo = 0.04
    const [x, y] = STAGE[next].look
    sun.position.set(x - 3.2, y + 4.2, 5)
    sun.target.position.set(x, y, 0)
    props.group.children.forEach((m) => { m.visible = m.name.startsWith(`heraldry-${next}-`) })
    walls.forEach((m) => { m.visible = m.position.x === STAGE[next].x })
  }
  show(kind)
  yaw = turnTo
  raf = requestAnimationFrame(frame)

  return {
    show,
    dispose() {
      cancelAnimationFrame(raf)
      props.dispose()
      skin.dispose()
      env.dispose()
      wallGeo.dispose()
      wallMat.dispose()
      textures.forEach((t) => t.dispose())
      sun.dispose()
      renderer.dispose()
      // phones allow only a few contexts at once
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}


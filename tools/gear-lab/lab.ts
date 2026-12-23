// Dev-only: the character designer's armour, gauntlets and accessories (src/game/gear.ts) on every exported fighter, in
// contact sheets. Not in the build. Driven by tools/shots/gear-lab.cjs through window.lab:
//   await lab.load('fire')                                     earth, stone, water, fire, air, with outfit files and gear
//   lab.built = true                                           what is worn while those files are not there
//   lab.sheet([{ body: 'fire', design: { outfit: 'samurai' }, view: 'front', t: 0.5, look: 'run' }], cols)   a JPEG
//   a shot may bring its own camera and light: cam: [angle, height looked at, distance, camera height], light: a time of
//   day of src/game/sky.ts (gold, noon, canyon, dawn, dusk, night), back: what is behind the fighter (a colour)
//   lab.info('fire')                                           triangles, meshes, what is taken off
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildBody, buildKit, freshBody } from '../../src/game/bending-body.ts'
import { MotionStage } from '../../src/game/motion-stage.ts'
import { harmonizeCaptain, lodsReady, makeCaptainState, type Captain } from '../../src/game/captain.ts'
import { normalizeDesign } from '../../src/game/character-design.ts'
import type { ElementId } from '../../src/game/elements.ts'
import type { GearKit } from '../../src/game/forge-gear.ts'
import { gearInfo, wearGear } from '../../src/game/gear.ts'
import { SKIES, sunDirection, type TimeOfDay } from '../../src/game/sky.ts'
import { STUDIO, lightFighters } from '../../src/game/fighter-light.ts'

const W = 420, H = 620
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(W, H, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa0ac)
const pmrem = new THREE.PMREMGenerator(renderer)
const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4)
sun.position.set(2.5, 4, 3)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 })
const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.7)
scene.add(sun, hemi)
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5e5a49, roughness: 1 }))
floor.receiveShadow = true
scene.add(floor)
const camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 60)
const stage = new MotionStage({} as never)
const caps = new Map<string, Captain>()
const kits = new Map<string, GearKit | null>()

let shown: Captain | null = null

/** the studio, or the sun and the sky of a time of day (a plain gradient for the sky's map, as game.ts makes one) */
const airs = new Map<TimeOfDay, THREE.Texture>()
function light(id: TimeOfDay | undefined, back: number | undefined): void {
  const k = id && SKIES[id]
  renderer.toneMappingExposure = k ? k.exposure : 1
  sun.color.set(k ? k.sunColor : 0xfff0dc)
  sun.intensity = k ? k.sunIntensity : 2.4
  if (k) sun.position.fromArray(sunDirection(k)).multiplyScalar(6)
  else sun.position.set(2.5, 4, 3)
  hemi.color.set(k ? k.hemiSky : 0xcfe0ff)
  hemi.groundColor.set(k ? k.hemiGround : 0x6a5a40)
  hemi.intensity = k ? k.hemiIntensity : 0.7
  scene.environment = k && id ? air(id) : room
  scene.environmentIntensity = k ? k.envIntensity : 0.55
  ;(scene.background as THREE.Color).set(back ?? (k ? k.fogColor : 0x8fa0ac))
  lightFighters({ ...(k ?? STUDIO), ...(back === undefined ? {} : { fogColor: back, hemiGround: back }) })
}
function air(id: TimeOfDay): THREE.Texture {
  const had = airs.get(id)
  if (had) return had
  const k = SKIES[id]
  const ball = new THREE.SphereGeometry(10, 32, 24), at = ball.getAttribute('position'), c = new Float32Array(at.count * 3)
  const ground = new THREE.Color(k.hemiGround).multiplyScalar(0.8).toArray(), a = new THREE.Color(), b = new THREE.Color()
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i) / 10
    if (y < 0) c.set(ground, i * 3)
    else a.setRGB(...(y < 0.35 ? k.horizon : k.mid), THREE.SRGBColorSpace).lerp(b.setRGB(...(y < 0.35 ? k.mid : k.zenith), THREE.SRGBColorSpace), y < 0.35 ? y / 0.35 : (y - 0.35) / 0.65).toArray(c, i * 3)
  }
  ball.setAttribute('color', new THREE.BufferAttribute(c, 3))
  const s = new THREE.Scene().add(new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })))
  const t = pmrem.fromScene(s, 0).texture
  airs.set(id, t)
  return t
}

const VIEWS: Record<string, [number, number, number, number]> = {
  // angle, height looked at, distance, camera height
  front: [0, 0.98, 4.6, 1.3], back: [180, 0.98, 4.6, 1.4], side: [90, 0.98, 4.6, 1.2], three: [38, 0.98, 4.6, 1.4], rear: [142, 0.98, 4.6, 1.5],
  head: [28, 1.66, 1.5, 1.72], face: [0, 1.66, 1.4, 1.68], chest: [20, 1.32, 2.0, 1.45], arm: [70, 1.15, 1.9, 1.3], hind: [205, 1.45, 2.2, 1.7],
}
interface Shot {
  body: string
  design: object
  view?: string
  look?: string
  t?: number
  el?: ElementId | 'black'
  cam?: [number, number, number, number]
  light?: TimeOfDay
  back?: number
}
const lab = {
  built: false,
  async load(id: string): Promise<string> {
    for (const file of [id, `${id}_battlegear`, `${id}_samurai`]) {
      const bytes = await (await fetch(`/models/forge/fighters/${file}.glb`)).arrayBuffer()
      const [s, made] = await buildBody(bytes, 'site')
      if (!made) return `${file}: ${s.note}`
      const cap = freshBody(made, (id === 'stone' ? 'earth' : id) as ElementId)
      scene.add(cap.root)
      cap.root.visible = false
      caps.set(file, cap)
      await lodsReady(cap.root)
      await stage.posed(cap)
    }
    const kit = await buildKit(await (await fetch(`/models/forge/gear/${id}_gear.glb`)).arrayBuffer())
    kits.set(id, kit)
    return kit ? 'ok' : `${id}: no gear`
  },
  put(s: Shot): Captain {
    const d = normalizeDesign(s.design)
    const file = !lab.built && d.outfit !== 'robes'
    const cap = caps.get(file ? `${s.body}_${d.outfit}` : s.body)!
    shown = cap
    wearGear(cap, d, s.el ?? ((s.body === 'stone' ? 'earth' : s.body) as ElementId), { plates: !file, kit: lab.built ? null : kits.get(s.body) })
    if (s.el === 'black') harmonizeCaptain(cap, 'earth')
    for (const c of caps.values()) c.root.visible = c === cap
    const st = makeCaptainState()
    if (s.look === 'run') Object.assign(st, { speed: 6 })
    if (s.look === 'guard') st.blocking = true
    if (s.look === 'tpose') cap.root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.pose())
    else for (let t = 0; t < 0.6 + (s.t ?? 0); t += 1 / 60) cap.animator.update(1 / 60, st)
    cap.root.updateMatrixWorld(true)
    cap.lod.set(0)
    return cap
  },
  sheet(shots: Shot[], cols = 4): string {
    const out = document.createElement('canvas')
    out.width = cols * W
    out.height = Math.ceil(shots.length / cols) * H
    const c = out.getContext('2d')!
    shots.forEach((s, i) => {
      lab.put(s)
      const [a, y, d, h] = s.cam ?? VIEWS[s.view ?? 'three']
      light(s.light, s.back)
      camera.position.set(Math.sin((a * Math.PI) / 180) * d, h, Math.cos((a * Math.PI) / 180) * d)
      camera.lookAt(0, y, 0)
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H)
    })
    return out.toDataURL('image/jpeg', 0.9)
  },
  info: () => gearInfo(shown),
}
;(window as unknown as { lab: typeof lab }).lab = lab

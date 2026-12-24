// Dev only: `npm run dev`, then /src/bases/city-expansion/heraldry-editor/lab/?faction=tide&seed=3 . Four districts of one city
// dressed along a wall, and window.lab for the editor's screen and a sheet of every emblem.
import {
  ACESFilmicToneMapping, DirectionalLight, Fog, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  RepeatWrapping, Scene, SRGBColorSpace, TextureLoader, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { HeraldryEditor, HeraldryPainter, MOTIF_IDS, createHeraldryProps, createHeraldryUI, defaultHeraldry, type HeraldryDesign, type HeraldrySpot } from '../index.ts'

const q = new URLSearchParams(location.search)
const faction = (FACTION_IDS as readonly string[]).includes(q.get('faction') ?? '') ? (q.get('faction') as FactionId) : 'stone'
const canvas = document.getElementById('lab') as HTMLCanvasElement
const renderer = new WebGLRenderer({ canvas, antialias: true })
renderer.toneMapping = ACESFilmicToneMapping
renderer.shadowMap.enabled = true
const scene = new Scene()
scene.fog = new Fog(0x8fa0ab, 20, 70)
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.45
scene.add(new HemisphereLight(0xc4d6e6, 0x6b5a44, 0.8))
const sun = new DirectionalLight(0xffe7c4, 3.2)
sun.position.set(-7, 11, 10)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 8, bottom: -8, near: 1, far: 40 })
scene.add(sun)
const stone = (name: string, x: number, y: number) => {
  const t = new TextureLoader().load(`/textures/${name}`)
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(x, y)
  t.anisotropy = 8
  return t
}
const col = stone('japanese_stone_wall_col.jpg', 9, 2.2)
col.colorSpace = SRGBColorSpace
const wall = new Mesh(new PlaneGeometry(27, 6.6), new MeshStandardMaterial({ map: col, normalMap: stone('japanese_stone_wall_nor.jpg', 9, 2.2), color: 0xb9b3a8 }))
wall.position.y = 3.3
const ground = new Mesh(new PlaneGeometry(60, 40), new MeshStandardMaterial({ map: stone('monastery_stone_floor_col.jpg', 14, 9), color: 0x9b958a, roughness: 0.95 }))
ground.rotation.x = -Math.PI / 2
wall.receiveShadow = ground.receiveShadow = true
scene.add(wall, ground)

const city = new HeraldryEditor({ faction, seed: Number(q.get('seed') ?? 1), city: 'lab', quality: 'high', worker: !q.has('noworker'), storage: { getItem: () => null, setItem: () => {} } })
const editors = [city, ...[1, 2, 3].map((d) => city.createDistrict(d))]
editors.forEach((e, i) => {
  const x = -9 + i * 6
  const spots: HeraldrySpot[] = [
    { kind: 'banner', x: x - 1.3, y: 5, z: 0.28, scale: 1.4 }, { kind: 'shield', x: x + 0.35, y: 3.6, z: 0.01 }, { kind: 'flag', x: x + 1.9, y: 0, z: 2, yaw: -0.25 },
  ]
  scene.add(createHeraldryProps(e, spots).group)
})
const ui = createHeraldryUI({ editor: editors[0], textures: '/textures' })
const camera = new PerspectiveCamera(36, 1, 0.1, 100)
let last = 0
let pin: number[] | null = null
renderer.setAnimationLoop((now) => {
  if (ui.isOpen) return
  editors.forEach((e) => e.update((now - last) / 1000))
  last = now
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  const [x, y, z, tx, ty, tz] = pin ?? [-3, 2.6, 13.6, 0, 3, 0]
  camera.position.set(x, y, z)
  camera.lookAt(tx, ty, tz)
  renderer.render(scene, camera)
})

/** Every emblem (or any designs) as flat pictures in one canvas. */
function sheet(designs: HeraldryDesign[] = MOTIF_IDS.map((motif, i) => ({ ...defaultHeraldry(FACTION_IDS[i >> 2], 5), motif, frame: 'none' })), kind: 'banner' | 'flag' | 'shield' = 'banner', width = 256, cols = 8): string {
  const p = new HeraldryPainter(kind, width)
  const { height } = p.pixels
  const c = document.createElement('canvas')
  c.width = cols * width
  c.height = Math.ceil(designs.length / cols) * height
  const ctx = c.getContext('2d')!
  designs.forEach((d, i) => {
    const { color } = p.paint(d)
    const img = ctx.createImageData(width, height)
    for (let y = 0; y < height; y++) img.data.set(color.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4)
    ctx.putImageData(img, (i % cols) * width, Math.floor(i / cols) * height)
  })
  return c.toDataURL('image/png')
}
Object.assign(window, { lab: { editors, ui, sheet, defaultHeraldry, info: () => ({ ...renderer.info.render, ...renderer.info.memory, settled: editors.every((e) => e.settled) }), look: (...v: number[]) => { pin = v } } })

// Dev only (`npm run dev`, then /src/bases/city-expansion/banner-crest-plus/lab/?faction=tide&quality=low): the banners
// on a real city wall, with the picker. Nothing imports this, so it is not in the build. `window.lab` is for scripts.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildCityPerimeter, perimeterFromLayout, type CityPerimeter } from '../../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import { CLOTH_IDS, createBannerPicker, createCityBanners, generateCrest, loadBanner, paintBanner, type BannerPicker, type BannerQuality, type CityBanners, type CrestDesign } from '../index.ts'

const query = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8bccd)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.35
const sun = new THREE.DirectionalLight(0xffe6c4, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.06
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 260 })
scene.add(sun, new THREE.HemisphereLight(0xcfe0f4, 0x6a5f4c, 0.9))
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x746b57, roughness: 0.95 }))
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600)
const size = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', size)
size()

let city: CityPerimeter | null = null
let banners: CityBanners | null = null
let picker: BannerPicker | null = null
let wind = 1

const lab = {
  hold: false,
  factions: FACTION_IDS,
  show(faction: FactionId, design?: CrestDesign | number, quality: BannerQuality = 'medium') {
    lab.clear()
    city = buildCityPerimeter(perimeterFromLayout(starterBaseLayout(faction, 1), { detail: quality === 'low' ? 'lite' : 'full' }))
    const kept = loadBanner(faction)
    const start = performance.now()
    banners = createCityBanners({ perimeter: city, design: typeof design === 'number' ? generateCrest(faction, design) : design ?? kept.design, hanging: kept.hanging, quality })
    const ms = Math.round(performance.now() - start)
    scene.add(city.group, banners.group)
    picker = createBannerPicker({ banners, faction })
    return { ms, spots: banners.spots.length }
  },
  clear() {
    picker?.dispose()
    banners?.dispose()
    city?.dispose()
    city?.group.removeFromParent()
    city = banners = picker = null
  },
  view(from: [number, number, number], to: [number, number, number], light: [number, number, number] = [48, 62, 74]) {
    camera.position.set(...from)
    camera.lookAt(...to)
    sun.position.set(...light)
  },
  wind(k: number) { wind = k },
  step(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) banners?.update(1 / 30, wind)
  },
  draw() {
    renderer.render(scene, camera)
    const { render, memory } = renderer.info
    return { calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures }
  },
  /** The banners' own share of a frame. */
  cost() {
    if (!banners) return null
    const all = lab.draw()
    banners.group.visible = false
    const without = lab.draw()
    banners.group.visible = true
    return { calls: all.calls - without.calls, triangles: all.triangles - without.triangles }
  },
  banners: () => banners,
  picker: () => picker,
  /** Many designs side by side on one picture. */
  sheet(designs: CrestDesign[], perMetre = 40) {
    const canvas = document.createElement('canvas')
    const pics = designs.map((d) => CLOTH_IDS.map((id) => paintBanner(d, id, perMetre)))
    const cell = 7.1 * perMetre
    canvas.width = cell * Math.min(6, designs.length)
    canvas.height = 6.5 * perMetre * Math.ceil(designs.length / 6)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#77716a'
    g.fillRect(0, 0, canvas.width, canvas.height)
    pics.forEach((row, i) => {
      let x = (i % 6) * cell + 6
      for (const p of row) {
        g.drawImage(paint(p), x, Math.floor(i / 6) * 6.5 * perMetre + 6)
        x += p.width + 6
      }
    })
    return canvas.toDataURL('image/jpeg', 0.9)
  },
}
function paint(p: ReturnType<typeof paintBanner>): OffscreenCanvas {
  const c = new OffscreenCanvas(p.width, p.height)
  c.getContext('2d')!.putImageData(new ImageData(p.color, p.width, p.height), 0, 0)
  return c
}
;(window as unknown as { lab: typeof lab }).lab = lab
document.querySelector('#open')!.addEventListener('click', () => picker?.open())

const asked = query.get('faction') as FactionId
lab.show(FACTION_IDS.includes(asked) ? asked : 'tide', undefined, (query.get('quality') as BannerQuality) ?? 'medium')
lab.view([-13, 5, 13], [3, 6.5, 43], [30, 60, -50])
let last = performance.now()
const frame = (t: number): void => {
  requestAnimationFrame(frame)
  if (!lab.hold) {
    banners?.update((t - last) / 1000, wind)
    lab.draw()
  }
  last = t
}
requestAnimationFrame(frame)

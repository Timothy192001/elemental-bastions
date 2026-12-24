// Dev only (npm run dev, then /src/bases/city-expansion/defender-formations/lab/). Not in the build: nothing imports it.
// ?faction=stone|flame|gale|tide  &men=20  &calm (Reduce Motion)  &hand (stepped by window.formationLab, for pictures)
// Orders button or Q, then 1 to 5. Plain walls and plain figures that run straight to their posts: only the orders are real.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { FACTION_COLORS, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import {
  FormationGroundPreview, FormationMenu, GarrisonOrderBridge, siteFromLayout,
  type FormationId, type FormationPlan, type GarrisonFoe, type GarrisonMan, type GarrisonRole,
} from '../index.ts'

const ask = new URLSearchParams(location.search)
const faction = (ask.get('faction') as FactionId | null) ?? 'stone'
const stage = document.getElementById('stage')!
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: ask.has('hand') })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
stage.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.6))
const sun = new THREE.DirectionalLight(0xfff0d6, 2.4)
sun.position.set(-30, 60, 40)
scene.add(sun)
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400)
const orbit = new OrbitControls(camera, renderer.domElement)
const view = (from: [number, number, number], to: [number, number, number]): void => {
  camera.position.set(...from)
  orbit.target.set(...to)
  orbit.update()
}
view([0, 26, 4], [0, 2, 42])

const layout = starterBaseLayout(faction, 1)
const stone = (area: readonly { x: number; z: number }[], h: number, color: number): void => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2)
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.95 })))
}
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: layout.theme.palette.ground, roughness: 1 })))
for (const s of layout.walls.segments) stone(s.area, layout.walls.height, layout.theme.palette.wall)
for (const s of layout.solids) stone(s.area, s.height, layout.theme.palette.wall)

const ROLES: GarrisonRole[] = ['archer', 'guard', 'archer', 'guard', 'caster']
let men: (GarrisonMan & { health: number })[] = Array.from({ length: Number(ask.get('men') ?? 20) }, (_, i) => ({
  id: i + 1, role: ROLES[i % 5], x: ((i % 5) - 2) * 1.2, y: 0, z: 26 - Math.floor(i / 5) * 1.3, health: i % 4 ? 1 : 0.4,
}))
const foes: GarrisonFoe[] = [{ id: 901, x: -9, z: 62, engine: 'ram' }, { id: 902, x: 16, z: 70, engine: 'tower' }]
const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 1.15, 4, 10).translate(0, 0.86, 0), new THREE.MeshStandardMaterial({ roughness: 0.7 }), men.length + 1)
bodies.frustumCulled = false
scene.add(bodies)
for (const f of foes) {
  const h = f.engine === 'ram' ? 2 : 8
  const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 4), new THREE.MeshStandardMaterial({ color: 0x4a3524 }))
  m.position.set(f.x, h / 2, f.z)
  scene.add(m)
}

// ---- what a match does with it ----
const preview = new FormationGroundPreview({ calm: ask.has('calm') })
scene.add(preview.group)
const bridge = new GarrisonOrderBridge(siteFromLayout(layout), {
  men: () => men,
  foes: () => foes,
  carryOut: (plan, again) => preview.show(plan, again),
  heal: (id, share) => {
    const m = men.find((o) => o.id === id)
    if (m) m.health += share
  },
})
bridge.on('cleared', () => preview.hide())
const menu = new FormationMenu({ bridge, parent: stage, ownButton: true, key: 'KeyQ' })
void preview.warm(renderer, scene, camera)

const step = (dt: number): void => {
  const posts = new Map(bridge.plan?.posts.map((p) => [p.soldier, p]))
  for (const m of men) {
    const p = posts.get(m.id)
    if (!p) continue
    const d = Math.hypot(p.x - m.x, p.z - m.z)
    const k = d < 0.05 ? 1 : Math.min(1, (6 * dt) / d)
    m.x += (p.x - m.x) * k
    m.z += (p.z - m.z) * k
    m.y += (p.y - m.y) * Math.min(1, k * 1.5)
  }
  bridge.update(dt)
  menu.update(dt)
  preview.update(dt, camera, bridge.arrived, foes)
}
const at = new THREE.Matrix4()
const c = new THREE.Color()
const draw = (): void => {
  const w = stage.clientWidth
  const h = stage.clientHeight
  if (renderer.domElement.clientWidth !== w || renderer.domElement.clientHeight !== h) {
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  bodies.count = men.length
  men.forEach((m, i) => {
    bodies.setMatrixAt(i, at.makeTranslation(m.x, m.y, m.z))
    bodies.setColorAt(i, c.set(m.role === 'guard' ? FACTION_COLORS[faction].dark : m.role === 'caster' ? FACTION_COLORS[faction].accent : FACTION_COLORS[faction].main))
  })
  bodies.instanceMatrix.needsUpdate = true
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
  renderer.render(scene, camera)
}

const lab = {
  order: (id: FormationId): FormationPlan | null => bridge.order(id),
  run: (seconds: number): void => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) step(1 / 30)
    draw()
  },
  fall: (n: number): void => void (men = men.slice(n)),
  view, menu, bridge,
  info: () => ({ calls: renderer.info.render.calls, programs: renderer.info.programs?.length, preview: preview.group.visible, arrived: bridge.arrived.size }),
}
;(window as unknown as { formationLab: typeof lab }).formationLab = lab
if (ask.has('hand')) draw()
else {
  let last = performance.now()
  renderer.setAnimationLoop((now) => {
    step(Math.min(0.05, (now - last) / 1000))
    last = now
    orbit.update()
    draw()
  })
}

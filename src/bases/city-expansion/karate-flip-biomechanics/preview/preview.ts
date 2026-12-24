// Dev only (npm run dev, then /src/bases/city-expansion/karate-flip-biomechanics/preview/). Not in the build.
// ?faction=stone|flame|gale|tide (stone is the hooded V68)  &slow=0.25  &view=front|side|three
// window.lab steps it by hand: `sheet` for pictures, `gauge` for measurements on the real body.
import * as THREE from 'three'
import type { FactionId } from '../../../core/index.ts'
import { createBaseHero } from '../../../hero/index.ts'
import { FLIP_KINDS, KarateFlip, LandingDust, flipDuration, footTimes, type FlipKind, type FootPlant } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.6))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.position.set(4, 8, 5)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, far: 30 })
scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
const grid = new THREE.GridHelper(60, 120, 0x6d6555, 0x7d7565)
grid.position.y = 0.002
scene.add(ground, grid)

const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100)
const VIEWS: Record<string, [number, number, number]> = { side: [6.4, 1.3, 0], front: [0, 1.3, 6.4], three: [4.4, 1.7, 4.6] }
const see = (view: string, x: number, z: number): void => {
  const v = VIEWS[view] ?? VIEWS.three
  camera.position.set(x + v[0], v[1], z + v[2])
  camera.lookAt(x, 1.15, z)
}

const hero = await createBaseHero((ask.get('faction') as FactionId | null) ?? 'stone')
if (!hero) throw new Error('the fighter did not load')
scene.add(hero.root)
const dust = new LandingDust()
scene.add(dust.object)
const plants: FootPlant[] = []
const flip = KarateFlip.find(hero.root, {
  onFootPlant: (p) => {
    plants.push(p)
    dust.burst(p)
  },
})!
const step = (dt: number): void => {
  hero.update(dt)
  flip.update(dt)
  dust.update(dt)
}
const home = (): void => {
  flip.cancel()
  hero.root.position.set(0, 0, 0)
  plants.length = 0
  for (let i = 0; i < 90; i++) step(1 / 60)
}
home()

const nav = document.querySelector('nav')!
for (const kind of FLIP_KINDS) {
  const b = document.createElement('button')
  b.textContent = kind
  b.onclick = () => flip.start(kind)
  nav.append(b)
}

let byHand = false
const bones = (n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(hero.root.getObjectByName(n)!.matrixWorld)
const elbow = (s: string): number => {
  const [a, b, c] = [bones(`upperarm_${s}`), bones(`lowerarm_${s}`), bones(`hand_${s}`)]
  return THREE.MathUtils.radToDeg(b.clone().sub(a).angleTo(c.sub(b)))
}
const lab = {
  hero, flip, dust, scene, camera, renderer,
  /** One row of pictures of a flip at the given times (s). */
  sheet(kind: FlipKind, times: number[], view = 'side', w = 260, h = 340): string {
    byHand = true
    renderer.setPixelRatio(1)
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const c = document.createElement('canvas')
    c.width = w * times.length
    c.height = h
    const g = c.getContext('2d')!
    home()
    flip.start(kind)
    let t = 0
    times.forEach((at, i) => {
      for (; t < at - 1e-6; t += 1 / 120) step(1 / 120)
      see(view, hero.root.position.x, hero.root.position.z)
      sun.position.set(hero.root.position.x + 4, 8, hero.root.position.z + 5)
      sun.target.position.copy(hero.root.position)
      renderer.render(scene, camera)
      g.drawImage(renderer.domElement, i * w, 0)
      g.font = '16px sans-serif'
      g.fillText(`${at.toFixed(2)} ${flip.active ? flip.sample.phase : 'stand'}`, i * w + 8, 20)
    })
    return c.toDataURL('image/jpeg', 0.9)
  },
  /** On the real body: how far planted feet move, how low feet get, the least elbow bend, the quickest joint. */
  gauge(kind: FlipKind, fps = 120): Record<string, unknown> {
    byHand = true
    home()
    const [l, r] = footTimes(kind)
    const stand = { l: bones('ball_l'), r: bones('ball_r') }
    const on: Record<string, THREE.Vector3 | null> = { l: null, r: null }
    const out = { slideOff: 0, slideOn: 0, lowest: 9, least: 999, most: 0, jolt: 0, joltAt: '', apex: 0, end: 0 }
    const names = ['upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r', 'pelvis', 'spine_03', 'Head']
    const turn = (n: string): THREE.Quaternion => hero.root.getObjectByName(n)!.quaternion.clone()
    let was = names.map(turn)
    flip.start(kind)
    const total = flipDuration(kind)
    for (let i = 0; i < Math.ceil((total + 0.2) * fps); i++) {
      step(1 / fps)
      const t = (i + 1) / fps
      for (const [s, f] of [['l', l], ['r', r]] as const) {
        const b = bones(`ball_${s}`)
        if (t < f.off) out.slideOff = Math.max(out.slideOff, b.distanceTo(stand[s]))
        if (t >= f.on && t < total - 0.3) out.slideOn = Math.max(out.slideOn, b.distanceTo((on[s] ??= b)))
        out.lowest = Math.min(out.lowest, b.y)
        const e = elbow(s)
        if (e < out.least) out.least = e
        if (e > out.most) out.most = e
      }
      out.apex = Math.max(out.apex, bones('pelvis').y)
      const now = names.map(turn)
      now.forEach((q, j) => {
        const v = THREE.MathUtils.radToDeg(q.angleTo(was[j]))
        if (v > out.jolt) {
          out.jolt = v
          out.joltAt = `${names[j]}@${t.toFixed(3)}`
        }
      })
      was = now
    }
    out.end = hero.root.position.length()
    return { ...out, plants: plants.map((p) => ({ foot: p.foot, at: p.at, strength: p.strength, y: p.y })) }
  },
}
Object.assign(window, { lab })

const slow = Number(ask.get('slow') ?? 1)
let last = performance.now()
const frame = (now: number): void => {
  requestAnimationFrame(frame)
  if (byHand) return
  const dt = Math.min(0.05, (now - last) / 1000) * slow
  last = now
  if (renderer.domElement.width !== innerWidth * devicePixelRatio) {
    renderer.setPixelRatio(devicePixelRatio)
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  step(dt)
  see(ask.get('view') ?? 'three', hero.root.position.x, hero.root.position.z)
  renderer.render(scene, camera)
}
requestAnimationFrame(frame)

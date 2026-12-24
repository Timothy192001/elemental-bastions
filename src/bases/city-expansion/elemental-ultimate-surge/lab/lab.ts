// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/elemental-ultimate-surge/lab/?faction=tide
// Buttons fill the gauge; R or the gauge itself unleashes. `window.lab` steps it by hand for shots.cjs.
import * as THREE from 'three'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { ElementalSurge, FactionUltimatesVfx, SurgeBody, createSurgeGauge, type DescentWorld, type Foe, type Stand, type SurgeEvent, type SurgeTier } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa9b8)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.4))
const sun = new THREE.DirectionalLight(0xfff0d6, 2.8)
sun.position.set(-14, 24, 8)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, far: 70 })
scene.add(sun, sun.target)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0x77715e, roughness: 1 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.add(floor)

// a wall 6 m high with merlons on its edge, behind the ground the fighter stands on
const WALL = { back: -9, front: -4, high: 6, merlon: 1 }
const stone = new THREE.MeshStandardMaterial({ color: 0x8d8779, roughness: 0.95 })
const block = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stone)
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}
block(44, WALL.high, WALL.front - WALL.back, 0, WALL.high / 2, (WALL.front + WALL.back) / 2)
for (let x = -21; x <= 21; x += 2) block(1.1, WALL.merlon, 0.5, x, WALL.high + WALL.merlon / 2, WALL.front - 0.25)
const world: DescentWorld = {
  top: (x, z) => (z > WALL.back && z < WALL.front ? WALL.high + (z > WALL.front - 0.5 && Math.abs(((x + 21) % 2 + 2) % 2 - 1) > 0.45 ? WALL.merlon : 0) : 0),
  free: (_x, z) => z > WALL.front + 0.5,
}

const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 300)
const plumes = new Plumes(scene)
const vfx = new FactionUltimatesVfx(scene, { tier: (ask.get('tier') as SurgeTier | null) ?? 'high' })

// straw men, thrown about by whatever meets them
interface Dummy extends Foe { vx: number; vy: number; vz: number; hx: number; hz: number; mesh: THREE.Mesh }
const straw = new THREE.MeshStandardMaterial({ color: 0xb79a5a, roughness: 1 })
const dummies: Dummy[] = [[0, 3], [2.4, 6], [-3, 5], [-5.5, 1], [5, 1.5], [0.8, 11], [-4.4, 10.5]].map(([x, z], id) => {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.1, 4, 10), straw)
  mesh.castShadow = true
  scene.add(mesh)
  return { id, x, y: 0, z, hx: x, hz: z, vx: 0, vy: 0, vz: 0, mesh }
})
function throwAbout(dt: number, events: readonly SurgeEvent[]): void {
  for (const e of events) {
    if (e.kind === 'hit') Object.assign(dummies[e.id], { vx: e.pushX, vy: e.lift, vz: e.pushZ })
    if (e.kind === 'draw') {
      dummies[e.id].x += e.dx
      dummies[e.id].z += e.dz
    }
  }
  for (const d of dummies) {
    d.x += d.vx * dt
    d.z = Math.max(WALL.front + 0.4, d.z + d.vz * dt)
    d.vy -= 20 * dt
    d.y = Math.max(0, d.y + d.vy * dt)
    const slow = Math.exp(-(d.y > 0 ? 0.4 : 6) * dt)
    d.vx *= slow
    d.vz *= slow
    d.mesh.position.set(d.x, d.y + 0.85, d.z)
    d.mesh.rotation.set(d.vz * 0.08, 0, -d.vx * 0.08)
  }
}

class Player {
  readonly surge: ElementalSurge
  readonly body: SurgeBody
  readonly log: string[] = []
  constructor(readonly hero: BaseHero, readonly faction: FactionId) {
    this.surge = new ElementalSurge(faction)
    this.body = new SurgeBody(hero.captain, hero.state)
  }
  get stand(): Stand {
    const p = this.hero.root.position
    return { x: p.x, y: p.y, z: p.z, yaw: this.hero.root.rotation.y }
  }
  place(high: boolean): void {
    this.surge.reset()
    this.body.release()
    this.hero.root.position.set(0, high ? WALL.high : 0, high ? WALL.front - 1 : 0)
    this.log.length = 0
  }
  unleash(): boolean {
    return this.surge.unleash(this.stand, world)
  }
  step(dt: number): void {
    const { surge, hero } = this
    const events = surge.step(dt, dummies, this.stand)
    const at = hero.root.position
    const dive = surge.diving()
    if (dive) at.set(dive.at.x, dive.at.y, dive.at.z)
    for (const e of events) {
      if (e.kind !== 'draw') this.log.push(e.kind === 'hit' ? `hit ${e.id} ${e.damage.toFixed(1)}` : e.kind)
      if (e.kind !== 'blast') continue
      at.set(e.blast.x, e.blast.y, e.blast.z)
      vfx.blast(e.blast, e.late)
    }
    this.body.update(surge)
    if (surge.gathered > 0) vfx.gather(this.faction, at.x, at.y, at.z, hero.root.rotation.y, surge.gathered, dt)
    hero.update(dt)
    hero.state.flipped = hero.state.landed = false
    throwAbout(dt, events)
    vfx.update(dt)
    plumes.update(dt)
  }
}

const made = new Map<FactionId, Player>()
async function player(f: FactionId): Promise<Player> {
  let it = made.get(f)
  if (!it) {
    const hero = await createBaseHero(f)
    if (!hero) throw new Error(`no fighter for ${f}`)
    it = new Player(hero, f)
    made.set(f, it)
    scene.add(hero.root)
    it.place(false)
  }
  for (const o of made.values()) o.hero.root.visible = o === it
  return it
}

const VIEWS: Record<string, [number[], number[]]> = {
  three: [[-10.5, 6.2, 13.5], [0, 1.4, 2]],
  side: [[-19, 5, 6], [0, 2.2, 5]],
  body: [[-4.2, 1.9, 3.6], [0, 1.2, 0.2]],
  play: [[1, 3.4, -7], [0, 1.6, 4]],
  ahead: [[-9.5, 5.4, 19.5], [0, 1.3, 9]],
  close: [[-3.5, 3, 10.5], [-1, 0.8, 6]],
  wall: [[-15, 7.5, 13], [0, 3, 0.5]],
}
function see(view: string): void {
  const [from, to] = VIEWS[view] ?? VIEWS.three
  camera.position.fromArray(from)
  camera.lookAt(new THREE.Vector3().fromArray(to))
}
function size(w: number, h: number, ratio = 1): void {
  renderer.setPixelRatio(ratio)
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}

let byHand = false
let me = await player((ask.get('faction') as FactionId | null) ?? 'flame')
const gauge = createSurgeGauge({ faction: me.faction, keyHint: 'R', onUnleash: () => void me.unleash() })

const lab = {
  scene, camera, renderer, vfx, gauge, dummies,
  /** One row of pictures, `times` in seconds from the press. */
  async sheet(f: FactionId, times: number[], o: { high?: boolean; view?: string; w?: number; h?: number; tier?: SurgeTier; foes?: boolean } = {}) {
    byHand = true
    const it = await player(f)
    const { w = 420, h = 300 } = o
    vfx.setTier(o.tier ?? 'high')
    vfx.clear()
    plumes.clear()
    size(w, h)
    it.place(!!o.high)
    for (const d of dummies) {
      Object.assign(d, { x: d.hx, y: 0, z: d.hz, vx: 0, vy: 0, vz: 0 })
      d.mesh.visible = o.foes ?? true
    }
    for (let i = 0; i < 40; i++) it.step(1 / 60)
    it.surge.meter.refund(1)
    it.unleash()
    see(o.view ?? (o.high ? 'wall' : 'three'))
    vfx.syncScale(renderer, camera)
    const c = document.createElement('canvas')
    c.width = w * times.length
    c.height = h
    const g = c.getContext('2d')!
    let t = 0
    times.forEach((at, i) => {
      for (; t < at - 1e-6; t += 1 / 60) it.step(1 / 60)
      renderer.render(scene, camera)
      g.drawImage(renderer.domElement, i * w, 0)
      g.font = '14px sans-serif'
      g.fillStyle = '#111'
      g.fillText(at.toFixed(2), i * w + 8, 18)
    })
    return { url: c.toDataURL('image/jpeg', 0.9), log: [...it.log], blow: it.surge.blowAt, clip: it.hero.state.bend?.clip ?? '' }
  },
  /** What this module costs with one of each out: ms of `update`, draw calls and triangles, programs made after `warm`. */
  cost(tier: SurgeTier) {
    byHand = true
    size(320, 200)
    vfx.setTier(tier)
    vfx.warm(renderer, scene, camera)
    const programs = renderer.info.programs!.length
    const all = (): void => FACTION_IDS.forEach((f, i) => vfx.blast({ faction: f, x: i * 4 - 6, y: 0, z: 0, yaw: 0, drop: 0 }))
    let most = 0, sum = 0
    const N = 300
    for (let r = 0; r < N; r++) {
      if (r % 100 === 0) all()
      const t = performance.now()
      vfx.update(1 / 60)
      const ms = performance.now() - t
      sum += ms
      most = Math.max(most, ms)
    }
    vfx.clear()
    all()
    for (let i = 0; i < 36; i++) vfx.update(1 / 60)
    renderer.info.autoReset = false
    const count = (): [number, number] => {
      renderer.info.reset()
      renderer.render(scene, camera)
      return [renderer.info.render.calls, renderer.info.render.triangles]
    }
    count()
    const on = count()
    vfx.group.visible = false
    const off = count()
    vfx.group.visible = true
    renderer.info.autoReset = true
    const late = renderer.info.programs!.length - programs
    vfx.clear()
    return { tier, ms: +(sum / N).toFixed(3), worstMs: +most.toFixed(2), calls: on[0] - off[0], triangles: on[1] - off[1], programsAfterWarm: late }
  },
}
Object.assign(window, { lab })

const nav = document.querySelector('nav')!
const button = (label: string, act: () => void): void => {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = act
  nav.append(b)
}
let row = 0
button('Blow', () => me.surge.did('blow', { combo: ++row }))
button('Finisher', () => (me.surge.did('finisher', { combo: ++row }), (row = 0)))
button('Parry', () => me.surge.did('parry'))
button('Flip', () => me.surge.did('flip'))
button('Fill', () => me.surge.meter.refund(1))
button('Ground', () => me.place(false))
button('Wall', () => me.place(true))
for (const f of FACTION_IDS) button(FACTION_NAMES[f], () => void player(f).then((it) => (me = it, gauge.setFaction(f))))
addEventListener('keydown', (e) => e.code === 'KeyR' && !e.repeat && me.unleash())
Object.assign(window, { ready: true })

let last = performance.now()
const frame = (now: number): void => {
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (byHand) return
  if (renderer.domElement.width !== Math.floor(innerWidth * devicePixelRatio)) size(innerWidth, innerHeight, devicePixelRatio)
  me.step(dt)
  gauge.update({ share: me.surge.meter.share, busy: me.surge.busy })
  see(me.stand.y > 1 || me.surge.descent ? 'wall' : ask.get('view') ?? 'three')
  vfx.syncScale(renderer, camera)
  renderer.render(scene, camera)
}
requestAnimationFrame(frame)

// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/elemental-combo-chains/lab/?faction=stone
// Strike: the button, a click or J. Flips: the buttons. `window.lab` steps it by hand for pictures and measurements.
import * as THREE from 'three'
import { FLIP, type FlipDir } from '../../../../game/flip-arc.ts'
import { FACTION_IDS, FACTION_NAMES, toElement, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { CHAINS, ComboBody, ComboChain, ElementalFinishers, FINISHERS, flipOfMove, planStrike, type ChainEvent, type FinisherTier } from '../index.ts'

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
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, far: 40 })
scene.add(sun, sun.target)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x77715e, roughness: 1 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
const grid = new THREE.GridHelper(120, 120, 0x615b4b, 0x6d6756)
grid.position.y = 0.002
scene.add(floor, grid)
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200)

const finishers = new ElementalFinishers(scene, { tier: (ask.get('tier') as FinisherTier | null) ?? 'high' })

class Fighter {
  readonly chain: ComboChain
  readonly body: ComboBody
  /** the little of move.ts a flip needs */
  readonly mv = { flipT: -1, flipDir: 'back' as FlipDir, y: 0, vy: 0, vx: 0, vz: 0 }
  readonly log: string[] = []
  private readonly hand = new THREE.Vector3()
  constructor(readonly hero: BaseHero, readonly faction: FactionId) {
    this.chain = new ComboChain(faction)
    this.body = new ComboBody(hero.captain, hero.state)
  }

  flip(dir: FlipDir): void {
    const { mv } = this
    if (mv.y > 0 || !this.chain.canFlip) return
    mv.flipT = 0
    mv.flipDir = dir
    mv.vy = 7.6
    mv.y = 0.01
    const yaw = this.hero.root.rotation.y, a = yaw + { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[dir]
    mv.vx = Math.sin(a) * 2.2
    mv.vz = Math.cos(a) * 2.2
    this.hero.state.flipped = true
    this.hero.state.flipDir = dir
  }

  step(dt: number): void {
    const { hero, mv, chain, body } = this
    const s = hero.state, at = hero.root.position
    const events: readonly ChainEvent[] = chain.step(dt, flipOfMove(mv))
    for (const e of events) if (e.kind === 'flip-cancel') mv.flipT = -1
    if (mv.flipT >= 0 && (mv.flipT += dt) >= FLIP.time) mv.flipT = -1
    if (mv.y > 0) {
      mv.vy -= 17 * dt
      mv.y = Math.max(0, mv.y + mv.vy * dt)
      at.x += mv.vx * dt
      at.z += mv.vz * dt
      if (mv.y === 0) {
        s.landed = true
        s.landImpact = 0.5
      }
    }
    at.y = mv.y
    s.grounded = mv.y <= 0
    s.vy = mv.y > 0 ? mv.vy : 0
    body.update(chain)
    const yaw = hero.root.rotation.y
    at.x += Math.cos(yaw) * body.step.left + Math.sin(yaw) * body.step.ahead
    at.z += -Math.sin(yaw) * body.step.left + Math.cos(yaw) * body.step.ahead
    hero.update(dt)
    s.flipped = s.landed = false
    finishers.update(dt)
    for (const e of events) {
      this.log.push(e.kind === 'flip-cancel' ? `cancel ${e.dir}` : `${e.kind} ${e.index}`)
      if (e.kind !== 'hit' || !e.finisher) continue
      body.limb(e.strike.limb === 'foot_r' ? 'hand_r' : e.strike.limb, this.hand)
      finishers.cast(this.faction, at.x, at.z, yaw, this.hand, e.late)
    }
  }

  home(): void {
    this.chain.interrupt()
    Object.assign(this.mv, { flipT: -1, y: 0, vy: 0 })
    this.hero.root.position.set(0, 0, 0)
    this.log.length = 0
    finishers.clear()
    for (let i = 0; i < 60; i++) this.step(1 / 60)
  }
}

const made = new Map<FactionId, Fighter>()
async function fighter(f: FactionId): Promise<Fighter> {
  let it = made.get(f)
  if (!it) {
    const hero = await createBaseHero(f)
    if (!hero) throw new Error(`no fighter for ${f}`)
    it = new Fighter(hero, f)
    made.set(f, it)
    scene.add(hero.root)
  }
  for (const o of made.values()) o.hero.root.visible = o === it
  return it
}

const VIEWS: Record<string, [number, number, number]> = { side: [-7, 1.6, 0.9], three: [-4.8, 2.4, -4.6], front: [-3.4, 1.9, 8.4], left: [7, 1.6, 0.9] }
function see(at: THREE.Vector3, view: string, far = 1): void {
  const v = VIEWS[view] ?? VIEWS.three
  const ahead = view === 'three' ? 2.4 : view === 'front' ? 2 : 0.9
  camera.position.set(at.x + v[0] * far, v[1] * far, at.z + v[2] * far)
  camera.lookAt(at.x, 1.05 + at.y * 0.5, at.z + ahead)
  sun.position.set(at.x - 6, 11, at.z + 3)
  sun.target.position.set(at.x, 0, at.z + 2)
}
function size(w: number, h: number, ratio = 1): void {
  renderer.setPixelRatio(ratio)
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}

let byHand = false
/** When to press so that each window is met. `flip`: the chain is come into out of one, pressed early in it. */
function script(f: FactionId, flip: boolean): number[] {
  const [a, b] = CHAINS[f]
  return flip ? [0.3, 0.62 + b.linkFrom] : [0, a.linkFrom - 0.03, a.linkFrom + b.linkFrom - 0.03]
}
const lab = {
  scene, camera, renderer, finishers,
  /** One row of pictures of a chain, `times` in seconds from its start. */
  async sheet(f: FactionId, times: number[], o: { flip?: FlipDir; view?: string; w?: number; h?: number; far?: number; tier?: FinisherTier; press?: number[] } = {}) {
    byHand = true
    const it = await fighter(f)
    const { w = 300, h = 300 } = o
    finishers.setTier(o.tier ?? 'high')
    size(w, h)
    it.home()
    const c = document.createElement('canvas')
    c.width = w * times.length
    c.height = h
    const g = c.getContext('2d')!
    const press = o.press ?? script(f, !!o.flip)
    if (o.flip) it.flip(o.flip)
    let t = 0
    times.forEach((at, i) => {
      for (; t < at - 1e-6; t += 1 / 60) {
        while (press.length && press[0] <= t + 1e-6) {
          press.shift()
          it.chain.press()
        }
        it.step(1 / 60)
      }
      see(it.hero.root.position, o.view ?? 'three', o.far)
      renderer.render(scene, camera)
      g.drawImage(renderer.domElement, i * w, 0)
      g.font = '14px sans-serif'
      g.fillStyle = '#111'
      const s = it.chain.striking ? it.chain.strike!.name : it.mv.y > 0 ? 'flip' : ''
      g.fillText(`${at.toFixed(2)} ${s}`, i * w + 8, 18)
    })
    return { url: c.toDataURL('image/jpeg', 0.9), log: [...it.log] }
  },
  /** Which clip each strike plays, where in it the blow is, and how much of its wind-up is cut (seconds). */
  async clips(f: FactionId) {
    const it = await fighter(f)
    return CHAINS[f].map((s) => {
      const p = planStrike(it.hero.captain.animator.motion!.body.lib, s)!
      return `${s.name}: ${p.name} (${p.clip.from}) blow ${p.plan.strike.toFixed(2)} from ${p.plan.from.toFixed(2)} waits ${p.plan.wait.toFixed(2)}`
    })
  },
  /** Over a whole chain on the real body: how far a standing foot slides in a tick, how low the balls of the feet get, the straightest elbow and knee (degrees from straight), the quickest joint (degrees a tick), and how far the blow's own hand or foot is ahead when it lands. */
  async gauge(f: FactionId, flip?: FlipDir) {
    byHand = true
    const it = await fighter(f)
    it.home()
    const press = script(f, !!flip)
    if (flip) it.flip(flip)
    const bone = (n: string): THREE.Object3D => it.hero.root.getObjectByName(n)!
    const at = (n: string): THREE.Vector3 => bone(n).getWorldPosition(new THREE.Vector3())
    const bend = (a: string, b: string, c: string): number => THREE.MathUtils.radToDeg(at(b).sub(at(a)).angleTo(at(c).sub(at(b))))
    const names = ['pelvis', 'spine_03', 'Head', 'upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r']
    const out = { slide: 0, slideAt: '', low: 9, elbow: 180, knee: 180, jolt: 0, joltAt: '', reach: [] as string[] }
    let feet: THREE.Vector3[] | null = null
    let turns = names.map((n) => bone(n).quaternion.clone())
    for (let i = 0; i < 200; i++) {
      const t = i / 60
      while (press.length && press[0] <= t + 1e-6) {
        press.shift()
        it.chain.press()
      }
      const before = it.log.length
      it.step(1 / 60)
      it.hero.root.updateMatrixWorld(true)
      const now = [at('ball_l'), at('ball_r')]
      now.forEach((p, k) => {
        out.low = Math.min(out.low, p.y)
        const w = feet?.[k]
        if (!w || it.mv.y > 0 || p.y >= 0.05 || w.y >= 0.05) return
        const d = Math.hypot(p.x - w.x, p.z - w.z)
        if (d > out.slide) [out.slide, out.slideAt] = [d, `${k ? 'r' : 'l'}@${t.toFixed(2)}`]
      })
      feet = now
      for (const s of ['l', 'r']) {
        out.elbow = Math.min(out.elbow, bend(`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`))
        out.knee = Math.min(out.knee, bend(`thigh_${s}`, `calf_${s}`, `foot_${s}`))
      }
      const q = names.map((n) => bone(n).quaternion.clone())
      q.forEach((v, k) => {
        const d = THREE.MathUtils.radToDeg(v.angleTo(turns[k]))
        if (d > out.jolt) {
          out.jolt = d
          out.joltAt = `${names[k]}@${t.toFixed(2)}`
        }
      })
      turns = q
      for (const e of it.log.slice(before)) if (e.startsWith('hit')) out.reach.push(`${e}: ${(at(it.chain.strike!.limb).z - it.hero.root.position.z).toFixed(2)} m`)
    }
    return { ...out, log: [...it.log], end: it.hero.root.position.toArray().map((v) => +v.toFixed(2)) }
  },
  /** What a frame costs this module: ms of `update` with one of each out, draw calls and triangles it adds, programs. */
  async cost(tier: FinisherTier = 'high') {
    byHand = true
    size(320, 200)
    finishers.clear()
    finishers.setTier(tier)
    const all = (): void => FACTION_IDS.forEach((f, i) => finishers.cast(f, i * 3 - 4, 0, 0))
    finishers.warm(renderer, scene, camera)
    const programs = renderer.info.programs!.length
    let most = 0
    let sum = 0
    const N = 300
    for (let r = 0; r < N; r++) {
      if (r % 40 === 0) all()
      const t = performance.now()
      finishers.update(1 / 60)
      const ms = performance.now() - t
      sum += ms
      most = Math.max(most, ms)
    }
    finishers.clear()
    all()
    for (let i = 0; i < 16; i++) finishers.update(1 / 60)
    renderer.info.autoReset = false
    const count = (): [number, number] => {
      renderer.info.reset()
      renderer.render(scene, camera)
      return [renderer.info.render.calls, renderer.info.render.triangles]
    }
    count()
    const on = count()
    finishers.group.visible = false
    const off = count()
    finishers.group.visible = true
    renderer.info.autoReset = true
    const late = renderer.info.programs!.length - programs
    finishers.clear()
    return { tier, ms: +(sum / N).toFixed(3), worstMs: +most.toFixed(2), calls: on[0] - off[0], triangles: on[1] - off[1], programsAfterCompile: late }
  },
  chains: CHAINS, lives: FINISHERS,
}
Object.assign(window, { lab })

const first = await fighter((ask.get('faction') as FactionId | null) ?? 'stone')
first.home()
let mine = first
const nav = document.querySelector('nav')!
const button = (label: string, act: () => void): void => {
  const b = document.createElement('button')
  b.textContent = label
  b.onpointerdown = (e) => {
    e.stopPropagation()
    act()
  }
  nav.append(b)
}
button('Strike', () => mine.chain.press())
for (const [label, dir] of [['Backflip', 'back'], ['Side flip left', 'left'], ['Side flip right', 'right']] as const) button(label, () => mine.flip(dir))
for (const f of FACTION_IDS) button(FACTION_NAMES[f], () => void fighter(f).then((it) => (mine = it)))
addEventListener('pointerdown', () => mine.chain.press())
addEventListener('keydown', (e) => e.code === 'KeyJ' && !e.repeat && mine.chain.press())
Object.assign(window, { ready: true, element: toElement(first.faction) })

const slow = Number(ask.get('slow') ?? 1)
let last = performance.now()
const frame = (now: number): void => {
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000) * slow
  last = now
  if (byHand) return
  if (renderer.domElement.width !== Math.floor(innerWidth * devicePixelRatio)) size(innerWidth, innerHeight, devicePixelRatio)
  mine.step(dt)
  see(mine.hero.root.position, ask.get('view') ?? 'three')
  renderer.render(scene, camera)
}
requestAnimationFrame(frame)

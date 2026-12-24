// Dev only (not in the build): `npm run dev`, then /src/bases/city-expansion/combat-feel-juice/lab/?faction=flame&tier=high
// A real fighter flips and kicks before a wall with a gate. Reduce Motion follows the device and the game's settings.
// `window.lab` steps it by hand for pictures and measurements (shots.cjs).
import * as THREE from 'three'
import { FLIP, type FlipDir } from '../../../../game/flip-arc.ts'
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { CombatFeelJuice, trailMoveOf, type ImpactKind, type JuiceTier, type Limb } from '../index.ts'

const ask = new URLSearchParams(location.search)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa9b8)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.4))
const sun = new THREE.DirectionalLight(0xfff0d6, 2.8)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 })
sun.position.set(-6, 11, -5)
scene.add(sun)
const solid = (w: number, h: number, d: number, color: number, x: number, y: number, z: number): void => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.95 }))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  scene.add(m)
}
solid(120, 0.2, 120, 0x77715e, 0, -0.1, 0)
solid(12, 4.5, 1, 0x7d786c, -8.2, 2.25, 7)
solid(12, 4.5, 1, 0x7d786c, 8.2, 2.25, 7)
solid(4.4, 3.8, 0.4, 0x5b3f26, 0, 1.9, 7)
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200)
const juice = new CombatFeelJuice(scene, camera, { tier: (ask.get('tier') as JuiceTier | null) ?? 'high' })

const LIMB = new THREE.Vector3()
class Fighter {
  readonly mv = { flipT: -1, y: 0, vy: 0, vx: 0, vz: 0 }
  private kick = -1
  constructor(readonly hero: BaseHero, readonly faction: FactionId, readonly id: number) {}

  flip(dir: FlipDir): void {
    const { mv, hero } = this
    if (mv.y > 0) return
    const a = hero.root.rotation.y + { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[dir]
    Object.assign(mv, { flipT: 0, vy: 7.6, y: 0.01, vx: Math.sin(a) * 2.2, vz: Math.cos(a) * 2.2 })
    hero.state.flipped = true
    hero.state.flipDir = dir
    const move = trailMoveOf(dir)
    if (move) juice.trails.start(this.id, this.faction, move, undefined, true)
  }

  /** a finisher's trail along a made arc in front of the body (the module knows no clips) */
  strike(limb: Limb): void {
    this.kick = 0
    juice.trails.start(this.id, this.faction, 'finisher', limb, true)
  }

  step(dt: number): void {
    const { mv, hero, id } = this
    const s = hero.state
    const at = hero.root.position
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
    hero.update(dt)
    s.flipped = s.landed = false
    if (mv.flipT >= 0) {
      for (let i = 0; i < 4; i++) if (juice.trails.wants(id, i) && hero.captain.animator.limbEnd(i, LIMB)) juice.trails.feed(id, i, LIMB.x, LIMB.y, LIMB.z)
      mv.flipT += dt
      if (mv.flipT >= FLIP.time || mv.y === 0) {
        mv.flipT = -1
        juice.trails.end(id)
      }
    } else if (this.kick >= 0) {
      const u = Math.min(1, this.kick / 0.24)
      const a = -1.7 + 2.5 * u * u * (3 - 2 * u)
      const x = at.x - Math.sin(a) * 1.05
      const y = at.y + 0.5 + u
      const z = at.z + Math.cos(a) * 1.05
      juice.trails.feed(id, 1, x, y, z)
      this.kick += dt
      if (u >= 1) {
        this.kick = -1
        juice.trails.end(id)
        juice.impact('finisher', { x, y, z, nz: 1, faction: this.faction, ground: 0, mine: true })
      }
    }
  }

  home(): void {
    Object.assign(this.mv, { flipT: -1, y: 0, vy: 0 })
    this.kick = -1
    this.hero.root.position.set(0, 0, 0)
    juice.clear()
    for (let i = 0; i < 40; i++) this.step(1 / 60)
  }
}

const made = new Map<FactionId, Fighter>()
async function fighter(f: FactionId): Promise<Fighter> {
  let it = made.get(f)
  if (!it) {
    const hero = await createBaseHero(f)
    if (!hero) throw new Error(`no fighter for ${f}`)
    it = new Fighter(hero, f, made.size + 1)
    made.set(f, it)
    scene.add(hero.root)
  }
  for (const o of made.values()) o.hero.root.visible = o === it
  return it
}

const SPOT: Record<'cannon' | 'gate' | 'slam', [number, number, number, number, number]> = { cannon: [-3.4, 3, 6.45, 0, -1], gate: [0, 1.7, 6.75, 0, -1], slam: [1.2, 0.1, 1.6, 1, 0] }
function land(kind: ImpactKind, faction: FactionId): void {
  const [x, y, z, ny, nz] = SPOT[kind as 'gate'] ?? SPOT.slam
  juice.impact(kind, { x, y, z, ny, nz, faction, ground: 0, mine: true })
}

const EYE = { side: [-5.2, 1.7, -0.6, 1.3, -0.6], back: [-2.3, 2.2, -6.2, 1.3, 3], wall: [-5, 2.2, 0.4, 1.6, 6] } as const
let view: keyof typeof EYE = 'back'
function draw(): void {
  const [x, y, z, h, to] = EYE[view]
  camera.position.set(x, y, z)
  camera.lookAt(view === 'wall' ? -1 : 0, h, to)
}
function size(w: number, h: number, ratio = 1): void {
  renderer.setPixelRatio(ratio)
  renderer.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
function frame(it: Fighter, dt: number): void {
  it.step(dt)
  juice.shake.remove()
  draw()
  juice.update(dt)
  juice.shake.apply(dt)
}

let byHand = false
const lab = {
  juice, renderer,
  /** a row of pictures: `what` begins at 0, one for each of `times` (s) */
  async sheet(f: FactionId, what: string, times: number[], o: { view?: keyof typeof EYE; w?: number; h?: number; tier?: JuiceTier } = {}) {
    byHand = true
    const it = await fighter(f)
    const { w = 320, h = 320 } = o
    view = o.view ?? 'side'
    size(w, h)
    juice.setTier(o.tier ?? 'high')
    it.home()
    if (what in SPOT) land(what as ImpactKind, f)
    else if (what === 'finisher') it.strike('foot_r')
    else it.flip(what as FlipDir)
    const c = document.createElement('canvas')
    c.width = w * times.length
    c.height = h
    const g = c.getContext('2d')!
    let t = 0
    times.forEach((at, i) => {
      for (; t < at - 1e-6; t += 1 / 60) frame(it, 1 / 60)
      renderer.render(scene, camera)
      g.drawImage(renderer.domElement, i * w, 0)
    })
    return c.toDataURL('image/jpeg', 0.9)
  },
  /** the worst there can be: every place for a ribbon taken, a burst of every faction each frame */
  async cost(tier: JuiceTier) {
    byHand = true
    const it = await fighter('stone')
    size(320, 180)
    it.home()
    juice.setTier(tier)
    await juice.warm(renderer)
    const quiet = { calls: 0, triangles: 0 }
    draw()
    renderer.render(scene, camera)
    Object.assign(quiet, renderer.info.render)
    const programs = renderer.info.programs!.length
    const ms: number[] = []
    let most = { calls: 0, triangles: 0 }
    for (let i = 0; i < 240; i++) {
      const t = i / 60
      if (i % 40 === 0) for (let k = 0; k < 6; k++) juice.trails.start(100 + k, FACTION_IDS[k % 4], 'backflip')
      const from = performance.now()
      for (let k = 0; k < 6; k++) for (let l = 0; l < 4; l++) juice.trails.feed(100 + k, l, k - 3, 1.2 + Math.sin(t * 12 + l) * 0.8, Math.cos(t * 12 + l) * 0.8)
      for (const f of FACTION_IDS) juice.impact('gate', { x: 0, y: 1, z: 2, faction: f, ground: 0 })
      juice.shake.remove()
      juice.update(1 / 60)
      juice.shake.apply(1 / 60)
      ms.push(performance.now() - from)
      if (i % 40 === 39) {
        renderer.render(scene, camera)
        const { calls, triangles } = renderer.info.render
        most = { calls: Math.max(most.calls, calls - quiet.calls), triangles: Math.max(most.triangles, triangles - quiet.triangles) }
      }
    }
    ms.sort((a, b) => a - b)
    juice.clear()
    return { tier, ...most, compiled: renderer.info.programs!.length - programs, ms: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(3), ms95: +ms[228].toFixed(3), error: renderer.getContext().getError() }
  },
  /** how far a point in the middle distance moves on a screen `h` pixels high (the tremble alone, pixels) */
  async tremble(kind: 'cannon' | 'gate' | 'slam', h: number) {
    byHand = true
    const it = await fighter('stone')
    view = 'back'
    it.home()
    draw()
    const rest = camera.quaternion.clone()
    land(kind, 'stone')
    let most = 0
    let last = 0
    for (let i = 0; i < 90; i++) {
      frame(it, 1 / 60)
      const a = THREE.MathUtils.radToDeg(camera.quaternion.angleTo(rest))
      most = Math.max(most, a)
      if (!camera.quaternion.equals(rest)) last = i / 60
    }
    return { kind, degrees: +most.toFixed(2), pixels: +((most / camera.fov) * h).toFixed(1), seconds: +last.toFixed(2) }
  },
}
Object.assign(window, { lab })

const ui = document.getElementById('ui')!
let faction = (FACTION_IDS as readonly string[]).includes(ask.get('faction') ?? '') ? (ask.get('faction') as FactionId) : 'flame'
const button = (text: string, act: () => void): void => {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = act
  ui.append(b)
}
const pick = document.createElement('select')
for (const f of FACTION_IDS) pick.add(new Option(FACTION_NAMES[f], f, false, f === faction))
pick.onchange = () => void fighter((faction = pick.value as FactionId))
ui.append(pick)
const mine = (): Fighter | undefined => made.get(faction)
button('Backflip', () => mine()?.flip('back'))
button('Side flip left', () => mine()?.flip('left'))
button('Side flip right', () => mine()?.flip('right'))
button('Finisher', () => mine()?.strike('foot_r'))
button('Wall cannon', () => land('cannon', faction))
button('Gate hit', () => land('gate', faction))
button('Slam', () => land('slam', faction))

let last = 0
function loop(now: number): void {
  requestAnimationFrame(loop)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  const it = mine()
  if (byHand || !it) return
  if (renderer.domElement.clientWidth !== innerWidth || renderer.domElement.clientHeight !== innerHeight) size(innerWidth, innerHeight, Math.min(2, devicePixelRatio))
  if (it.mv.y === 0 && it.mv.flipT < 0) it.hero.root.position.multiplyScalar(Math.exp(-3 * dt)) // (walks itself home)
  frame(it, dt)
  renderer.render(scene, camera)
}
void fighter(faction).then(() => {
  Object.assign(window, { ready: true })
  requestAnimationFrame(loop)
})

// What the tests stand on: a page that is not there, a match of the game as far as `host.ts` reads one, a hero on the shared
// skeleton with something loose to hang, and the real raid without its picture. Imported by tests alone.
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { makeCaptainState } from '../../game/captain.ts'
import { makeMoveState } from '../../game/move.ts'
import { BONES, PARENT } from '../../game/motion-rig.ts'
import type { ElementId } from '../../game/elements.ts'
import type { Walker } from './arena-defense.ts'
import type { GameFighter, GameLike } from './host.ts'

// ---- a page ----

type Listener = (e: unknown) => void

/** As much of an element as the HUD parts touch. */
export class FakeElement {
  children: FakeElement[] = []
  parent: FakeElement | null = null
  id = ''
  className = ''
  textContent = ''
  innerHTML = ''
  type = ''
  hidden = false
  tabIndex = 0
  readonly tag: string
  readonly dataset: Record<string, string> = {}
  readonly attributes = new Map<string, string>()
  readonly listeners = new Map<string, Set<Listener>>()
  readonly style: Record<string, unknown> = { setProperty: () => undefined, removeProperty: () => undefined }
  readonly classes = new Set<string>()
  readonly classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (c: string) => void this.classes.delete(c),
    toggle: (c: string, on = !this.classes.has(c)) => (on ? this.classes.add(c) : this.classes.delete(c)),
    contains: (c: string) => this.classes.has(c),
  }
  private readonly found = new Map<string, FakeElement>()

  constructor(tag = 'div') {
    this.tag = tag
  }
  get parentElement(): FakeElement | null {
    return this.parent
  }
  append(...list: FakeElement[]): void {
    for (const e of list) {
      e.remove()
      e.parent = this
      this.children.push(e)
    }
  }
  appendChild(e: FakeElement): FakeElement {
    this.append(e)
    return e
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this)
    this.parent = null
  }
  /** (whatever `innerHTML` would have made: always the same one for the same question) */
  querySelector(q: string): FakeElement {
    let e = this.found.get(q)
    if (!e) this.found.set(q, (e = new FakeElement()))
    return e
  }
  querySelectorAll(q: string): FakeElement[] {
    return [0, 1].map((i) => this.querySelector(`${q}#${i}`))
  }
  setAttribute(k: string, v: string): void {
    this.attributes.set(k, v)
  }
  getAttribute(k: string): string | null {
    return this.attributes.get(k) ?? null
  }
  addEventListener(type: string, f: Listener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(f)
  }
  removeEventListener(type: string, f: Listener): void {
    this.listeners.get(type)?.delete(f)
  }
  send(type: string, e: Record<string, unknown> = {}): void {
    for (const f of this.listeners.get(type) ?? []) f({ type, target: this, button: 0, detail: 1, preventDefault: () => undefined, stopPropagation: () => undefined, ...e })
  }
  get listening(): number {
    let n = 0
    for (const s of this.listeners.values()) n += s.size
    return n
  }
  animate(): void { /* nothing moves here */ }
  focus(): void { /* nobody looks */ }
}

class FakeButton extends FakeElement {}

/** Puts a page into this process. `window` counts who listens. */
export function fakePage(): { window: FakeElement; hud: FakeElement } {
  const window = new FakeElement('window')
  const head = new FakeElement('head')
  const byId = (id: string): FakeElement | null => head.children.find((c) => c.id === id) ?? null
  const createElementNS = (_: string, tag: string): FakeElement => new FakeElement(tag)
  const document = { head, createElementNS, body: new FakeElement('body'), getElementById: byId, createElement: (tag: string) => (tag === 'button' ? new FakeButton(tag) : new FakeElement(tag)) }
  Object.assign(globalThis, { window, document, HTMLButtonElement: FakeButton, matchMedia: () => ({ matches: false }) })
  return { window, hud: new FakeElement('hud') }
}

// ---- a match ----

export function fakeFighter(id: number, el: ElementId, role: string, x: number, z: number): GameFighter {
  return {
    id, role, faction: el, bendEl: el, x, z, yaw: role === 'player' ? 0 : Math.PI, hp: 220, damage: 7, radius: 0.5, alive: true,
    kx: 0, kz: 0, hitsN: 0, staggersN: 0, parries: 0, swing: -1, swingStep: 0, combo: { step: -1, t: 0 }, mv: makeMoveState(),
    figure: { anim: { animator: { limbEnd: (_i, out) => (out.set(x, 1, z), true) } } },
  }
}

export interface FakeGame extends GameLike {
  me: GameFighter
  foe: GameFighter
  blows: { victim: number; damage: number; knock: number }[]
  /** the foe is struck by the player: the counters the game would move */
  land(victim: GameFighter): void
}

export function fakeGame(mode = 'trial2', hud?: FakeElement): FakeGame {
  const me = fakeFighter(1, 'fire', 'player', 0, 0)
  const foe = fakeFighter(2, 'water', 'captain', 0, 2)
  const game: FakeGame = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), fighters: [me, foe], mode: { id: mode }, phase: 'play', paused: false,
    hud: hud as unknown as HTMLElement, perf: { tier: 'high' }, me, foe, blows: [],
    hurtFighter(victim, _by, strike) {
      game.blows.push({ victim: victim.id, damage: strike.damage, knock: strike.knock })
      victim.hp -= strike.damage
      game.land(victim)
    },
    land(victim) {
      victim.hitsN++
    },
  }
  return game
}

// ---- the city's hero ----

/** The shared skeleton, with the coat's bones a robe hangs on. */
function figure(): THREE.Group {
  const at: Record<string, readonly [number, number, number]> = {
    root: [0, 0, 0], pelvis: [0, 0.95, 0], spine_01: [0, 1.05, 0], spine_02: [0, 1.17, 0], spine_03: [0, 1.3, 0], neck_01: [0, 1.5, 0], Head: [0, 1.6, 0.02],
    thigh: [0.09, 0.92, 0], calf: [0.11, 0.5, 0.04], foot: [0.12, 0.09, 0], ball: [0.13, 0.02, 0.14],
    clavicle: [0.03, 1.44, 0], upperarm: [0.18, 1.44, 0], lowerarm: [0.26, 1.18, 0.02], hand: [0.22, 1.24, 0.26],
  }
  const world = new Map<string, THREE.Vector3>()
  const bones = new Map<string, THREE.Bone>()
  const add = (name: string, parent: string | null, p: THREE.Vector3): void => {
    const b = new THREE.Bone()
    b.name = name
    b.position.copy(p).sub(parent ? world.get(parent)! : new THREE.Vector3())
    if (parent) bones.get(parent)!.add(b)
    bones.set(name, b)
    world.set(name, p)
  }
  BONES.forEach((name, i) => {
    const m = /^(.*)_([lr])$/.exec(name)
    const p = at[name] ?? (m && at[m[1]])
    if (p) add(name, PARENT[i] < 0 ? null : BONES[PARENT[i]], new THREE.Vector3(m?.[2] === 'r' ? -p[0] : p[0], p[1], p[2]))
  })
  for (const s of ['l', 'r']) for (const p of ['front', 'back']) {
    add(`skirt_${p}_${s}`, `thigh_${s}`, world.get(`thigh_${s}`)!.clone())
    add(`hem_${p}_${s}`, `calf_${s}`, world.get(`thigh_${s}`)!.clone())
  }
  const root = new THREE.Group()
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  root.add(bones.get('root')!, mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton([...bones.values()]))
  return root
}

/** A `BaseHero` in all but its body's files: no clip plays, so every bone's turn is this feature's or nobody's. */
export function fakeHero(faction: FactionId): BaseHero {
  const body = figure()
  const root = new THREE.Group()
  root.add(body)
  const quiet = (): void => undefined
  const captain = { root: body, lod: { set: quiet }, animator: { motion: null, update: quiet, groundBoots: quiet, limbEnd: (i: number, out: THREE.Vector3) => {
    const b = body.getObjectByName(['foot_l', 'foot_r', 'hand_l', 'hand_r'][i])!
    b.updateWorldMatrix(true, false)
    out.setFromMatrixPosition(b.matrixWorld)
    return true
  } } }
  const hero = Object.create(BaseHero.prototype) as BaseHero
  return Object.assign(hero, { root, captain, state: { ...makeCaptainState(), calm: true }, cloth: null, look: { faction }, wind: { x: 0, z: 0 }, time: 0 })
}

// ---- the raid ----

export interface City {
  scene: THREE.Scene
  defense: CityDefense
  walker: Walker
  hero: BaseHero
  /** one frame as the city runs it: hero, then raid */
  frame(dt: number, afield?: boolean): void
}

const cards = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']

/** (the city paints its stone on canvases where there is a page, and does without where there is none: so none, meanwhile) */
export function fakeCity(...args: Parameters<typeof buildCity>): City {
  const world = globalThis as { document?: unknown }
  const page = world.document
  delete world.document
  try {
    return buildCity(...args)
  } finally {
    if (page) world.document = page
  }
}

function buildCity(faction: FactionId, hud?: FakeElement, quality: CityDefenseOptions['quality'] = 'low'): City {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const defense = new CityDefense({ faction, layout, seed: 1, quality, shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards })
  // (its own order bar would need a real page: the HUD is only told of)
  if (hud) (defense as unknown as { o: { hud: unknown } }).o.hud = hud
  const scene = new THREE.Scene()
  const hero = fakeHero(faction)
  scene.add(defense.group, hero.root)
  const walker: Walker = { x: 0, y: 0, z: 50, yaw: 0, speed: 0, mv: makeMoveState() }
  return {
    scene, defense, walker, hero,
    frame(dt, afield = true) {
      if (afield) {
        hero.root.position.set(walker.x, walker.y, walker.z)
        hero.root.rotation.y = walker.yaw
        hero.update(dt, 0)
      }
      defense.update(dt, { player: afield ? walker : null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })
    },
  }
}

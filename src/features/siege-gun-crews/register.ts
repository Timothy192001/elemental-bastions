// The crews at the turrets of a base siege (War Gate, Attack and Defend) are people: their side's own fighter's face, hands and
// cloth, in an apron, in battle gear or in robes, instead of jointed dolls. They look at what their hands do, watch the field while
// the machine stands loaded, and fall when it is destroyed. Looks only: nothing on the page, no rule touched. README.md.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { CITIZEN_THEMES } from '../../bases/city-details/living-citizens/look.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { INNER } from '../../bases/siege/inner/index.ts'
import { SiegeTurretVisuals } from '../../bases/siege/turrets-visuals/index.ts'
import { FLOOR_DROP, type CrewPose, type TurretView } from '../../bases/siege/turrets-visuals/rules.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { forgeBody, forgeStatus, forgeWorn, loadForge } from '../../game/motion-loader.ts'
import { readHero } from '../hero-grade-npcs/hero.ts'
import type { Quality } from '../realistic-ai-characters/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { GunCrews, Wardrobe } from './crews.ts'
import { DECK, drawDecks } from './deck.ts'
import { PER_TURRET } from './rules.ts'

/** What is read of the turrets' looks (private there; the test says so if it changes). */
interface Turrets {
  root: THREE.Group
  machines: readonly Machine[]
  crew: Record<string, { mesh: THREE.InstancedMesh }>
  who: CrewPose
  mTurret: THREE.Matrix4
  update(turrets: readonly TurretView[], shots: unknown, events: unknown, dt: number): void
  drawMachine(t: Machine, dt: number): void
  drawCrew(dye: THREE.Color, first: boolean): void
  dispose(): void
}
interface Machine { used: boolean; phase: TurretView['phase']; timer: number; whole: number }
/** `u`: how far through its reload the turret in hand is. */
interface Live { crews: GunCrews; turret: number; u: { at: number; loaded: boolean } }

/** s until the fighter's file is asked for again when it did not come */
const AGAIN = 3

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K]) => T[K]): () => void {
  const own = of[name]
  const mine = (of[name] = make(own))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** The faction's own fighter to cut the crews from; null while his file is not there (it is asked for). */
let asked = -Infinity
export function wardrobeOf(faction: FactionId): Wardrobe | null {
  const { element } = STARTER_OUTFITS[faction]
  const who = (): string | null => {
    const list = forgeStatus().characters
    return pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
  }
  const id = who(), body = id === null ? null : forgeBody(id, element)
  if (!body) {
    const now = performance.now()
    if (now - asked < AGAIN * 1000) return null
    asked = now
    void loadForge(false).then(() => {
      const w = who()
      return w === null ? false : forgeWorn(w)
    }).catch(() => false)
    return null
  }
  const hero = readHero(body)
  // (only a copy to read from: shapes and pictures are every fighter's, the materials and bones were its own)
  const own = new Set<THREE.Material>()
  body.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    for (const x of [m.material].flat()) own.add(x)
    if (m.isSkinnedMesh) m.skeleton.dispose()
  })
  for (const m of own) m.dispose()
  if (!hero) throw new Error(`${id} cannot be fitted to the crews`)
  return new Wardrobe(hero, faction)
}

export interface Muster {
  /** Real people for the turrets of `v`, from its next frame on. */
  man(v: SiegeTurretVisuals, faction: FactionId, quality: Quality): GunCrews
  of(v: SiegeTurretVisuals): GunCrews | undefined
  undo(): void
}

/** Until `undo`, the crews of whichever turrets were given to `man`. `eye`: the camera's place in the world. */
export function muster(eye: () => THREE.Matrix4, dress: (f: FactionId) => Wardrobe | null = wardrobeOf): Muster {
  const live = new Map<object, Live>()
  // the last siege's bodies are kept for a rematch
  let kept: Wardrobe | null = null
  const dolls = (v: Turrets, on: boolean): void => {
    for (const k of Object.keys(v.crew)) v.crew[k].mesh.visible = on
  }
  const leave = (v: Turrets): void => {
    live.get(v)?.crews.dispose()
    live.delete(v)
    dolls(v, true)
  }
  const safely = (v: Turrets, f: () => void): void => {
    try {
      f()
    } catch (e) {
      leave(v)
      console.warn('siege-gun-crews: the turrets keep their old crews.', e)
    }
  }
  const clothe = (v: Turrets, c: GunCrews, most?: number): void => {
    if (kept?.faction !== c.faction) kept = dress(c.faction)
    if (kept && c.clothe(kept, most)) dolls(v, false)
  }
  const proto = SiegeTurretVisuals.prototype as unknown as Turrets
  const undo = [
    take(proto, 'update', (own) => function (this: Turrets, turrets, shots, events, dt) {
      const on = live.get(this)
      if (on) {
        // (he came late: one shape a frame)
        if (!on.crews.ready) safely(this, () => clothe(this, on.crews, 1))
        on.crews.begin(dt)
      }
      own.call(this, turrets, shots, events, dt)
      if (on) on.crews.end()
    }),
    take(proto, 'drawMachine', (own) => function (this: Turrets, t, dt) {
      const on = live.get(this)
      if (on) {
        on.turret = this.machines.indexOf(t)
        on.u.loaded = t.phase !== 'reload'
        on.u.at = on.u.loaded || t.whole <= 0 ? 1 : 1 - t.timer / t.whole
      }
      own.call(this, t, dt)
      if (!on || !t.used || t.phase !== 'destroyed') return
      // (the wreck leans: its crew lies on the platform)
      const m = level(this.mTurret)
      for (let i = 0; i < PER_TURRET; i++) on.crews.fall(on.turret * PER_TURRET + i, m, eye())
    }),
    take(proto, 'drawCrew', (own) => function (this: Turrets, dye, first) {
      own.call(this, dye, first)
      const on = live.get(this)
      if (on) on.crews.work(on.turret * PER_TURRET + (first ? 0 : 1), this.who, this.mTurret, on.u, eye())
    }),
    take(proto, 'dispose', (own) => function (this: Turrets) {
      if (live.has(this)) leave(this)
      own.call(this)
    }),
  ]
  const man = (visuals: SiegeTurretVisuals, faction: FactionId, quality: Quality): GunCrews => {
    const v = visuals as unknown as Turrets, crews = new GunCrews(faction, quality)
    live.set(v, { crews, turret: 0, u: { at: 1, loaded: true } })
    v.root.add(crews.group)
    safely(v, () => clothe(v, crews))
    return crews
  }
  return {
    man,
    of: (v) => live.get(v)?.crews,
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const v of [...live.keys()]) leave(v as Turrets)
      kept = null
    },
  }
}

const flat = new THREE.Matrix4()
/** Where a wreck stands (it has sunk a little, on one side), as its platform lies. */
export function level(wreck: THREE.Matrix4): THREE.Matrix4 {
  const e = wreck.elements, l = Math.sqrt(e[8] * e[8] + e[10] * e[10]) || 1, s = e[8] / l, c = e[10] / l
  return flat.set(c, 0, s, e[12], 0, 1, 0, e[13] + SUNK, -s, 0, c, e[14], 0, 0, 0, 1)
}
/** How deep `drawMachine` lets a wreck sink (m). */
export const SUNK = 0.12

/** Where the yard's turrets stand (`siege-world.ts` `buildTowers`; the test compares). */
export const YARD = [[-6, 3], [6, 3], [-8, 23], [8, 23]] as const
/** What is read of the siege's world (private there). */
interface World {
  root: THREE.Group
  woodMat: THREE.Material
  own: { dispose(): void }[]
  turrets: SiegeTurretVisuals
}

/** Planks round the yard's stone rounds, and the machines and people on them instead of a little sunk into the stone. */
export function floor(w: World, faction: FactionId): THREE.Mesh {
  const deck = new THREE.Mesh(drawDecks(YARD, CITIZEN_THEMES[faction].wood), w.woodMat)
  deck.name = 'siege-gun-crews-decks'
  deck.castShadow = deck.receiveShadow = true
  w.own.push(deck.geometry)
  w.root.add(deck)
  const { opts } = w.turrets as unknown as { opts: { floor?: (t: TurretView) => number } }
  opts.floor ??= (t) => (t.y === INNER.turret.y ? DECK.top : t.y - FLOOR_DROP)
  return deck
}

const plugin: FeaturePlugin = {
  id: 'siege-gun-crews',
  label: 'Turret crews',
  mount(ctx) {
    const crews = muster(() => ctx.camera.matrixWorld)
    // behind the loading screen, before the shaders are made
    const off = take(Stage3.prototype, 'init', (own) => function (this: Stage3) {
      own.call(this)
      const { world, match, h } = this as unknown as { world: World; match: { o: { defender: FactionId } }; h: { tier(): Quality } }
      try {
        floor(world, match.o.defender)
        crews.man(world.turrets, match.o.defender, h.tier())
      } catch (e) {
        console.warn('siege-gun-crews: the turrets keep their old crews.', e)
      }
    })
    return () => {
      off()
      crews.undo()
    }
  },
}

export default plugin

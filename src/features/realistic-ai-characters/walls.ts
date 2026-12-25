// "Defend" in the walkable city: finds both sides of a raid and gives each its muster. Nobody hands the soldiers out, so
// they are met where the raid takes its steps: `CityDefense` (made behind the city's veil, before it compiles its shaders)
// and `GarrisonVisuals`, whose list of men is the one that is drawn.
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import { CityDefense, RAID, RAIDERS } from '../../bases/integration/city-defense/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { forgeBody, forgeStatus, forgeWorn, loadForge } from '../../game/motion-loader.ts'
import type * as THREE from 'three'
import { readHero, type Hero } from '../hero-grade-npcs/hero.ts'
import { Muster, type Eye } from './muster.ts'
import { Quartermaster } from './shapes.ts'

/** s until the fighter's file is asked for again when it did not come */
const AGAIN = 3
const GARRISON: readonly SoldierRole[] = ['guard', 'archer', 'caster'], RAID_ROLES: readonly SoldierRole[] = ['guard', 'caster']

interface Side { muster: Muster; faction: FactionId; roles: readonly SoldierRole[] }

export class Walls {
  private readonly sides = new Map<GarrisonVisuals, Side>()
  private readonly raids = new Map<CityDefense, GarrisonVisuals[]>()
  private readonly heroes = new Map<FactionId, Hero>()
  private readonly stores = new Map<string, Quartermaster>()
  private readonly eye: Eye = { x: 0, y: 2, z: 0, dx: 0, dy: 0, dz: 1 }
  private home: FactionId | null = null
  private asked = 0
  private slowest = 0
  private on = true
  private readonly undo: (() => void)[] = []

  constructor() {
    const mine = this
    const safely = (f: () => void): void => {
      try {
        f()
      } catch (e) {
        console.warn('Realistic AI characters: the walls keep their old soldiers:', e)
        mine.dispose()
      }
    }
    const wrap = <T extends object, K extends keyof T>(proto: T, key: K, make: (was: T[K]) => T[K]): void => {
      const was = proto[key], now = (proto[key] = make(was))
      // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
      this.undo.push(() => {
        if (proto[key] === now) proto[key] = was
      })
    }
    wrap(CityWorld.prototype, 'update', (was) => function (this: CityWorld, ...a) {
      was.apply(this, a)
      if (mine.on) mine.look(a[2])
    })
    wrap(CityDefense.prototype, 'update', (was) => function (this: CityDefense, ...a) {
      if (mine.on && !mine.raids.has(this)) safely(() => mine.meet(this))
      was.apply(this, a)
    })
    wrap(CityDefense.prototype, 'dispose', (was) => function (this: CityDefense) {
      mine.leave(this)
      was.call(this)
    })
    wrap(GarrisonVisuals.prototype, 'update', (was) => function (this: GarrisonVisuals, men, dt, time) {
      was.call(this, men, dt, time)
      const side = mine.sides.get(this)
      if (side) safely(() => mine.step(side, men, dt, time))
    })
  }

  /** What the city was last seen through. */
  private look(camera: THREE.Camera): void {
    const e = camera.matrixWorld.elements, { eye } = this, { position: p } = camera
    eye.x = p.x
    eye.y = p.y
    eye.z = p.z
    eye.dx = -e[8]
    eye.dy = -e[9]
    eye.dz = -e[10]
  }

  private meet(raid: CityDefense): void {
    const { faction, quality, shadows } = raid['o'], garrison = raid.walls['men'], raiders = raid['looks']['men']
    this.home = faction
    const list: GarrisonVisuals[] = []
    this.raids.set(raid, list)
    const side = (men: GarrisonVisuals, whose: FactionId, roles: readonly SoldierRole[], lie: number): void => {
      const figures = { body: men['body'], legs: men['legs'], arms: men['arms'] }
      const muster = new Muster({ faction: whose, most: figures.body.instanceMatrix.count, quality, shadows, figures, lie })
      men.group.add(muster.group)
      this.sides.set(men, { muster, faction: whose, roles })
      list.push(men)
    }
    if (garrison) side(garrison, faction, GARRISON, 6)
    side(raiders, RAIDERS[faction], RAID_ROLES, RAID.lie)
    // Behind the veil everybody is dressed at once, if the hero is there; else one shape a frame, as soon as he is.
    this.clothe(Infinity)
  }

  /** Both sides have the body of the city's own hero: no other fighter has to be fetched for them. */
  private clothe(most: number): void {
    if (!this.home) return
    const hero = this.hero(this.home)
    if (!hero) return
    const began = performance.now()
    for (const { muster, faction, roles } of this.sides.values()) {
      if (muster.ready) continue
      const key = `${this.home}|${faction}`
      let store = this.stores.get(key)
      if (!store) this.stores.set(key, (store = new Quartermaster(hero, faction)))
      if (muster.clothe(hero, this.home, store, roles, most)) this.squads(muster)
      if (most !== Infinity) break
    }
    this.slowest = Math.max(this.slowest, performance.now() - began)
  }

  private step(side: Side, men: Parameters<GarrisonVisuals['update']>[0], dt: number, time: number): void {
    if (!side.muster.ready) this.clothe(1)
    if (!side.muster.ready) return
    side.muster.update(men, dt, time, this.eye)
    if (this.trims && !this.trims.parent) this.trims = null
    if (!this.trims) this.squads(side.muster)
  }

  /** The squads' painted hems were cut for the old figures and would stand in the air: those rest while ours are there. */
  private trims: THREE.Object3D | null = null
  private squads(muster: Muster): void {
    let top: THREE.Object3D = muster.group
    while (top.parent) top = top.parent
    const stage = top.children.find((o) => o.name === 'garrison-squad-banner')
    this.trims = stage?.children.find((o) => o.name === 'garrison-squad-trims') ?? null
    if (this.trims) this.trims.visible = false
  }

  /** The city's fighter, taken apart once; asked for if he has not been loaded. */
  private hero(faction: FactionId): Hero | null {
    const have = this.heroes.get(faction)
    if (have) return have
    const { element } = STARTER_OUTFITS[faction], list = forgeStatus().characters
    const id = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
    const body = id === null ? null : forgeBody(id, element)
    if (!body) {
      const now = performance.now()
      if (now < this.asked) return null
      this.asked = now + AGAIN * 1000
      void loadForge(false).then(() => {
        const l = forgeStatus().characters, who = pickCharacter(l, element, 'foe') ?? pickCharacter(l, element, 'player')
        return who === null ? false : forgeWorn(who)
      }).catch(() => false)
      return null
    }
    const hero = readHero(body)
    // (only a copy to read from: shapes and pictures are every fighter's, the materials and bones were its own)
    const mats = new Set<THREE.Material>()
    body.root.traverse((x) => {
      const m = x as THREE.SkinnedMesh
      if (!m.isMesh) return
      for (const k of [m.material].flat()) mats.add(k)
      if (m.isSkinnedMesh) m.skeleton.dispose()
    })
    for (const m of mats) m.dispose()
    if (!hero) throw new Error(`${id} cannot be fitted to the soldiers`)
    this.heroes.set(faction, hero)
    return hero
  }

  private leave(raid: CityDefense): void {
    for (const men of this.raids.get(raid) ?? []) {
      this.sides.get(men)?.muster.dispose()
      this.sides.delete(men)
    }
    this.raids.delete(raid)
    if (this.sides.size) return
    if (this.trims) this.trims.visible = true
    this.trims = null
  }

  /** Out of the city: the shapes are not kept for a match. */
  forget(): void {
    if (this.sides.size) return
    this.heroes.clear()
    this.stores.clear()
  }

  info(): { sides: ReturnType<Muster['info']>[]; slowest: number } {
    return { sides: [...this.sides.values()].map((s) => s.muster.info()), slowest: Math.round(this.slowest) }
  }

  dispose(): void {
    if (!this.on) return
    this.on = false
    for (const raid of [...this.raids.keys()]) this.leave(raid)
    for (const f of this.undo) f()
    this.forget()
  }
}

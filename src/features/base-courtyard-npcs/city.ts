import { Group } from 'three'
import type { CitizenWaypoint } from '../../bases/city-details/living-citizens/index.ts'
import { StreetPropCluster, propColliders } from '../../bases/city-details/street-props/index.ts'
import { createBaseHero, type BaseHero, type HeroCustomization } from '../../bases/hero/index.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { buildShapes, type Shape } from '../../bases/walker/index.ts'
import { onForge } from '../../game/motion-loader.ts'
import { BODY, CART_FROM, castOf, corners, duration, places, pose, room, schedule, settle, waysOf, type Corners } from './rules.ts'
import { Cycle, interval, joints } from './motion.ts'
import { scenery } from './scenery.ts'

const robes: HeroCustomization[] = [
  { skin: 'warm', hair: 'brown', accent: 'linen' },
  { skin: 'umber', hair: 'ash', accent: 'own' },
  { skin: 'bronze', hair: 'black', accent: 'slate' },
  { skin: 'golden', hair: 'auburn', accent: 'own' },
]

type Ring = ReturnType<CityWorld['people']>[number]
/** Our places in the plan, which other features read before they send somebody to stand there. */
const MINE = 'courtyard-watch-'

/** Do two footprints meet? (By their boxes: all that stands at the market is square to the wall.) */
const meet = (a: Shape, b: Shape): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ

// Use the city's cloth canopies and stock. Some layouts already have the entire row; and where a yard has buildings of its
// own at the wall, what the plan puts inside them stays away (it would be drawn, and never seen).
function market(world: CityWorld, c: Corners, root: Group) {
  const district = world['districts'].outpost
  const existing = district.props['items']
  const standing = buildShapes(world.colliders())
  const missing = world.plan.props.filter(p =>
    p.x * c.m > 27 && p.z > -4 && p.z < 16.5 &&
    !existing.some(item => item.x === p.x && item.z === p.z) &&
    room(standing, p.x, p.z, 0.05) &&
    !buildShapes(propColliders([p])).some(own => standing.some(s => meet(own, s))))
  if (!missing.length) return { goods: missing, remove: null }
  const goods = new StreetPropCluster({ library: district.props.library, placements: missing, shadows: false })
  const solids = propColliders(missing)
  district.solids.push(...solids)
  root.add(goods.group)
  const remove = () => {
    goods.dispose()
    for (const solid of solids) {
      const i = district.solids.indexOf(solid)
      if (i >= 0) district.solids.splice(i, 1)
    }
  }
  return { goods: missing, remove }
}

export class Courtyard {
  private readonly world: CityWorld
  private readonly root = new Group()
  private readonly district: Group
  private readonly layout: Corners
  private readonly cast: { hero: BaseHero; nodes: ReturnType<typeof joints>; cycle: Cycle }[] = []
  private readonly now = pose()
  private readonly cleanup: () => void
  private readonly release: () => void
  /** how many are cast here, and a circle on the ground for each who has come */
  private readonly count: number
  private readonly rings: Ring[] = []
  private readonly everybody: Ring[] = []
  private time = 0
  private gone = false
  private busy = false
  private retry = false

  constructor(world: CityWorld, ended: () => void, visiting = false) {
    this.world = world
    // Tour switches to the host’s city immediately after build. Home opens in the outpost.
    const district = this.district = world['districts'][visiting ? 'city' : 'outpost'].root
    const plan = corners(world.plan.layout)
    const added = visiting ? null : market(world, plan, this.root)
    // (the solids of the city that is walked: a visit switches to it only after the build)
    const shapes = buildShapes(visiting ? [...world['still'], ...world['districts'].city.solids] : world.colliders())
    // (`open-starter-courtyard` gives the yard's people other ways than the plan has: they are asked themselves)
    const { citizens } = world['districts'][visiting ? 'city' : 'outpost']
    const folk = (citizens as unknown as { brain?: { waypoints?: readonly CitizenWaypoint[] } } | null)?.brain?.waypoints
      ?? (visiting ? world.plan.waypoints : outpostWaypoints(world.plan))
    this.layout = settle(plan, shapes, waysOf(folk), visiting ? Infinity : CART_FROM)
    this.count = castOf(world.quality)
    // (a canopy that is not there has no end post either)
    const stand = [...world['districts'][visiting ? 'city' : 'outpost'].props['items'], ...added?.goods ?? []]
    const canopies = world.plan.props.filter(p => p.kind === 'market-stall' && stand.some(q => q.x === p.x && q.z === p.z))
    const stalls = plan.stalls.filter(s => canopies.some(p => Math.abs(p.x - s.x) + Math.abs(p.z - s.z) < 1))
    const clear = scenery(this.root, { ...this.layout, stalls }, world.plan.faction, world.plan.seed, visiting)
    this.root.name = 'courtyard-watch'
    district.add(this.root)
    const leave = () => this.dispose()
    district.addEventListener('removed', leave)
    const off = onForge(this.load)
    this.cleanup = () => {
      off()
      district.removeEventListener('removed', leave)
      this.root.removeFromParent()
      clear()
      this.release()
      added?.remove?.()
      ended()
    }
    // nobody else is sent to stand where ours do, and the player and the crowd step round them as round everybody
    this.release = this.reserve()
    if (typeof window !== 'undefined') this.load()
  }

  /** Keeps their ground in the plan, and puts their circles among the city's people. Returns what undoes both. */
  private reserve(): () => void {
    const { world, everybody } = this
    const { waypoints } = world.plan
    const ours = places(this.layout, this.count).map((p, i): CitizenWaypoint => ({ id: MINE + i, x: p.x, z: p.z, activity: 'idle' }))
    waypoints.push(...ours)
    const own = Object.hasOwn(world, 'people')
    const { people } = world
    const all: CityWorld['people'] = () => {
      const list = people.call(world)
      if (this.gone || !this.district.visible || !this.rings.length) return list
      // (asked for several times a frame: always the same list, read at once by whoever asks)
      everybody.length = 0
      for (const p of list) everybody.push(p)
      for (const p of this.rings) everybody.push(p)
      return everybody
    }
    world.people = all
    return () => {
      for (const w of ours) {
        const i = waypoints.indexOf(w)
        if (i >= 0) waypoints.splice(i, 1)
      }
      // (somebody's laid over ours stays, and goes on through it)
      if (world.people !== all) return
      if (own) world.people = people
      else delete (world as Partial<CityWorld>).people
    }
  }

  // createBaseHero shares one clip shelf. A pack can arrive during the first request.
  private readonly load = async () => {
    if (this.gone) return
    if (this.busy) {
      this.retry = true
      return
    }
    this.busy = true
    try {
      for (let i = this.cast.length; i < this.count && !this.gone; i++) {
        const hero = await createBaseHero(this.world.plan.faction, robes[i])
        if (!hero) break
        try {
          if (this.gone) return
          hero.root.name = 'courtyard-resident-' + i
          hero.state.calm = i < 2
          hero.state.foeDist = i < 2 ? Infinity : 1
          hero.state.comboDur = duration
          const nodes = joints(hero.captain.root)
          const cycle = i === 3 ? this.cast[2].cycle : new Cycle(nodes, i)
          const level = this.world.quality === 'low' ? 2 : 1
          hero.captain.lod.set(level)
          if (i !== 3) {
            // Warm up from the previous stride. Yield between small batches on phones.
            for (let k = -16; k < cycle.count; k++) {
              const time = (cycle.count + k) * interval
              this.place(hero, i, time)
              hero.update(interval, level)
              if (k >= -6) cycle.record(nodes, k < 0 ? cycle.count + k + 6 : k)
              if (k % 8 === 7) {
                await new Promise<void>(resolve => setTimeout(resolve, 0))
                if (this.gone) return
              }
            }
            cycle.closeLoop()
          }
          this.place(hero, i, this.time)
          cycle.play(nodes, i, this.time)
          this.root.add(hero.root)
          this.cast.push({ hero, nodes, cycle })
          this.rings.push({ kind: 'citizen', x: hero.root.position.x, z: hero.root.position.z, radius: BODY })
        } finally {
          if (this.cast[i]?.hero !== hero) hero.dispose()
        }
      }
    } catch (e) {
      console.warn('Courtyard residents', e)
    } finally {
      this.busy = false
      if (this.retry) {
        this.retry = false
        void this.load()
      }
    }
  }

  private place(hero: BaseHero, i: number, time: number) {
    const p = this.now
    schedule(this.layout, i, time, p)
    const { root, state } = hero
    root.position.set(p.x, 0, p.z)
    root.rotation.y = p.yaw
    state.speed = p.speed
    state.lookYaw = p.look
    state.comboStep = p.step
    state.comboT = p.elapsed
  }

  step(dt: number) {
    if (this.gone || !this.district.visible || dt <= 0) return
    this.time += dt
    for (let i = 0; i < this.cast.length; i++) {
      const { hero, nodes, cycle } = this.cast[i]
      this.place(hero, i, this.time)
      cycle.play(nodes, i, this.time)
      this.rings[i].x = hero.root.position.x
      this.rings[i].z = hero.root.position.z
    }
  }

  dispose() {
    if (this.gone) return
    this.gone = true
    for (const entry of this.cast) entry.hero.dispose()
    this.cast.length = this.rings.length = 0
    this.cleanup()
  }
}

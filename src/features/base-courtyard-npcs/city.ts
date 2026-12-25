import { Group } from 'three'
import { StreetPropCluster, propColliders } from '../../bases/city-details/street-props/index.ts'
import { createBaseHero, type BaseHero, type HeroCustomization } from '../../bases/hero/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { onForge } from '../../game/motion-loader.ts'
import { corners, duration, pose, schedule, type Corners } from './rules.ts'
import { Cycle, interval, joints } from './motion.ts'
import { scenery } from './scenery.ts'

const robes: HeroCustomization[] = [
  { skin: 'warm', hair: 'brown', accent: 'linen' },
  { skin: 'umber', hair: 'ash', accent: 'own' },
  { skin: 'bronze', hair: 'black', accent: 'slate' },
  { skin: 'golden', hair: 'auburn', accent: 'own' },
]

// Use the city's cloth canopies and stock. Some layouts already have the entire row.
function market(world: CityWorld, c: Corners, root: Group) {
  const district = world['districts'].outpost
  const existing = district.props['items']
  const missing = world.plan.props.filter(p =>
    p.x * c.m > 27 && p.z > -4 && p.z < 16.5 &&
    !existing.some(item => item.x === p.x && item.z === p.z))
  if (!missing.length) return null
  const goods = new StreetPropCluster({ library: district.props.library, placements: missing, shadows: false })
  const solids = propColliders(missing)
  district.solids.push(...solids)
  root.add(goods.group)
  return () => {
    goods.dispose()
    for (const solid of solids) {
      const i = district.solids.indexOf(solid)
      if (i >= 0) district.solids.splice(i, 1)
    }
  }
}

export class Courtyard {
  private readonly world: CityWorld
  private readonly root = new Group()
  private readonly district: Group
  private readonly layout: Corners
  private readonly cast: { hero: BaseHero; nodes: ReturnType<typeof joints>; cycle: Cycle }[] = []
  private readonly now = pose()
  private readonly cleanup: () => void
  private time = 0
  private gone = false
  private busy = false
  private retry = false

  constructor(world: CityWorld, ended: () => void, visiting = false) {
    this.world = world
    this.layout = corners(world.plan.layout)
    // Tour switches to the host’s city immediately after build. Home opens in the outpost.
    const district = this.district = world['districts'][visiting ? 'city' : 'outpost'].root
    const clear = scenery(this.root, this.layout, world.plan.faction, world.plan.seed, visiting)
    const removeGoods = visiting ? null : market(world, this.layout, this.root)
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
      removeGoods?.()
      ended()
    }
    if (typeof window !== 'undefined') this.load()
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
      for (let i = this.cast.length; i < robes.length && !this.gone; i++) {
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
    }
  }

  dispose() {
    if (this.gone) return
    this.gone = true
    for (const entry of this.cast) entry.hero.dispose()
    this.cast.length = 0
    this.cleanup()
  }
}

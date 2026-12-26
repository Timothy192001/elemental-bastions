// Orders that can be seen: beside the Orders button where each squad is and how it stands, a warning before a gate or wall
// gives way, and on the ground (and the siege's map) a ring where the squads were sent to hold, push or flank. For the raid
// on the walkable base and both sides of a base siege. It gives no order, changes no fight and adds no button. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Beacons } from './beacons.ts'
import { MapRings } from './map.ts'
import { OrdersPanel } from './panel.ts'
import { BreachWatch, SiegeReader, VIEW, readRaid, ringsOf, type Reading, type Ring } from './rules.ts'
import { CSS } from './styles.ts'

/** Seconds between two looks at the battle. */
const EVERY = 0.2
/** The streets outside the raid's gate are drawn a little over the ground the garrison walks on. */
const STREET = 0.13

interface Battle {
  of: object
  beacons: Beacons
  watch: BreachWatch
  read: () => Reading
  /** looks at the walls */
  walls: () => void
  over: () => boolean
  /** the drawer's place on the page */
  drawer: string
  map: MapRings | null
  panel: OrdersPanel | null
  wait: number
  /** a siege is made behind the loading screen, before the game shows it */
  seen: boolean
  siege: SiegeMatch | null
}

let on: Battle | null = null

function leave(): void {
  const was = on
  on = null
  was?.beacons.dispose()
  was?.panel?.dispose()
  was?.map?.dispose()
}

function overSiege(m: SiegeMatch, ctx: FeatureContext): void {
  if (!m.o.player) return
  const reader = new SiegeReader(m)
  const watch = new BreachWatch(m.o.player === 'attacker' ? 'attack' : 'defend')
  const beacons = new Beacons(surfaceAt)
  ctx.scene.add(beacons.mesh)
  on = {
    of: m, beacons, watch, read: () => reader.read(), drawer: '.ebod-siege', map: null, panel: null, wait: 0, seen: false, siege: m,
    walls() {
      if (m.stage !== 'outer') return
      watch.wall('gate', m.sectionShare('gate'))
      watch.wall('left', m.sectionShare('weak-left'))
      watch.wall('right', m.sectionShare('weak-right'))
    },
    over: () => !!m.result || m.stage === 'closed',
  }
}

function overRaid(d: CityDefense): void {
  const { space } = d.walls
  const out = space.plan.gate.maxZ
  const beacons = new Beacons((x, z) => space.ground(x, z) + (z > out ? STREET : 0))
  const watch = new BreachWatch('raid')
  const gate = d.city.walls.parts.find((p) => p.id === 'war-gate')
  d.group.add(beacons.mesh)
  on = {
    of: d, beacons, watch, read: () => readRaid(d), drawer: '.ebod-raid', map: null, panel: null, wait: 0, seen: true, siege: null,
    walls() {
      if (gate) watch.wall('gate', gate.hp / gate.maxHp)
      for (const r of d.raid.raiders) if (r.kind === 'ram' && r.hp > 0 && r.z < VIEW.ram) watch.ram(r.id)
    },
    over: () => d.raid.over,
  }
}

const NONE: readonly Ring[] = []

/** A few times a second: what stands on the page and on the ground. */
function look(b: Battle): void {
  if (b.panel && !b.panel.drawer.isConnected) {
    b.panel.dispose()
    b.panel = null
  }
  if (!b.panel) {
    // (the drawer comes with the orders-drawer feature; without it there are rings only)
    const drawer = document.querySelector<HTMLElement>(b.drawer)
    if (drawer) b.panel = new OrdersPanel(drawer)
  }
  if (b.siege && !b.map) {
    const map = document.querySelector<HTMLElement>('.ebsg-map')
    const { bounds, wall } = b.siege.ground.field
    // (the map ends just behind the wall, as the siege's own does)
    if (map) b.map = new MapRings(map, { ...bounds, maxZ: wall.faceZ + 6 }, b.siege.o.player === 'defender' ? 'defend' : 'attack')
  }
  const over = b.over()
  const seen = b.read()
  const rings = over ? NONE : ringsOf(seen.goals)
  b.beacons.set(rings)
  b.map?.draw(rings)
  b.panel?.squads(over ? [] : seen.squads)
  if (!over) b.walls()
}

function find(ctx: FeatureContext): object | null {
  if (ctx.mode === 'siege') return ctx.hook<SiegeMatch | null>('siegeMatch')
  // (a base screen may lie over the raid for a while: it is still the same one)
  const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

const plugin: FeaturePlugin = {
  id: 'siege-minimap-orders',
  label: 'Orders on the ground',

  mount(ctx) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    // asked as a siege is built, behind the loading screen: so the rings are compiled with everything else
    const unjoin = joinSieges((m) => {
      leave()
      overSiege(m, ctx)
      return null
    })
    return () => {
      unjoin()
      leave()
      style.remove()
    }
  },

  update(ctx, dt) {
    if (!on && ctx.mode !== 'city' && ctx.mode !== 'base') return
    const now = find(ctx)
    if (on && now === on.of) on.seen = true
    else if (on?.seen) leave()
    if (!on && now && ctx.mode !== 'siege') overRaid(now as CityDefense)
    if (!on?.seen) return
    if (ctx.paused) return
    if ((on.wait -= dt) <= 0) {
      on.wait = EVERY
      look(on)
    }
    on.watch.step(dt)
    on.panel?.warning(on.over() ? null : on.watch.now)
    on.beacons.update(dt, getSettings().reduceMotion)
  },
}

export default plugin

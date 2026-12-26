// Elemental terrain reactions: where two elements meet on the ground in a Duel, in Attack and in Defend, the ground answers.
// Tide and Flame: rising steam. Stone and Gale: a squall of dust. Flame and Gale: the fire fans out wide. Tide and Stone:
// mud that slows for a moment. Nothing on the page. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { fitDecal } from '../../game/decals.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { MoveRunner, inside, type Field } from '../charged-techniques/seam.ts'
import { hearGame } from '../duel-arena-hazards/watch.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { DuelFight, RaidFight, SiegeFight, slowBodies, type Door } from './fights.ts'
import { ReactionLooks } from './looks.ts'
import { tierFrom, type Reactions } from './rules.ts'

type Fight = DuelFight | SiegeFight | RaidFight
interface Running<F extends Fight> { fight: F; looks: ReactionLooks }

/** Seconds between two looks at the quality tier. */
const LOOK = 2
const PHASES: ReadonlySet<string> = new Set(['intro', 'play', 'ending'])

let ctx: FeatureContext | null = null
let duel: Running<DuelFight> | null = null
let siege: (Running<SiegeFight> & { seen: boolean }) | null = null
let raid: (Running<RaidFight> & { of: CityDefense; clock: number }) | null = null
/** the running game's own: who is on the field, and what lies on it */
let door: Door | null = null
let field: Field | null = null
let unhear: (() => void) | null = null
let wait = 0

const fieldNow = (): Field | null => field

function off(r: Running<Fight> | null): null {
  r?.looks.dispose()
  return null
}
const endAll = (): void => {
  duel = off(duel)
  siege = off(siege)
  raid = off(raid)
}
/** These run inside the game's own calls: they must never stop them. */
function safe(run: () => void): void {
  if (!ctx) return
  try {
    run()
  } catch (e) {
    ctx = null
    endAll()
    console.error('elemental-terrain-reactions is switched off', e)
  }
}

function join(reactions: Reactions, looks: ReactionLooks, heightAt: (x: number, z: number) => number, clearAt: (x: number, z: number) => number): void {
  reactions.room = (x, z, r) => fitDecal(x, z, r * 2, r * 2, heightAt, clearAt)
  reactions.onZone = (z) => looks.show(z, LOAD_SHED.share)
}

/** On a match's own ground. */
function onField(c: FeatureContext, reactions: Reactions): ReactionLooks {
  const looks = new ReactionLooks(c.scene, surfaceAt, tierFrom(c.hook<{ tier: string }>('perfInfo').tier), getSettings().reduceMotion)
  join(reactions, looks, surfaceAt, (x, z) => GroundDecals.clearAt(x, z))
  looks.warm(c.renderer, c.camera, c.scene)
  // (once for the whole visit: put on and off with each match, listeners laid over one another would not all come off)
  unhear ??= hearGame((el, x, y, z, size, fist) => safe(() => (duel ?? siege)?.fight.burst(el, x, y, z, size, fist, surfaceAt(x, z))))
  return looks
}

const duelOn = (c: FeatureContext): boolean => c.mode === 'duel' && PHASES.has(c.phase)

/** A tick of the game's. (A siege has a clock of its own and is told by it; here only its hero wades.) */
function tick(dt: number): void {
  if (duel && duelOn(ctx!)) duel.fight.step(dt)
  else if (siege && door) slowBodies(door.units(), siege.fight.reactions)
}

function drawDuel(c: FeatureContext): void {
  if (!duelOn(c)) {
    if (duel) duel = off(duel)
    return
  }
  if (!duel) {
    if (!door || !c.hook<{ active: boolean }>('duelInfo').active) return
    const fight = new DuelFight(door, fieldNow)
    duel = { fight, looks: onField(c, fight.reactions) }
  }
  duel.looks.draw(duel.fight.reactions.now)
}

function drawSiege(c: FeatureContext): void {
  if (!siege) return
  // (it is built behind the loading screen, before the match has begun)
  const now = c.mode === 'siege' ? c.hook<SiegeMatch | null>('siegeMatch') : null
  if (now === siege.fight.match) siege.seen = true
  else if (siege.seen) return void (siege = off(siege))
  siege.looks.draw(siege.fight.reactions.now)
}

function drawRaid(c: FeatureContext, dt: number): void {
  // (a base screen may lie over the raid for a while: it is still the same one)
  const found = c.mode === 'city' || c.mode === 'base' ? c.hook<CityDefense | null>('cityRaid') : null
  const now = found?.group.parent ? found : null
  if (raid && raid.of !== now) raid = off(raid)
  if (!now) return
  if (!raid) {
    const fight = new RaidFight(now)
    const floor = (x: number, z: number): number => now.walls.space.floorAt(x, z, 0)
    const looks = new ReactionLooks(now.group, floor, tierFrom(c.hook<{ quality?: string }>('cityInfo').quality), getSettings().reduceMotion)
    join(fight.reactions, looks, floor, () => Infinity)
    looks.prime()
    raid = { fight, looks, of: now, clock: -1 }
  }
  // the raid's own time: it stands still while another screen is open
  const clock = now.walls.cannons.list[0]?.since ?? 0
  raid.fight.step(clock !== raid.clock ? dt : 0)
  raid.clock = clock
  raid.looks.draw(raid.fight.reactions.now)
}

const plugin: FeaturePlugin & { readonly fight: Fight | null; readonly looks: ReactionLooks | null } = {
  id: 'elemental-terrain-reactions',
  label: 'Elemental terrain reactions',

  mount(c) {
    ctx = c
    const undo = [
      beside(MoveRunner.prototype, 'step', (self) => void (field = inside(self).world)),
      beside(KitRunner.prototype, 'update', (self, dt: number) => {
        door = (self as unknown as { host: Door }).host
        safe(() => tick(dt))
      }),
      // a round is over, or a match begins anew: nothing of the last one lies about
      beside(KitRunner.prototype, 'clear', () => {
        duel?.fight.reactions.clear()
        duel?.looks.clear()
      }),
      joinSieges((m) => {
        siege = off(siege)
        if (!ctx) return null
        const fight = new SiegeFight(m, fieldNow, surfaceAt)
        siege = { fight, looks: onField(c, fight.reactions), seen: false }
        // (the siege's own clock: an error here must not stop it)
        const { step } = fight
        fight.step = (dt) => safe(() => step.call(fight, dt))
        return fight
      }),
    ]
    return () => {
      for (const u of undo.reverse()) u()
      unhear?.()
      unhear = null
      endAll()
      ctx = door = field = null
    }
  },

  update(c, dt) {
    if (!ctx) return
    if ((wait -= dt) <= 0) {
      wait = LOOK
      const r = duel ?? siege
      if (r) r.looks.tier = tierFrom(c.hook<{ tier: string }>('perfInfo').tier)
    }
    drawDuel(c)
    drawSiege(c)
    drawRaid(c, dt)
  },

  /** What is watched now and how it is drawn, for checks. */
  get fight() {
    return (duel ?? siege ?? raid)?.fight ?? null
  },
  get looks() {
    return (duel ?? siege ?? raid)?.looks ?? null
  },
}

export default plugin

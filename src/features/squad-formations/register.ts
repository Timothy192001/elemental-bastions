// Squad formations: in a base siege and in the raid on the base, the squads of both sides stand in their faction's own
// shield wall, wedge or skirmish line, change it with the order given in the Orders drawer, and their leaders carry a
// pennant that shows which. Nothing on the page. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { RaidClock } from '../war-gate-army-orders/raid-watch.ts'
import { Pennants } from './pennants.ts'
import { RaidFormations, type Lead } from './raid.ts'
import { SiegeFormations } from './siege.ts'

/** `figures`: everybody on the field. The match keeps one list and writes it anew for each picture it draws, so it is asked
 *  for once: asking again would lay all of it out a second time a frame. */
let siege: { rules: SiegeFormations; pennants: Pennants; seen: boolean; figures: ReturnType<SiegeMatch['figures']> | null } | null = null
let raid: { of: CityDefense; rules: RaidFormations; pennants: Pennants; clock: RaidClock } | null = null
/** seconds for the wind in the cloth */
let wind = 0

function endSiege(): void {
  siege?.rules.dispose()
  siege?.pennants.dispose()
  siege = null
}

function endRaid(): void {
  raid?.rules.dispose()
  raid?.pennants.dispose()
  raid = null
}

function drawSiege(now: NonNullable<typeof siege>): void {
  const { rules, pennants } = now
  const m = rules.match
  now.figures ??= m.figures()
  // (a squad's men stand together in the list)
  let led = ''
  pennants.begin()
  // (in the walk-up another picture of the attackers is on the screen)
  const walkUp = m.phase === 'intro_cutscene'
  for (const f of now.figures) {
    // the first of each squad who stands is its leader; champions have no squad
    if (!f.alive || f.key < 0 || f.squad === led || (walkUp && f.side === 'attacker')) continue
    led = f.squad
    pennants.add(f.x, heightAt(f.x, f.z) + f.lift, f.z, f.yaw, f.side === 'attacker' ? m.o.attacker : m.o.defender, rules.tacticOf(f.squad))
  }
  pennants.end(wind)
}

const carry = (l: Lead): void => raid?.pennants.add(l.x, l.y, l.z, l.yaw, l.faction, l.tactic)

function followSiege(ctx: FeatureContext): void {
  if (!siege) return
  const now = ctx.mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
  if (now === siege.rules.match) {
    siege.seen = true
    drawSiege(siege)
  } else if (siege.seen) endSiege()
}

function followRaid(ctx: FeatureContext, dt: number): void {
  // (a base screen may lie over the raid for a while: it is still the same one)
  const found = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  const now = found?.group.parent ? found : null
  if (raid && raid.of !== now) endRaid()
  if (!now) return
  if (!raid) {
    raid = { of: now, rules: new RaidFormations(now), pennants: new Pennants(), clock: new RaidClock() }
    now.group.add(raid.pennants.mesh)
  }
  // the raid's own time: it stands still while another screen is open
  raid.clock.tick(now.walls)
  raid.rules.update(raid.clock.ran ? dt : 0)
  raid.pennants.begin()
  raid.rules.lead(carry)
  raid.pennants.end(wind)
}

const plugin: FeaturePlugin = {
  id: 'squad-formations',
  label: 'Squad formations',

  mount(ctx) {
    // asked as a siege is built, behind the loading screen: so the pennants are compiled with everything else
    const leave = joinSieges((m) => {
      endSiege()
      siege = { rules: new SiegeFormations(m), pennants: new Pennants(), seen: false, figures: null }
      ctx.scene.add(siege.pennants.mesh)
      return siege.rules
    })
    return () => {
      leave()
      endSiege()
      endRaid()
    }
  },

  update(ctx, dt) {
    if (!siege && ctx.mode !== 'city' && ctx.mode !== 'base') return
    if (!getSettings().reduceMotion && !ctx.paused) wind += dt
    followSiege(ctx)
    followRaid(ctx, dt)
  },
}

export default plugin

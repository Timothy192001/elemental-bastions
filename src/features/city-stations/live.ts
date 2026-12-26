// The stations in the running game: this file joins deck.ts, stations.ts and siege-watch.ts to the walkable city, the
// base and its purse. It is fetched when the plugin is mounted (register.ts) and is the only one here that knows the game.
import { PlanOrders, planningSite, toWorldZ } from '../../bases/city-expansion/attack-siege-planning/index.ts'
import { reportBounties } from '../../bases/city-expansion/daily-bounties-quests/bountyStore.ts'
import { MatchBountyWatch, SiegeBountyWatch } from '../../bases/city-expansion/daily-bounties-quests/bountyWatch.ts'
import { finishMission, missionResult, type CampaignMission, type CampaignVault } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { gateStatusOf } from '../../bases/hub/index.ts'
import { RAIDERS } from '../../bases/integration/city-defense/index.ts'
import { CITY_SEED, city } from '../../bases/integration/city-details/index.ts'
import { endSiege, siegeFight, type SiegeFight } from '../../bases/integration/stage2/fights.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { saveProfile } from '../../bases/integration/stage2/profile.ts'
import { gateStatus, rosterOf, toHub } from '../../bases/integration/stage2/rules.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { gateStance, siegeOf } from '../../bases/integration/stage3/index.ts'
import type { MatchOptions, MatchResult } from '../../bases/integration/stage3/types.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { shopPurse } from '../../bases/progression/cosmetics/index.ts'
import { orderUnit } from '../../bases/siege/inner/index.ts'
import { attackReadiness, type GateStatus } from '../../bases/war-gate/index.ts'
import { getSettings, onSettingsChange, openSettings } from '../../game/settings.ts'
import { progression } from '../../progression/index.ts'
import { joinPurse } from '../../progression/purse.ts'
import { Deck, type CityPort } from './deck.ts'
import { MODULES } from './modules.ts'
import { spotsOf, type StationId } from './rules.ts'
import { SiegeWatch, type Orders, type WatchPort, type WatchedSiege } from './siege-watch.ts'
import { createStations, type StationPorts } from './stations.ts'

/** What the host may hand over in its context. Whatever is missing is found on the page (`window.__bastions`). */
export interface StationsContext {
  startSiege?(side: 'attacker' | 'defender', own: FactionId, foe: FactionId, options: MatchOptions): unknown
  siegeMatch?(): unknown
  updateSettings?: StationPorts['settings']['update']
}

interface GameHook {
  state?: string
  startSiege?: NonNullable<StationsContext['startSiege']>
  siegeMatch?(): WatchedSiege | null
  punchInfo?(): { count: { hits: number; over: number } }
}

const hook = (): GameHook | undefined => (window as unknown as { __bastions?: GameHook }).__bastions

/** Seconds between two looks round when the host does not call `update`: the game's own frames stop in the city. */
const TICK = 0.1

export interface Stations {
  update(dt: number): void
  /** Opens one from outside (a menu, a check). */
  open(id: StationId, data?: unknown): void
  /** Another mode: nothing of ours stays open. */
  close(): void
  info(): { station: StationId | null; busy: boolean; ambient: StationId | null; siege: boolean }
  dispose(): void
}

export function startStations(context: () => StationsContext): Stations {
  const rng = makeRng(Date.now() >>> 0)

  const statusOf = (f: FactionId): GateStatus => {
    const p = stage2.load()
    return gateStatus(p, gateStatusOf(toHub(p, f), f))
  }

  const vault: CampaignVault = {
    pay: (gain) => stage2.earn(gain, 'Campaign'),
    addShards(n) {
      const ok = shopPurse.change(n)
      if (ok) joinPurse() // (tells the menu's wallet)
      return ok
    },
  }

  /** Pays a mission: the loot of any siege, but no trophies (the same twelve bases again and again), and its stars. */
  function settle(fight: SiegeFight, m: CampaignMission, r: MatchResult): string {
    const won = r.winner === 'attacker'
    const p = stage2.load()
    const end = { outcome: won ? 'win' : r.reason === 'retreat' ? 'left' : 'loss', damage: 0, destroyed: r.destroyed, fallen: r.fallen.attacker } as const
    const { profile, lines } = endSiege(p, fight, end, Date.now(), shopPurse, rng)
    saveProfile({ ...profile, rating: p.rating })
    joinPurse()
    const told = finishMission(m, missionResult(won, r.stage1Time + r.stage2Time, fight.squads, r.fallen.attacker), vault)
    return [...told, ...lines.filter((l) => !l.startsWith('Trophies'))].join(', ')
  }

  const watchPort: WatchPort = {
    siege: () => ((context().siegeMatch ?? hook()?.siegeMatch)?.() ?? null) as WatchedSiege | null,
    siegeBounties: (o) => new SiegeBountyWatch(o),
    raid: () => (city.isOpen ? city.raid() : null),
    foeOf: (f) => RAIDERS[f],
    counts() {
      const { tally } = progression.info()
      const count = tally && hook()?.punchInfo?.().count
      if (!tally || !count) return null
      return { of: tally, now: { hits: count.hits, rowOn: count.over < 0, guards: tally.style.guards, flips: tally.style.flips, kills: tally.kills } }
    },
    matchBounties: (from) => new MatchBountyWatch(from),
    report: (r) => reportBounties(r).map((b) => b.title),
    say: (text) => deck.tell(text, 8),
  }
  const watch = new SiegeWatch(watchPort)

  const ports: StationPorts = {
    openBase: (place) => stage2.open(place),
    layout: (f) => starterBaseLayout(f, CITY_SEED),
    turrets: () => stage2.load().levels['elemental-turrets'],
    warStatus(f) {
      const p = stage2.load()
      const { troops, capacity } = rosterOf(p, f)
      return { troops, capacity, defense: statusOf(f).defense, trophies: p.rating.rating }
    },
    blocked(f) {
      const { level, title } = attackReadiness(statusOf(f).attack)
      return level === 'blocked' ? title : null
    },
    vault,
    siege(f, m) {
      const p = stage2.load()
      const fight = siegeFight(p, f, 'attacker', m.preset)
      return { fight, ...siegeOf(fight, { walls: p.levels['outer-walls'], turrets: p.levels['elemental-turrets'] }, gateStance()) }
    },
    march(f, m, s, d) {
      const start = context().startSiege ?? hook()?.startSiege
      if (!start) return false
      const options: MatchOptions = { ...s.options, attackers: d.attackers }
      watch.expect({
        attackers: options.attackers,
        orders(match): Orders {
          const plan = new PlanOrders(d, toWorldZ(planningSite(options), 0, FACE))
          return {
            outside: (squads, issue) => plan.outside(squads, issue),
            inside(zones, units) {
              const inner = (match as unknown as { inner: Parameters<typeof orderUnit>[0] | null }).inner
              if (inner) plan.inside(zones, units, (id, to) => orderUnit(inner, id, to))
            },
            takeOver: (squads) => plan.takeOver(squads),
          }
        },
        settle: (r) => settle(s.fight, m, r),
      })
      void start('attacker', f, options.defender, options)
      return true
    },
    settings: {
      read: getSettings,
      watch: (fn) => onSettingsChange(fn),
      get update() { return context().updateSettings },
      openAll: (accent, onClose) => openSettings({ accent, onClose }),
    },
  }

  /** The city is a dialog itself; any other one over it has the player's hands. */
  const covered = (root: HTMLElement): boolean => {
    const all = document.querySelectorAll('[aria-modal="true"]')
    for (let i = 0; i < all.length; i++) if (all[i] !== root && all[i].getClientRects().length > 0) return true
    return false
  }

  const cityPort: CityPort = {
    look() {
      const i = city.isOpen ? city.info() : null
      const root = i && document.querySelector<HTMLElement>('.ebct-root')
      if (!i || !root) return null
      const free = i.ready && !i.failed && !i.defense && !i.map?.open && !stage2.isOpen
        && !root.classList.contains('ebct-building') && !root.classList.contains('ebct-defend')
        && !covered(root)
      return { root, faction: i.faction, free, at: i.at }
    },
    hold: (on) => city.hold(on),
    spots: (f) => spotsOf(starterBaseLayout(f, CITY_SEED).interactions),
    faction: () => loadBasesSave().faction,
    accent: (f) => `#${FACTION_COLORS[f].accent.toString(16).padStart(6, '0')}`,
    reduceMotion: () => getSettings().reduceMotion,
  }

  const deck = new Deck(cityPort, createStations(MODULES, ports))
  let last = performance.now()
  const beat = (): void => {
    const now = performance.now()
    const dt = (now - last) / 1000
    if (dt < TICK * 0.9) return
    last = now
    deck.update(dt)
    watch.update(dt)
  }
  const timer = window.setInterval(beat, TICK * 1000)
  return {
    update: beat,
    open: (id, data) => deck.open(id, data),
    close: () => deck.shut(),
    info: () => ({ station: deck.station, busy: deck.busy, ambient: deck.ambient, siege: watch.watching }),
    dispose() {
      window.clearInterval(timer)
      watch.dispose()
      deck.dispose()
    },
  }
}

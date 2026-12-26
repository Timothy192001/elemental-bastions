// Campaign Flow in the running game: the only file here that knows it. It watches from outside. A campaign siege is known
// by its match; the plan it was given is read off the plan's own orders (`PlanOrders`), for the match is never told it.
import { PlanOrders, type Deployment } from '../../bases/city-expansion/attack-siege-planning/index.ts'
import { MISSIONS, loadCampaign, starsHeld, type CampaignMission } from '../../bases/city-expansion/single-player-campaign/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { siegeFight } from '../../bases/integration/stage2/fights.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { gateStance, siegeOf } from '../../bases/integration/stage3/index.ts'
import type { MatchOptions, MatchResult } from '../../bases/integration/stage3/types.ts'
import { shopPurse } from '../../bases/progression/cosmetics/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext } from '../types.ts'
import { Banner } from './banner.ts'
import { EngineTrain, buildEngines, engineReport, type EngineSiege } from './engines.ts'
import { runState, summarize, type Holdings } from './flow.ts'
import { EngineHud } from './hud.ts'
import { addStyles } from './styles.ts'
import { TowerPick } from './towers.ts'

type Match = EngineSiege & { readonly o: MatchOptions; readonly result: MatchResult | null; step(seconds: number): void }
type Squads = Parameters<PlanOrders['outside']>[0]

export const FLOW = {
  /** Seconds between two looks at the page and two lines of the HUD. */
  look: 0.25,
  /** Seconds after the end until the siege is paid (city-stations looks ten times a second). */
  settle: 0.4,
  /** Seconds to go on asking for the city: the menu may be busy for a moment. */
  city: 6,
  /** Seconds between two asks. One that is refused has built half a city first. */
  ask: 0.5,
} as const

export interface CampaignFlow {
  update(dt: number): void
  info(): { mission: string | null; engines: readonly EngineTrain['engines'][number][]; banner: boolean; towers: string[] }
  dispose(): void
}

/** One campaign siege from its first step to the way home. */
class Run {
  readonly match: Match
  readonly mission: CampaignMission
  /** Read again once the siege has stood for a moment: one that was restarted is paid for only after the next has begun. */
  was: Holdings
  age = 0
  train: EngineTrain | null = null
  hud: EngineHud | null = null
  /** Seconds since the end; whether its summary has been shown. */
  over = 0
  shown = false
  private readonly own: Match['step']
  private readonly wrapped: Match['step']

  constructor(match: Match, mission: CampaignMission) {
    this.match = match
    this.mission = mission
    this.was = holdings(mission)
    this.own = match.step
    // (within the match's step, so that whoever looks before and after it sees what the engines did as part of it)
    match.step = this.wrapped = (seconds) => {
      this.own.call(match, seconds)
      if (!match.result) this.train?.step(seconds)
    }
  }

  leave(): void {
    this.hud?.dispose()
    this.hud = this.train = null
    if (this.match.step === this.wrapped) this.match.step = this.own
  }
}

function holdings(m: CampaignMission): Holdings {
  const { gold, essence } = stage2.load().wallet
  return { gold, essence, shards: shopPurse.shards(), stars: [...starsHeld(loadCampaign().stars, m.id)] }
}

/** The mission a siege is, by the seed its base gives it; null for any other siege. */
export function missionOfMatch(o: MatchOptions): CampaignMission | null {
  if (o.player !== 'attacker' || stage2.kind !== null) return null
  const p = stage2.load()
  return MISSIONS.find((m) => m.faction === o.defender
    && siegeOf(siegeFight(p, o.attacker, 'attacker', m.preset), { walls: 1, turrets: 1 }, gateStance()).options.seed === o.seed) ?? null
}

export function startCampaignFlow(ctx: FeatureContext): CampaignFlow {
  const unstyle = addStyles()
  const towers = new TowerPick()
  let run: Run | null = null
  /** A match that was looked at and is no campaign siege. */
  let other: Match | null = null
  let banner: Banner | null = null
  /** On the way to this faction's city, and for how much longer. */
  let going: { to: FactionId; left: number; ask: number } | null = null
  /** The end screen was looked at: from the menu it still goes home. */
  let after: FactionId | null = null
  let look = 0
  /** What `runState` is asked with, the same object each frame. */
  const asked = { phase: '', here: false, result: false }
  let gone = false

  const matchNow = (): Match | null => ctx.hook<Match | null>('siegeMatch')

  // the plan, as its orders are given for the first time
  const outside = PlanOrders.prototype.outside
  function watched(this: PlanOrders, ...a: Parameters<typeof outside>): void {
    // (whoever wrapped it after us may still call it when we are off the page)
    if (!gone) planned((this as unknown as { d: Deployment }).d, a[0])
    outside.apply(this, a)
  }
  PlanOrders.prototype.outside = watched

  function planned(d: Deployment, squads: Squads): void {
    const m = matchNow()
    if (!m || (m as unknown as { scene: { squads: Squads } }).scene.squads !== squads) return
    see(m)
    if (!run || run.match !== m || run.train || !d.engines.length) return
    try {
      const engines = buildEngines(m.o, d, FACE, towers.ids)
      run.train = new EngineTrain(m, engines)
      run.hud = new EngineHud(ctx.hud, engines)
      run.hud.update((id) => m.sectionShare(id))
    } catch (e) {
      console.error('siege engines', e)
      run.train = null
    }
  }

  /** Takes up a siege that has just begun. */
  function see(m: Match | null): void {
    if (!m) other = null
    if (!m || m === run?.match || m === other) return
    run?.leave()
    run = null
    other = null
    after = null
    // (a summary, or a way home, of the siege before must not take the player out of this one)
    going = null
    close()
    const mission = missionOfMatch(m.o)
    if (mission) run = new Run(m, mission)
    else other = m
  }

  function show(r: Run): void {
    const { result, o } = r.match
    if (!result) return
    const summary = summarize(r.mission, result, r.was, holdings(r.mission), r.train ? engineReport(r.train.engines) : [])
    banner = new Banner(summary, getSettings().reduceMotion, {
      home: () => home(o.attacker),
      report() {
        close()
        after = o.attacker
        const back = document.getElementById('rechoose')
        if (back) {
          back.textContent = 'Back to your city'
          back.focus({ preventScroll: true })
        }
      },
    })
  }

  function close(): void {
    banner?.dispose()
    banner = null
  }

  function home(to: FactionId): void {
    after = null
    going = { to, left: FLOW.city, ask: 0 }
    // (the pause menu's way out: it puts the match away and leaves the main menu, from where the city opens)
    if (ctx.phase !== 'menu') ctx.hook('pauseAction', 'quit')
  }

  function travel(dt: number): void {
    if (!going) return
    if (ctx.phase === 'menu') {
      let there = ctx.mode === 'city' || ctx.mode === 'base'
      if (!there && (going.ask -= dt) <= 0) {
        going.ask = FLOW.ask
        there = ctx.hook<boolean>('openCity', going.to)
      }
      if (!there && (going.left -= dt) > 0) return
      // no picture for a walk to be had: the base's own screen has every building as well
      if (!there && !document.getElementById('menu')?.classList.contains('ebq-open')) stage2.open('base')
    }
    going = null
    close()
  }

  return {
    update(dt) {
      const m = matchNow()
      see(m)
      if (going) travel(dt)
      else banner?.update(dt)

      if ((look += dt) >= FLOW.look) {
        look = 0
        towers.look()
        const r = run
        if (r?.hud && ctx.phase === 'play') r.hud.update((id) => r.match.sectionShare(id))
      }

      if (run) {
        if (run.age < FLOW.settle && (run.age += dt) >= FLOW.settle && !run.match.result) run.was = holdings(run.mission)
        asked.phase = ctx.phase
        asked.here = m === run.match
        asked.result = !!run.match.result
        const state = runState(asked)
        if (state === 'gone') {
          run.leave()
          run = null
          // (left some other way: its summary goes with it. On the way home it stays until the city is there.)
          if (!going) close()
        } else if (state === 'over' && !run.shown && (run.over += dt) >= FLOW.settle) {
          run.shown = true
          show(run)
        }
      }
      if (!after || ctx.phase === 'ended') return
      // the end screen was left: to the menu (its button now says "Back to your city"), or for another match
      if (ctx.phase === 'menu' && !document.getElementById('menu')?.classList.contains('ebq-open')) home(after)
      after = null
    },

    info: () => ({ mission: run?.mission.id ?? null, engines: run?.train?.engines ?? [], banner: !!banner, towers: [...towers.ids] }),

    dispose() {
      gone = true
      if (PlanOrders.prototype.outside === watched) PlanOrders.prototype.outside = outside
      run?.leave()
      run = going = after = null
      close()
      towers.dispose()
      unstyle()
    },
  }
}

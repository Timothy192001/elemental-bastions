// The Duel's court comes alive: four timber stands full of the factions' supporters who get up for a big blow and go wild
// over a knockout, pennants in the wind and in their hands, and dust kicked up where a heavy blow lands. See README.md.
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { currentMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { gustAt } from '../../game/wind.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Crowd } from './crowd.ts'
import { Dust } from './dust.ts'
import { Feeling } from './feeling.ts'
import { Pennants } from './pennants.ts'
import { CrowdMood, PEOPLE, PUFFS, layBays, seatPeople, tierFrom } from './rules.ts'
import { Stands } from './stands.ts'
import { DuelWatch } from './watch.ts'

/** seconds between two looks at the quality tier */
const LOOK = 2

class Court {
  readonly mood = new CrowdMood()
  readonly crowd: Crowd
  readonly dust: Dust
  private readonly feeling: Feeling
  private readonly stands: Stands
  private readonly pennants: Pennants
  private readonly watch: DuelWatch
  private t = 0
  private wait = LOOK

  constructor(ctx: FeatureContext) {
    const { reduceMotion } = getSettings()
    const tier = tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)
    const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
    // (places for the best tier: another one only draws fewer of them, and compiles nothing)
    const seats = seatPeople(bays, PEOPLE.high)
    this.feeling = new Feeling(reduceMotion)
    this.stands = new Stands(bays)
    this.crowd = new Crowd(seats, this.feeling)
    this.crowd.people = PEOPLE[tier]
    this.pennants = new Pennants(bays, seats, this.feeling)
    this.dust = new Dust(PUFFS[tier], ctx.scene)
    const kick = (x: number, z: number, dx: number, dz: number, big: number, ko: boolean): void => {
      this.dust.pool.burst(this.t, x, z, dx, dz, big, LOAD_SHED.share * (reduceMotion ? 0.6 : 1), surfaceAt, ko)
    }
    this.watch = new DuelWatch(ctx, {
      blow: (by, on, big, x, z, dx, dz) => {
        this.mood.blow(by, on, big)
        kick(x, z, dx, dz, big, false)
      },
      round: (won, lost, ko, x, z) => {
        this.mood.round(won, lost, ko)
        if (ko) kick(x, z, 0, 0, 1, true)
      },
      start: () => this.mood.start(),
      slam: (charge, x, z) => kick(x, z, 0, 0, charge * 0.6, false),
    })
    for (const { mesh } of [this.stands, this.crowd, this.pennants, this.dust]) ctx.scene.add(mesh)
  }

  update(ctx: FeatureContext, dt: number): void {
    this.t += dt
    this.watch.update(dt)
    if ((this.wait -= dt) <= 0) {
      this.wait = LOOK
      this.crowd.people = PEOPLE[tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)]
    }
    this.mood.update(dt)
    this.feeling.set(this.mood, dt, gustAt(0, 0, this.t))
    this.dust.draw(this.t)
  }

  dispose(): void {
    for (const part of [this.stands, this.crowd, this.pennants, this.dust]) part.dispose()
  }
}

/** On the Duel's own court, from the match's intro until its end screen is left. */
const wanted = (ctx: FeatureContext): boolean => ctx.mode === 'duel' && ctx.phase !== 'menu' && currentMap().dressing === 'columns'

let court: Court | null = null
let live = false

function end(): void {
  court?.dispose()
  court = null
}

const plugin: FeaturePlugin & { readonly now: Court | null } = {
  id: 'arena-crowd-atmosphere',
  label: 'Arena crowd',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!wanted(ctx)) return end()
    court ??= new Court(ctx)
    if (!ctx.paused) court.update(ctx, dt)
  },

  onModeChange: end,

  /** The court that stands now, for checks. */
  get now() {
    return court
  },
}

export default plugin

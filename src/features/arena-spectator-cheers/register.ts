// The Arena's stands cheer the player on: for a row of hits, a parry, the last blow of a chain and a knockout, great flags
// come up and wave, petals and sparks fly from the upper ring and the crowd's voice swells, all the more the longer the row.
// On the Duel's court (1v1, 2v2, 3v3). No button, nothing on the page. See README.md.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { AudioBus } from '../../game/audio.ts'
import type { ComboCount } from '../../game/combo-count.ts'
import { ComboHud } from '../../game/combo-hud.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import type { ElementId } from '../../game/elements.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { currentMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { gustAt } from '../../game/wind.ts'
import { follow } from '../arena-combat-balance/listen.ts'
import { UPPER, levels, type Levels } from '../arena-coliseum-v2/plan.ts'
import front from '../arena-crowd-atmosphere/register.ts'
import { SIDES, layBays, tierFrom, type Tier } from '../arena-crowd-atmosphere/rules.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Bursts } from './bursts.ts'
import { FLAGS, Flags, flagPlaces } from './flags.ts'
import { BURST, FLY, MOST } from './petals.ts'
import { Row, Swell, powerOf, type Cause } from './rules.ts'
import { CheerSound } from './sound.ts'

/** seconds between two looks at the quality tier, and at the score */
const LOOK = 2
const SCORE = 0.1

/** What is read of a fighter, and of the game's move kit's host (`kitHost` in game.ts). */
interface Body { readonly id: number; readonly role: string; readonly faction: ElementId; readonly parries: number }
interface Host { units(): readonly Body[]; foe(a: ElementId, b: ElementId): boolean }
interface DuelNow { active: boolean; wins?: readonly [number, number]; foe?: { alive: boolean } }

/** What the game's own calls left for the next frame: they only write here, so nothing of ours can stop them. */
const told = { host: null as Host | null, count: null as ComboCount | null, perfect: false, ending: false }

const ahead = new THREE.Vector3()

class Cheers {
  readonly row = new Row()
  readonly swell = new Swell()
  readonly sound: CheerSound
  readonly bursts: Bursts
  readonly flags: Flags
  /** cheers so far, by what for */
  readonly made: Record<Cause, number> = { combo: 0, parry: 0, perfect: 0, finisher: 0, knockout: 0 }
  private readonly levels: Levels
  private readonly calm: boolean
  private readonly mine: FactionId
  private theirs: FactionId | null = null
  private tier: Tier
  private me = -1
  private parries = 0
  private wins = -1
  private t = 0
  private wait = LOOK
  private score = 0
  private hushed = false

  constructor(ctx: FeatureContext, audio: AudioBus | null) {
    this.calm = getSettings().reduceMotion
    this.tier = tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)
    this.levels = levels(layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null))
    this.mine = toFaction(ctx.element)
    // (room for the best tier: another one only draws fewer of them, and compiles nothing)
    this.bursts = new Bursts(MOST, this.mine, ctx.scene)
    this.flags = new Flags(flagPlaces(this.levels), this.mine, this.calm)
    this.sound = new CheerSound(audio)
    ctx.scene.add(this.bursts.mesh, this.flags.mesh)
    told.count = null
    told.perfect = told.ending = false
  }

  update(ctx: FeatureContext, dt: number): void {
    this.sound.prepare()
    if (ctx.paused) {
      if (!this.hushed) this.sound.hush()
      this.hushed = true
      return
    }
    this.hushed = false
    this.t += dt
    if ((this.wait -= dt) <= 0) {
      this.wait = LOOK
      this.tier = tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)
    }
    this.watch(ctx, dt)
    this.swell.update(dt)
    const mood = front.now?.mood
    const { level } = this.swell
    this.flags.many = FLAGS[this.tier]
    this.flags.update(dt, level, level > 0 && mood ? mood.wave : 0, mood ? mood.waveAt : 0, gustAt(0, 0, this.t))
    this.bursts.draw(this.t)
  }

  private watch(ctx: FeatureContext, dt: number): void {
    const { host, count } = told
    let me: Body | null = null
    if (host) {
      const all = host.units()
      for (let i = 0; i < all.length && !me; i++) if (all[i].role === 'player') me = all[i]
      if (me && !this.theirs) for (let i = 0; i < all.length && !this.theirs; i++) if (host.foe(me.faction, all[i].faction)) {
        this.theirs = toFaction(all[i].faction)
        this.flags.theirs = SIDES.indexOf(this.theirs)
      }
    }
    const blow = count ? this.row.read(count) : null
    if (me) {
      if (me.id !== this.me) {
        this.me = me.id
        this.parries = me.parries
      } else if (me.parries !== this.parries) {
        this.parries = me.parries
        this.cheer(ctx, told.perfect ? 'perfect' : 'parry')
      }
    }
    if (blow || told.ending) this.cheer(ctx, told.ending ? 'finisher' : blow!)
    told.perfect = told.ending = false
    if ((this.score -= dt) > 0) return
    this.score = SCORE
    const d = ctx.hook<DuelNow>('duelInfo')
    if (!d.active || !d.wins) return
    const won = d.wins[0]
    if (this.wins >= 0 && won > this.wins && d.foe && !d.foe.alive) this.cheer(ctx, 'knockout')
    this.wins = won
  }

  private cheer(ctx: FeatureContext, cause: Cause): void {
    this.made[cause]++
    const power = powerOf(cause, this.row.hits)
    // the people get up with the flags (a knockout they see for themselves)
    if (this.theirs && cause !== 'knockout') front.now?.mood.blow(this.mine, this.theirs, power)
    this.sound.swell(power)
    if (!this.swell.rise(power)) return
    // from the part of the ring the player is looking at, or as near to it as their own side sits
    ctx.camera.getWorldDirection(ahead)
    const mid = Math.abs(ahead.x) + Math.abs(ahead.z) > 0.01 ? Math.atan2(ahead.x, ahead.z) : (Math.PI / 2) * (SIDES.indexOf(this.mine) + 0.5)
    const hot = cause === 'finisher' || cause === 'knockout'
    const n = BURST[this.tier] * (0.3 + 0.7 * power) * LOAD_SHED.share * (this.calm ? 0.4 : 1)
    this.bursts.pool.throw(this.t, mid, UPPER.to - 0.6, this.levels.last + 2.4, power, n, hot ? FLY.hot : FLY.sparks)
  }

  dispose(): void {
    this.sound.hush()
    this.flags.dispose()
    this.bursts.dispose()
  }
}

/** The game's own sound: no hook hands it out, but one asks it for its mixer. */
function audioOf(ctx: FeatureContext): AudioBus | null {
  let found: AudioBus | null = null
  const stop = follow(AudioBus.prototype, 'getMixer', (self) => void (found = self))
  try {
    ctx.hook('audioDebug')
  } catch {
    // (then it is silent)
  } finally {
    stop()
  }
  return found
}

/** On the Arena's own court, from the match's intro until its end screen is left. */
const wanted = (ctx: FeatureContext): boolean => ctx.mode === 'duel' && ctx.phase !== 'menu' && currentMap().dressing === 'columns'

let live = false
let audio: AudioBus | null = null
let cheers: Cheers | null = null

function end(): void {
  cheers?.dispose()
  cheers = null
}

const plugin: FeaturePlugin & { readonly now: Cheers | null } = {
  id: 'arena-spectator-cheers',
  label: 'Arena spectator cheers',

  mount(ctx) {
    live = true
    audio = audioOf(ctx)
    const undo = [
      beside(KitRunner.prototype, 'update', (self) => {
        told.host = (self as unknown as { host?: Host }).host ?? null
      }),
      // (the game's count of the player's hits in a row, as it is drawn each frame)
      beside(ComboHud.prototype, 'draw', (_self, count: ComboCount) => {
        told.count = count
      }),
      beside(CombatRunner.prototype, 'event', (self, kind: string, by) => {
        if (by !== self.playerId) return
        if (kind === 'perfect-parry') told.perfect = true
        else if (kind === 'ending-blow') told.ending = true
      }),
    ]
    return () => {
      live = false
      for (const u of undo.reverse()) u()
      end()
      told.host = told.count = audio = null
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!wanted(ctx)) return end()
    cheers ??= new Cheers(ctx, audio)
    cheers.update(ctx, dt)
  },

  onModeChange: end,

  /** What stands now, for checks. */
  get now() {
    return cheers
  },
}

export default plugin

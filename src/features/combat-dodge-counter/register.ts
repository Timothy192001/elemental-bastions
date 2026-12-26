// The timed dodge: slip a blow that was about to land and the next one of yours hits harder. Dust from the feet, a chime, and
// for a second and a half a ring of light that runs out. In the Arena (1v1, 2v2, 3v3), the Trial and the sieges. No button,
// nothing on the page. See README.md.
import { AudioBus } from '../../game/audio.ts'
import type { ComboCount } from '../../game/combo-count.ts'
import { ComboHud } from '../../game/combo-hud.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import { ELEMENTS, type ElementId } from '../../game/elements.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { getSettings } from '../../game/settings.ts'
import { TellVisuals } from '../../game/tell-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { around, follow } from '../arena-combat-balance/listen.ts'
import { MoveRunner, inside } from '../charged-techniques/seam.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Incoming, type Body } from './incoming.ts'
import { CounterLooks } from './looks.ts'
import { COUNTER, Counter, MODES, TimedDodge } from './rules.ts'

/** What the game's move kit can say of the field (its host: `kitHost` in game.ts). */
interface Host { units(): readonly Body[]; foe(a: ElementId, b: ElementId): boolean }
/** What is read of the player's move under way. */
interface Move { readonly id: string | null; readonly serial: number; readonly dirX: number; readonly dirZ: number }

/** Walls, towers and cores have ids from here up to there (game.ts): a counter is for whoever struck, not for a house. */
const THINGS = { from: 5_000_000, to: 7_000_000 } as const

/** The game's own sound, with its mute, sliders and limiter: no hook hands it out, but one asks it for its mixer. */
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

/** Tells `seen` of every time the runner says that the player cannot be touched. The game asks just that as a blow is about
 *  to land on them, and at no other time. */
function whenUntouched(seen: () => void): () => void {
  const proto = MoveRunner.prototype
  const own = Object.getOwnPropertyDescriptor(proto, 'untouched')!
  const get = function (this: MoveRunner): boolean {
    const safe = own.get!.call(this) as boolean
    if (safe) seen()
    return safe
  }
  Object.defineProperty(proto, 'untouched', { ...own, get })
  return () => {
    if (Object.getOwnPropertyDescriptor(proto, 'untouched')?.get === get) Object.defineProperty(proto, 'untouched', own)
  }
}

export interface DodgeCounter extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly dodge: TimedDodge; readonly counter: Counter; readonly looks: CounterLooks | null; timed: number; answered: number }
}

export function createDodgeCounter(): DodgeCounter {
  const dodge = new TimedDodge()
  const counter = new Counter()
  const incoming = new Incoming()
  let ctx: FeatureContext | null = null
  let looks: CounterLooks | null = null
  let audio: AudioBus | null = null
  let host: Host | null = null
  let fight: CombatRunner | null = null
  let warmed = false
  let me: Body | null = null
  /** the player's strength as the game gave it, and as it was left here while the counter is open */
  let base = 0
  let set = 0
  let serial = -1
  let hits = 0
  let past = false
  let dirX = 0
  let dirZ = 1
  /** the last glint: a heavy or a peril says when it lands just before it says that it has begun */
  let glintBy = -1
  let glintIn = 0
  let since = 99
  let calm = false
  let timed = 0
  let answered = 0

  /** The player's own strength back, unless somebody else has set it since. */
  const plain = (): void => {
    if (me && set > 0 && me.damage === set) me.damage = base
    set = 0
  }
  const close = (spent: boolean): void => {
    plain()
    counter.clear()
    looks?.close(spent)
  }
  const forget = (): void => {
    plain()
    counter.clear()
    dodge.clear()
    incoming.clear()
    looks?.clear()
    me = null
    past = false
    serial = -1
  }
  /** Ours runs inside the game's own calls: it must never stop them. */
  const off = (e: unknown): void => {
    forget()
    ctx = null
    console.error('combat-dodge-counter is switched off', e)
  }

  const open = (body: Body): void => {
    timed++
    plain()
    me = body
    counter.open()
    // The game has a counter of its own for the very last moment before a blow, where the new fighting is on: 50% on the
    // next blow of the hand. It lasts as long as ours then, and the two together are worth the better one, not both.
    const own = fight?.bonus.get(body.id)
    if (own) {
      own.left = Math.max(own.left, COUNTER.time)
      own.dmg = Math.max(1, own.dmg / COUNTER.damage)
    }
    base = body.damage
    set = body.damage = base * COUNTER.damage
    calm = getSettings().reduceMotion
    looks?.open(ELEMENTS[ctx!.element].accent)
    looks?.dust(body.x, body.z, dirX, dirZ, calm)
    audio?.chime()
  }
  const landed = (): void => {
    if (!ctx || !counter.landed()) return
    answered++
    looks?.close(true)
  }

  const step = (runner: MoveRunner, dt: number): void => {
    const side = inside(runner).sides[0] as unknown as { f: { state: Move } } | undefined
    if (!side || !host) return
    const move = side.f.state
    if (move.id === 'dodge' && move.serial !== serial) {
      const units = host.units()
      let body: Body | null = null
      for (const b of units) if (b.role === 'player') body = b
      if (body?.alive) {
        if (body !== me) plain()
        me = body
        hits = body.hitsN
        const len = Math.hypot(move.dirX, move.dirZ)
        dirX = len > 0.1 ? move.dirX / len : Math.sin(body.yaw)
        dirZ = len > 0.1 ? move.dirZ / len : Math.cos(body.yaw)
        dodge.press()
        incoming.watch(body, units, host.foe)
      }
    }
    serial = move.serial
    dodge.step(dt)
    // (asked every tick: heavies on their way are counted down there)
    const down = incoming.step(dt)
    if (me && dodge.reading) {
      if (me.hitsN !== hits) dodge.struck()
      else if ((past || down) && dodge.slipped()) open(me)
    }
    past = false
    if (!counter.on) return
    if (!me?.alive) close(false)
    else if (counter.step(dt)) close(false)
  }

  return {
    id: 'combat-dodge-counter',
    label: 'Timed dodge and counter',

    mount(c) {
      ctx = c
      looks = new CounterLooks(c.scene, surfaceAt)
      audio = audioOf(c)
      const undo = [
        beside(KitRunner.prototype, 'update', (self) => {
          host = (self as unknown as { host?: Host }).host ?? null
        }),
        beside(CombatRunner.prototype, 'update', (self) => {
          fight = self
        }),
        follow(TellVisuals.prototype, 'add', (_s, [id, , , hitIn]) => {
          glintBy = id
          glintIn = hitIn
        }),
        follow(CombatRunner.prototype, 'event', (_s, [kind, by]) => {
          if ((kind === 'heavy' || kind === 'peril') && by === glintBy) incoming.told(by, glintIn)
        }),
        // (a new round of a Duel: both are put back on their marks)
        follow(CombatRunner.prototype, 'resetFighter', forget),
        whenUntouched(() => {
          past = true
        }),
        beside(MoveRunner.prototype, 'step', (self, dt: number) => {
          if (!ctx || !MODES.has(ctx.mode)) return
          try {
            step(self, dt)
          } catch (e) {
            off(e)
          }
        }),
        // the player's element moves: they come with a strength of their own, and say whether they landed
        around(MoveRunner.prototype, 'beginOpen', (own) => (self, [o, field]) => {
          forget()
          own(self, [o, {
            ...field,
            strike: (id, s) => {
              const mine = counter.on && !!ctx && (id < THINGS.from || id >= THINGS.to)
              const hit = field.strike(id, mine ? { ...s, damage: s.damage * COUNTER.damage } : s)
              if (mine && hit) landed()
              return hit
            },
          }])
        }),
        // ... and those of the hand: the game's count of blows in a row, as it is drawn each frame
        beside(ComboHud.prototype, 'draw', (_self, count: ComboCount) => {
          const fresh = count.over < 0 && count.since < since
          since = count.since
          if (fresh && counter.on) landed()
        }),
      ]
      return () => {
        ctx = null
        for (const u of undo.reverse()) u()
        forget()
        looks?.dispose()
        looks = audio = host = fight = null
        warmed = false
      }
    },

    update(c, dt) {
      if (!ctx || !looks || !MODES.has(c.mode) || (c.phase !== 'play' && c.phase !== 'intro')) {
        if (counter.on) forget()
        return
      }
      if (!warmed) {
        warmed = true
        looks.warm(c.renderer, c.camera, c.scene).catch(() => undefined) // (then it is made as it is first seen)
      }
      if (c.paused || !looks.mesh.visible) return
      const p = c.player()
      if (p) looks.update(dt, counter.share, p.x, surfaceAt(p.x, p.z) + p.y, p.z, p.yaw, calm)
    },

    onModeChange: forget,

    get now() {
      return { dodge, counter, looks, timed, answered }
    },
  }
}

export default createDodgeCounter()

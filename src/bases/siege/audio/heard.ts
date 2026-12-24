// Which moment each siege module's event is. Pure. The events are described by shape only, so this file needs none of
// those modules: every event type they export fits `SiegeHeard`.
import type { FactionId } from '../../core/index.ts'
import type { SiegeMoment } from './moments.ts'

/** Whose event it is: the siege folder's modules, the four wall-breaches by faction. */
export type HeardFrom = 'siege' | 'turrets' | 'walls' | 'commands' | 'counter-fire' | FactionId

/** What is asked for its place on the field. A turret of `siege` is `<lane>:<number>`, its wall the lane's name. */
export type PlaceKind = 'turret' | 'wall' | 'squad'

export interface SiegeHeard {
  readonly type: string
  readonly to?: string
  readonly broken?: boolean
  readonly shieldBroken?: boolean
  readonly shieldLost?: number
  readonly result?: { readonly winner: string } | null
  readonly kind?: string
  readonly faction?: FactionId
  readonly id?: string
  readonly lane?: string
  readonly turret?: string | number
  readonly squad?: string
  readonly x?: number
  readonly y?: number
  readonly z?: number
}

type Entry = readonly [SiegeMoment, PlaceKind?]

/** Event (with what tells it apart, after a colon) to moment. What is not here is silent on purpose. */
export const HEARD: Readonly<Record<HeardFrom, Readonly<Record<string, Entry>>>> = {
  siege: {
    'phase:stage1_outer_siege': ['stage1'],
    'phase:stage2_inner_citadel': ['stage2'],
    volley: ['turretFire', 'turret'],
    'shield-up': ['shieldUp', 'squad'],
    'shield-down:broken': ['shieldBroken', 'squad'],
    'at-wall': ['atWall', 'wall'],
    'soldiers-fell': ['soldiersFell', 'squad'],
    'turret-down': ['turretDown', 'turret'],
    breach: ['breach', 'wall'],
    'post-cleared': ['postCleared'],
    'result:won': ['won'],
    'result:lost': ['lost'],
  },
  turrets: {
    fired: ['turretFire', 'turret'],
    impact: ['turretImpact'],
    'hit:shield': ['shieldHit', 'squad'],
    'hit:broken': ['shieldBroken', 'squad'],
    'squad-down': ['squadDown', 'squad'],
  },
  walls: {
    'state:cracked': ['wallCrack', 'wall'],
    'state:burning': ['wallBurn', 'wall'],
    'state:frozen': ['wallFreeze', 'wall'],
    breach: ['breach', 'wall'],
  },
  commands: { march: ['march'], lost: ['squadDown', 'squad'] },
  'counter-fire': {
    fired: ['counterFire', 'turret'],
    hit: ['counterHit', 'turret'],
    'turret-down': ['turretDown', 'turret'],
  },
  stone: { start: ['breachStart'], slam: ['breachBlow'], shatter: ['breach'] },
  flame: { ignite: ['breachStart', 'wall'], 'burnt-through': ['breach', 'wall'] },
  // an ice shatter that the wall withstands is heard too: `opened` follows only when it falls
  tide: { surge: ['breachStart'], freeze: ['wallFreeze'], crack: ['breachBlow'], shatter: ['iceShatter'], opened: ['breach'] },
  gale: {
    gather: ['breachStart'], release: ['breachBlow'], rip: ['breachBlow'], breach: ['breach'], deflect: ['shieldHit'],
  },
}

/** The key of an event in `HEARD`; '' for one that is told apart as nothing to hear. `side` is the player's. */
export function heardKey(e: SiegeHeard, side: 'attacker' | 'defender'): string {
  switch (e.type) {
    case 'phase':
    case 'state': return `${e.type}:${e.to}`
    case 'shield-down': return e.broken ? 'shield-down:broken' : ''
    case 'hit':
      // counter-fire's hits have neither of these
      if (e.shieldBroken) return 'hit:broken'
      if (e.shieldLost !== undefined) return e.shieldLost > 0 ? 'hit:shield' : ''
      return 'hit'
    case 'result': return e.result?.winner === side ? 'result:won' : 'result:lost'
    default: return e.type
  }
}

/** What to call the event's place by. */
export function placeId(e: SiegeHeard, kind: PlaceKind): string {
  if (kind === 'squad') return e.squad ?? ''
  if (kind === 'wall') return e.id ?? e.lane ?? ''
  return e.lane === undefined ? String(e.turret ?? '') : `${e.lane}:${e.turret}`
}

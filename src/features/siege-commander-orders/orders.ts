// The five orders of the command bar, their cool-downs, and how well each would do now (pure: no page, no Three).
// Who walks where is wall-defense's own (`planOrder`): each order here is one of its five, with what this bar adds to it.
import type { SoldierOrder, SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'
import type { RaidPhase, RaiderKind } from '../../bases/integration/city-defense/raid.ts'

export interface Command {
  order: SoldierOrder
  name: string
  /** what it is called while it is the standing order */
  short: string
  banner: string
  does: string
  /** seconds until it can be called again */
  cooldown: number
  /** paths on a 24 x 24 grid */
  icon: string
}

/** Left to right, keys 1-5. */
export const COMMANDS: readonly Command[] = [
  {
    order: 'hold-ramparts', name: 'Hold Ramparts', short: 'Hold', banner: 'Hold the ramparts', cooldown: 4,
    does: 'Bows and staffs line the upper wall, spears wait inside the gate',
    icon: '<path d="M3 21V9h3v3h3V9h3v3h3V9h3v3h3V9M3 21h18V9"/><path d="M8 21v-5a4 4 0 0 1 8 0v5"/>',
  },
  {
    order: 'man-cannons', name: 'Volley Wall Cannons', short: 'Volley', banner: 'Volley, wall cannons', cooldown: 24,
    does: 'Crews to every cannon, each with a shell loaded for the volley',
    icon: '<path d="M3 13l13-6 3 5-13 5z"/><circle cx="9" cy="18" r="3"/><path d="M20 6l2-1M21 10h2"/>',
  },
  {
    order: 'lockdown-gate', name: 'Shield Wall Gate', short: 'Shields', banner: 'Shield wall at the gate', cooldown: 6,
    does: 'Everybody behind the gate, and timber against its doors',
    icon: '<path d="M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6z"/><path d="M12 8v8M8.5 12h7"/>',
  },
  {
    order: 'forward-sally', name: 'Sally Forth', short: 'Sally', banner: 'Sally forth', cooldown: 12,
    does: 'The gate opens, and all go out to meet them in the field',
    icon: '<path d="M4 21V10a8 8 0 0 1 8-7M4 21h5"/><path d="M9 14h11M15 8l6 6-6 6"/>',
  },
  {
    order: 'focus-breachers', name: 'Focus Siege Champion', short: 'Focus', banner: 'Bring down the champion', cooldown: 8,
    does: 'Every shot at the siege champion, or at the rams while there is none',
    icon: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  },
]

const placeOf = (order: SoldierOrder): number => {
  for (let i = 0; i < COMMANDS.length; i++) if (COMMANDS[i].order === order) return i
  return -1
}
export const commandOf = (order: SoldierOrder): Command => COMMANDS[placeOf(order)]

/** Seconds an order still has to wait. */
export class Cooldowns {
  /** in the order of `COMMANDS` */
  private readonly left = new Float64Array(COMMANDS.length)

  start(order: SoldierOrder): void {
    this.left[placeOf(order)] = commandOf(order).cooldown
  }

  wait(order: SoldierOrder): number {
    return this.left[placeOf(order)] ?? 0
  }

  step(dt: number): void {
    for (let i = 0; i < this.left.length; i++) this.left[i] = Math.max(0, this.left[i] - dt)
  }
}

// ---- how well it would do now ----

export interface Situation {
  phase: RaidPhase
  /** raiders on their feet, those of them at the gate already, and the rams */
  foes: number
  atGate: number
  rams: number
  champion: boolean
  /** soldiers on their feet */
  shooters: number
  spears: number
}

/** 1 weak, 2 fair, 3 strong. */
export interface Rating {
  pips: 1 | 2 | 3
  why: string
}

export const RATING_WORDS = ['', 'Weak', 'Fair', 'Strong'] as const

export function rate(order: SoldierOrder, s: Situation): Rating {
  const quiet = s.foes === 0
  const road = s.foes - s.atGate
  if (order === 'hold-ramparts') {
    if (s.shooters < 4) return { pips: 1, why: 'too few bows are left' }
    return road >= 4 && road >= s.atGate ? { pips: 3, why: 'they are still out on the road' } : { pips: 2, why: quiet ? 'a safe place to wait' : 'they are at the gate already' }
  }
  if (order === 'man-cannons') {
    if (quiet) return { pips: 1, why: 'nobody to fire at yet' }
    return road >= 6 ? { pips: 3, why: 'a crowd on the road' } : road > 0 ? { pips: 2, why: 'few are left on the road' } : { pips: 1, why: 'they are too near for the cannons' }
  }
  if (order === 'lockdown-gate') {
    if (quiet) return { pips: s.phase === 'rest' || s.phase === 'muster' ? 2 : 1, why: 'time to brace the doors' }
    return s.atGate >= 4 || s.rams > 0 ? { pips: 3, why: s.rams > 0 ? 'rams are coming for the doors' : 'the gate is under attack' } : { pips: 2, why: 'the gate is not pressed yet' }
  }
  if (order === 'forward-sally') {
    if (quiet) return { pips: 1, why: 'nobody to meet out there' }
    if (s.spears < 4) return { pips: 1, why: 'too few spears are left' }
    if (s.champion) return { pips: 1, why: 'the champion is in the field' }
    const men = s.spears + s.shooters
    return s.foes <= men * 0.6 ? { pips: 3, why: 'we outnumber them' } : s.foes <= men * 1.2 ? { pips: 2, why: 'an even fight' } : { pips: 1, why: 'they are too many' }
  }
  if (s.champion) return { pips: 3, why: 'the siege champion is here' }
  return s.rams > 0 ? { pips: 2, why: 'no champion yet: it goes for the rams' } : { pips: 1, why: 'no champion and no ram in sight' }
}

// ---- who stands where ----

export interface Man {
  role: SoldierRole
  hp: number
  arrived: boolean
  post: { cannon?: string } | null
}

export interface SquadBanner {
  role: SoldierRole
  name: string
  alive: number
  of: number
  /** on the way, at their posts, or at the cannons */
  doing: 'marching' | 'set' | 'guns' | 'fallen'
}

const SQUADS: readonly { role: SoldierRole; name: string }[] = [{ role: 'archer', name: 'Bows' }, { role: 'caster', name: 'Staffs' }, { role: 'guard', name: 'Spears' }]

export function squadsOf(men: readonly Man[]): SquadBanner[] {
  return SQUADS.map(({ role, name }) => {
    let [of, alive, there, guns] = [0, 0, 0, 0]
    for (const m of men) {
      if (m.role !== role) continue
      of++
      if (m.hp <= 0) continue
      alive++
      if (!m.arrived) continue
      there++
      if (m.post?.cannon !== undefined) guns++
    }
    const doing = !alive ? 'fallen' : there < alive * 0.7 ? 'marching' : guns * 2 >= alive ? 'guns' : 'set'
    return { role, name, alive, of, doing }
  })
}

/** Those with a post who have reached it. A volley counts its gunners only. */
export function inPlace(order: SoldierOrder | null, men: readonly Man[]): { there: number; of: number } {
  let [there, of] = [0, 0]
  for (const m of men) {
    if (m.hp <= 0 || !m.post || (order === 'man-cannons' && m.post.cannon === undefined)) continue
    of++
    if (m.arrived) there++
  }
  return { there, of }
}

/** The siege champion among raiders: it stands in as a ram with more health than any ram has. */
export const isChampion = (r: { kind: RaiderKind; most: number }, ramHealth: number): boolean => r.kind === 'ram' && r.most > ramHealth * 10

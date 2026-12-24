// The practice siege's rules (pure): one squad, one turret, one stretch of wall, and the four orders that take them in
// the order that works. Nobody falls and nothing can be lost. It teaches when to give an order; what orders do in a
// real siege is the siege's own business (EB 3.8 Shield March, EB 3.10 attack commands), and the names are theirs.
// Metres along the road: 0 is the camp's end, the wall stands at `PRACTICE.wall`.

export type PracticeOrder = 'shield-march' | 'focus-turrets' | 'attack-wall' | 'follow-hero'

export interface Drill {
  order: PracticeOrder
  name: string
  /** before the order: what is wrong, and what to do */
  ask: string
  /** while it is carried out */
  doing: string
  /** to somebody who gives another order now */
  not: string
}

export const DRILLS: readonly Drill[] = [
  {
    order: 'shield-march',
    name: 'Shield March',
    ask: 'A turret covers the road. Order a Shield March to get close.',
    doing: 'Shields up. They march slowly, and the shield takes the hits.',
    not: 'In the open the turret would break the squad. Shield March first.',
  },
  {
    order: 'focus-turrets',
    name: 'Focus Turrets',
    ask: 'You are close, but the turret still fires. Order Focus Turrets.',
    doing: 'Shields down. Everyone strikes the turret.',
    not: 'The turret would shoot them while they work. Focus Turrets first.',
  },
  {
    order: 'attack-wall',
    name: 'Attack Wall',
    ask: 'The turret is down. Order Attack Wall to break through.',
    doing: 'The squad breaks the wall.',
    not: 'The wall still stands. Attack Wall first.',
  },
  {
    order: 'follow-hero',
    name: 'Follow Hero',
    ask: 'The wall is open. Order Follow Hero and lead them in.',
    doing: 'The squad follows you in.',
    not: 'The way in is open. Follow Hero.',
  },
]

export const PRACTICE = {
  soldiers: 6,
  start: 5,
  /** where the shields stop, the wall, and the end of the way in */
  near: 31,
  wall: 38,
  inside: 45,
  /** seconds to raise and lower the shield */
  raise: 0.9,
  lower: 0.4,
  /** m/s behind the shield, and running in */
  march: 3.6,
  run: 6,
  /** seconds to break the turret and the wall */
  turret: 3,
  breach: 3.4,
  /** the turret's shots: one each (s), and seconds in the air */
  every: 1.1,
  flight: 0.55,
} as const

export interface Practice {
  /** which drill; `DRILLS.length` when all are done */
  at: number
  /** its order was given */
  going: boolean
  x: number
  /** 0..1 */
  shield: number
  turret: number
  wall: number
  /** the shot in the air: its share of the way, or -1 */
  shot: number
  /** seconds since the shield last took one, and how many it took */
  hitAgo: number
  hits: number
  wait: number
}

export function newPractice(): Practice {
  return { at: 0, going: false, x: PRACTICE.start, shield: 0, turret: 1, wall: 1, shot: -1, hitAgo: 99, hits: 0, wait: PRACTICE.every }
}

export const practiceWon = (s: Practice): boolean => s.at >= DRILLS.length

/** The line to show now; '' once it is won. */
export function practiceLine(s: Practice): string {
  const d = DRILLS[s.at]
  return d ? (s.going ? d.doing : d.ask) : ''
}

/** Give an order. Null if it was taken, else why not. */
export function giveOrder(s: Practice, order: PracticeOrder): string | null {
  const d = DRILLS[s.at]
  if (!d) return 'The base is yours.'
  if (s.going) return 'Let them finish this order.'
  if (d.order !== order) return d.not
  s.going = true
  return null
}

export function stepPractice(s: Practice, dt: number): void {
  if (!(dt > 0)) return
  const order = s.going ? DRILLS[s.at]?.order : undefined
  s.hitAgo += dt
  const up = s.at === 0 ? s.going : s.at === 1 && !s.going
  s.shield = up ? Math.min(1, s.shield + dt / PRACTICE.raise) : Math.max(0, s.shield - dt / PRACTICE.lower)

  // it fires only at the shield: up, whole, and not being struck itself
  if (s.shot >= 0) {
    s.shot += dt / PRACTICE.flight
    if (s.shot >= 1) {
      s.shot = -1
      if (s.shield > 0) {
        s.hits++
        s.hitAgo = 0
      }
    }
  } else if (up && s.shield >= 1) {
    s.wait -= dt
    if (s.wait <= 0) {
      s.wait = PRACTICE.every
      s.shot = 0
    }
  }

  let over = false
  if (order === 'shield-march') {
    if (s.shield >= 1) s.x = Math.min(PRACTICE.near, s.x + PRACTICE.march * dt)
    over = s.x >= PRACTICE.near
  } else if (order === 'focus-turrets') {
    s.turret = Math.max(0, s.turret - dt / PRACTICE.turret)
    over = s.turret <= 0
  } else if (order === 'attack-wall') {
    s.x = Math.min(PRACTICE.wall - 3, s.x + PRACTICE.run * dt)
    s.wall = Math.max(0, s.wall - dt / PRACTICE.breach)
    over = s.wall <= 0
  } else if (order === 'follow-hero') {
    s.x = Math.min(PRACTICE.inside, s.x + PRACTICE.run * dt)
    over = s.x >= PRACTICE.inside
  }
  if (over) {
    s.at++
    s.going = false
  }
}

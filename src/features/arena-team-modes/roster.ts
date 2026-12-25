// The fighters of a team duel: real ones of the running game, made through its hooks (`labRival` gives a whole captain with
// the game's own brain), then told which side's line they stand in.
//
// The hooks only hand out copies, and nothing in them sets a fighter's grade, place or strength. The list itself is read
// from the move kit's own host (`units`), caught the first time a match clears the kit, which is before anybody fights.
import { DUEL } from '../../game/duel.ts'
import type { ElementId } from '../../game/elements.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { RIVAL } from '../../game/rival.ts'
import type { FeatureContext } from '../types.ts'
import { NAMES, TEAM, hitScale, markOf, type TeamSize } from './rules.ts'

/** What is used here of a fighter (`interface Fighter` in game.ts). */
export interface Body {
  id: number
  faction: ElementId
  role: string
  hero?: string
  x: number
  z: number
  yaw: number
  drawYaw: number
  homeX: number
  homeZ: number
  hp: number
  maxHp: number
  damage: number
  alive: boolean
  deadT: number
  swing: number
  cooldown: number
  stunT: number
  kx: number
  kz: number
  mv: { y: number; grounded: boolean }
  figure?: { root: { visible: boolean } }
}

export interface Member { body: Body; name: string }
export interface Teams { mine: Member[]; theirs: Member[] }

interface DuelInfo { active: boolean; player?: { id: number }; foe?: { id: number } }

let units: (() => readonly Body[]) | null = null

/** Waits for the kit of the running game; what comes back stops waiting. */
export function watchKit(): () => void {
  const proto = KitRunner.prototype
  const own = proto.clear
  const caught = function (this: KitRunner): void {
    const host = (this as unknown as { host?: { units?: () => readonly Body[] } }).host
    if (typeof host?.units === 'function') units = () => host.units!()
    own.call(this)
  }
  proto.clear = caught
  return () => {
    // (somebody who wrapped it after us stays)
    if (proto.clear === caught) proto.clear = own
    units = null
  }
}

/** Off the field without a fall: no cry, no body, nobody's kill. */
function dismiss(b: Body): void {
  b.hp = 0
  b.alive = false
  b.deadT = 99
  b.x = b.z = 400
  if (b.figure) b.figure.root.visible = false
}

/** Turns the duel that has just been set up into `size` against `size`; null when it cannot be done (it stays a duel). */
export function makeTeams(ctx: FeatureContext, size: TeamSize, difficulty: string): Teams | null {
  const d = ctx.hook<DuelInfo>('duelInfo')
  if (!units || !d.active || !d.player || !d.foe) return null
  const find = (id: number | undefined): Body | undefined => units?.().find((f) => f.id === id)
  const me = find(d.player.id)
  const rival = find(d.foe.id)
  if (!me || !rival || me.faction === rival.faction) return null
  // The duel's own rounds end with the fall of either of its two. With a practice dummy about it has no rounds and no
  // clock (`duelStill`), also once the dummy is gone; and with its one foe gone the player's aim is free among all.
  const dummy = ctx.hook<{ id: number } | null>('spawnDummy', rival.faction, 'stand')
  const stand = find(dummy?.id)
  if (!stand) return null
  const call = (el: ElementId): Body | undefined => find(ctx.hook<{ id: number } | null>('labRival', el)?.id)
  const theirs = Array.from({ length: size }, () => call(rival.faction))
  const mine = Array.from({ length: size - 1 }, () => call(me.faction))
  // the game takes the last one called for the match's one rival (a boss bar, a line when it falls): that is nobody here
  const last = call(rival.faction)
  const all = [...theirs, ...mine]
  for (const b of [rival, stand, last]) if (b) dismiss(b)
  if (all.some((b) => !b)) {
    for (const b of all) if (b) dismiss(b)
    // (there is no way back to the duel's own rounds from here: the caller ends the match)
    throw new Error('not every fighter came')
  }
  const place = (b: Body, side: 'mine' | 'theirs', i: number): void => {
    const m = markOf(side, size, i, DUEL.start)
    b.x = b.homeX = m.x
    b.z = b.homeZ = m.z
    b.yaw = b.drawYaw = m.yaw
  }
  const enlist = (b: Body, side: 'mine' | 'theirs', i: number): void => {
    b.hp = b.maxHp = (b.maxHp / RIVAL.hpK) * TEAM.health[size]
    b.damage *= hitScale(side, size, difficulty) / RIVAL.damageK
    // a captain in all the game's rules (heavies, perils, guards, Balance), not one of a crowd ...
    b.hero = b.faction
    // ... who stays in the ring when hurt
    b.role = 'defend'
    // (they do not all open with the same blow at the same moment)
    b.cooldown = 0.4 + i * 0.35 + (side === 'mine' ? 0.2 : 0)
    place(b, side, i)
  }
  place(me, 'mine', 0)
  me.maxHp *= TEAM.health[size]
  me.hp = me.maxHp
  ;(theirs as Body[]).forEach((b, i) => enlist(b, 'theirs', i))
  ;(mine as Body[]).forEach((b, i) => enlist(b, 'mine', i + 1))
  const named = (b: Body, i: number): Member => ({ body: b, name: NAMES[b.faction][i] })
  return { mine: [{ body: me, name: 'You' }, ...(mine as Body[]).map(named)], theirs: (theirs as Body[]).map(named) }
}

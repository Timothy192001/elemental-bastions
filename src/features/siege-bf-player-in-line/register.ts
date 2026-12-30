// The hero fights in the line: in the player's attack on a base (War Gate, Attack), the soldiers near the hero form up beside
// and behind them, keep level as they advance, brace when they hold, cheer and surge when they beat an enemy elemental
// fighter, and cover their flanks; a hero who runs out ahead draws the enemy and their own soldiers come running.
// No button, nothing on the page; the hero's own movement and blows are untouched. README.md.
import { Stage3, joinSieges, type Figure, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch as Match } from '../../bases/integration/stage3/match.ts'
import type { Steering } from '../../bases/siege/squads/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Line, type CadreLike } from './line.ts'

/** A sibling of this redesign, found by its folder when it is there (it may not be merged yet). */
const siblings: Record<string, { cadreNow?: () => CadreLike | null }> = import.meta.env
  ? import.meta.glob(['../siege-bf-enemy-elemental-fighters/register.ts'], { eager: true })
  : {}
const cadre = (): CadreLike | null => {
  try {
    return siblings['../siege-bf-enemy-elemental-fighters/register.ts']?.cadreNow?.() ?? null
  } catch {
    return null
  }
}

/** What is read of a stage (private there). */
interface Stage {
  match: SiegeMatch
  h: { announce(text: string): void; reduceMotion(): boolean }
  figure(f: Figure, dt: number): void
}
type Champion = SiegeMatch['champions'][number]
interface Follows { follow(c: Champion): { x: number; z: number } | null }

interface Joined { line: Line; undo: () => void }
const lines = new Map<SiegeMatch, Joined>()

/** For the checks: the line of a siege being fought. */
export function lineOf(m: SiegeMatch | null | undefined): Line | null {
  return (m && lines.get(m)?.line) || null
}

function leave(m: SiegeMatch): void {
  const j = lines.get(m)
  if (!j) return
  lines.delete(m)
  j.undo()
}

/** Leans the match's own steering on the line, for this match only. */
function lean(m: SiegeMatch, line: Line): () => void {
  const st = m.army.steering as { steer: Steering['steer'] }
  const own = st.steer
  const mine: Steering['steer'] = function (this: unknown, mv, dt, out) {
    line.adjust(mv, (mv as unknown as { id: number }).id)
    own.call(this, mv, dt, out)
  }
  st.steer = mine
  return () => {
    if (st.steer === mine) st.steer = own
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-player-in-line',
  label: 'The hero fights in the line',
  modes: ['siege'],
  mount(ctx) {
    const done = joinSieges((m) => {
      leave(m)
      if (m.o.player !== 'attacker' || ctx.mode !== 'siege') return null
      const line = new Line(m, { cadre })
      lines.set(m, { line, undo: lean(m, line) })
      return line
    })

    const proto = Stage3.prototype as unknown as Stage & Pick<Stage3, 'init' | 'draw' | 'dispose' | 'strike'>
    const { init, draw, dispose, strike } = proto
    const match = Match.prototype as unknown as Follows
    const follow = match.follow

    const start = (proto.init = function (this: Stage) {
      init.call(this as never)
      const line = lineOf(this.match)
      if (!line) return
      const h = this.h
      line.say = (text) => h.announce(text)
      line.calm = () => h.reduceMotion()
    })
    const hit = (proto.strike = function (this: Stage, t, damage, knock, x, z, stun) {
      const ok = strike.call(this as never, t, damage, knock, x, z, stun)
      if (ok) lineOf(this.match)?.struck(typeof t === 'number' ? t : t.id)
      return ok
    })
    const chase = (match.follow = function (this: SiegeMatch, c) {
      const line = lineOf(this)
      return line?.champion(c) ? line.chase : follow.call(this, c)
    })

    // The figure is wrapped at the first picture, once every feature has wrapped it: outside them all, so that what is
    // asked of `siege-ranks-at-ease` (a cheer, the guard) is what it sees.
    let own: Stage['figure'] | null = null
    const looks = function (this: Stage, f: Figure, dt: number): void {
      const line = lineOf(this.match)
      const look = line ? line.look(f) : 0
      if (look === 1) {
        // (ranks-at-ease cheers with an army whose wall has fallen: for this one soldier, it has)
        const m = this.match
        const was = m.phase
        m.phase = 'breach_transition'
        try {
          own!.call(this, f, dt)
        } finally {
          m.phase = was
        }
      } else if (look === 2 && f.hitT > 2) {
        // (struck a moment ago keeps the guard up: braced, nobody stands easy)
        const t = f.hitT
        f.hitT = 2
        own!.call(this, f, dt)
        f.hitT = t
      } else own!.call(this, f, dt)
    }
    const picture = (proto.draw = function (this: Stage, dt, camera, playing, shadow) {
      if (!own && lineOf(this.match)) {
        own = proto.figure
        proto.figure = looks
      }
      draw.call(this as never, dt, camera, playing, shadow)
    })
    const end = (proto.dispose = function (this: Stage) {
      leave(this.match)
      dispose.call(this as never)
    })

    return () => {
      done()
      if (proto.init === start) proto.init = init
      if (proto.strike === hit) proto.strike = strike
      if (proto.draw === picture) proto.draw = draw
      if (proto.dispose === end) proto.dispose = dispose
      if (match.follow === chase) match.follow = follow
      if (own && proto.figure === looks) proto.figure = own
      own = null
      for (const m of [...lines.keys()]) leave(m)
    }
  },
}

export default plugin

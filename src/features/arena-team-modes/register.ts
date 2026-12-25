// Team sizes for the Arena and the Duel: 1v1, 2v2, 3v3. See README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Doors } from './doors.ts'
import { TeamFight } from './fight.ts'
import { watchKit } from './roster.ts'
import { addStyles } from './styles.ts'

let doors: Doors | null = null
let fight: TeamFight | null = null
/** the player's fighter of the last match looked at: each match makes a new one */
let seen: number | undefined

const playerOf = (ctx: FeatureContext): number | undefined => ctx.hook<{ player?: { id: number } }>('duelInfo').player?.id

function end(): void {
  fight?.dispose()
  fight = null
}

function begin(ctx: FeatureContext, d: Doors): void {
  try {
    fight = TeamFight.begin(ctx, d.size)
  } catch (e) {
    // half a team is no match: back out, and the arena is a plain duel again
    console.error('arena-team-modes: the teams could not be made', e)
    d.size = 1
    ctx.hook('pauseAction', 'quit')
  }
}

const plugin: FeaturePlugin & { readonly fight: TeamFight | null; readonly doors: Doors | null } = {
  id: 'arena-team-modes',
  label: 'Arena team modes',

  mount(ctx) {
    const css = addStyles()
    const unwatch = watchKit()
    doors = new Doors(ctx)
    return () => {
      end()
      doors?.dispose()
      doors = null
      seen = undefined
      unwatch()
      css.remove()
    }
  },

  update(ctx, dt) {
    if (!doors) return
    const live = ctx.mode === 'duel' && (ctx.phase === 'intro' || ctx.phase === 'play')
    if (!live) {
      end()
      if (doors.waiting) doors.pending = false
      // back at the menu the size is forgotten: a duel from anywhere but a door is the plain one. (A rematch comes from
      // the end screen, and has the same size again.)
      if (ctx.phase === 'menu' && !doors.pending) doors.size = 1
      return
    }
    if (doors.size === 1) {
      end()
      doors.pending = false
      return
    }
    const id = playerOf(ctx)
    if (fight && !fight.update(dt, id)) end()
    if (id !== undefined && id !== seen && !fight) {
      seen = id
      doors.pending = false
      begin(ctx, doors)
    }
  },

  /** For checks. */
  get fight() {
    return fight
  },
  get doors() {
    return doors
  },
}

export default plugin

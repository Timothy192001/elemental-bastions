// War drums for a siege, a breath of each element behind its moves and a street that is lived in: all of it made in code
// while it plays. See README.md.
import { THEME } from '../../audio/soundtrack.ts'
import { AudioBus } from '../../game/audio.ts'
import { MotionStage } from '../../game/motion-stage.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { DrumEngine } from './engine.ts'
import type { Body } from './listen.ts'
import { Soundscape, type Game } from './runtime.ts'

let on: Soundscape | null = null

/** What a hook works with, for as long as it is asked: `proto[name]` is called while it answers, on `self` with `args`. */
function overhear<T extends object, K extends keyof T>(ctx: FeatureContext, hook: string, proto: T, name: K, heard: (self: T, args: readonly unknown[]) => void): void {
  const own = proto[name] as unknown as (...args: unknown[]) => unknown
  proto[name] = function (this: T, ...args: unknown[]) {
    heard(this, args)
    return own.apply(this, args)
  } as unknown as T[K]
  try {
    ctx.hook(hook)
  } finally {
    proto[name] = own as unknown as T[K]
  }
}

function gameOf(ctx: FeatureContext, bus: AudioBus): Game {
  const { soundtrack } = bus
  const both: { me: Body | null; foe: Body | null } = { me: null, foe: null }
  const music = {
    get ready() {
      return soundtrack.ready
    },
    get alone() {
      return (bus.getContext()?.currentTime ?? 0) >= soundtrack['led'] + THEME.wait
    },
    get step() {
      return soundtrack['n']
    },
  }
  return {
    get muted() {
      return bus.muted
    },
    tally: bus.tally,
    music,
    bodies() {
      both.me = both.foe = null
      overhear(ctx, 'motionInfo', MotionStage.prototype, 'info', (_s, [list]) => {
        for (const { name, cap } of list as { name: string; cap: Body | null }[]) both[name === 'me' ? 'me' : 'foe'] = cap
      })
      return both
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'soundscape-wardrums',
  label: 'War drums and soundscape',

  mount(ctx) {
    let bus: AudioBus | null = null
    overhear(ctx, 'audioDebug', AudioBus.prototype, 'getMixer', (self) => void (bus = self))
    if (!bus) return
    const engine = new DrumEngine(bus)
    const mine = (on = new Soundscape(ctx, engine, getSettings, gameOf(ctx, bus)))
    return () => {
      engine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange() {
    on?.onModeChange()
  },
}

/** What it is doing (for checks). */
export const soundscapeInfo = () => on?.info() ?? null

export default plugin

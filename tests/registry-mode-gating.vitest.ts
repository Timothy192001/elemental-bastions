// A feature's `update` runs only in the modes it is for (`modesOf` in src/features/registry.ts), and none is held back in a
// mode it has work in: a name such as `duel-practice-dummy` (it stands in the city) or `city-stations` (it watches every
// match) says less than the feature does.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FeatureRegistry, modesOf } from '../src/features/registry.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { MODES } from '../src/game/modes.ts'

const EVERY = ['menu', 'city', 'visit', 'base', ...Object.keys(MODES)]
const real = import.meta.glob<{ default: FeaturePlugin }>('../src/features/*/register.ts', { eager: true })
const plugins = Object.values(real).map((m) => m.default)
const sources = import.meta.glob<string>('../src/features/*/register.ts', { eager: true, query: '?raw', import: 'default' })

/** Features of these ids in one registry, what they were told, and the mode they are in. */
function stage(...made: (Partial<FeaturePlugin> & { id: string })[]) {
  const said: string[] = []
  const ctx = { mode: 'menu' }
  const all = made.map((p): FeaturePlugin => ({
    label: p.id,
    mount: () => () => void said.push(`${p.id} gone`),
    update: (_c, dt) => void said.push(`${p.id} ${dt}`),
    onModeChange: (_c, mode) => void said.push(`${p.id} > ${mode}`),
    ...p,
  }))
  const reg = new FeatureRegistry(Object.fromEntries(all.map((p) => [`./${p.id}/register.ts`, { default: p }])))
  reg.mount(ctx as FeatureContext)
  /** what is said while `what` happens */
  const hear = (what: () => void): string[] => {
    said.length = 0
    what()
    return [...said]
  }
  return {
    reg, hear,
    frame: () => hear(() => reg.update(0.01)),
    /** The frame of the change. */
    go: (mode: string) => hear(() => { ctx.mode = mode; reg.update(0.01) }),
  }
}

afterEach(() => vi.restoreAllMocks())

describe('the registry', () => {
  it('runs update only in a feature\'s modes', () => {
    const s = stage({ id: 'city-x' }, { id: 'duel-x' }, { id: 'rain-bell' }, { id: 'siege-x' })
    const ticks = (mode: string): string[] => {
      s.go(mode)
      return s.frame()
    }
    expect(s.frame()).toEqual(['rain-bell 0.01'])
    expect(ticks('duel')).toEqual(['duel-x 0.01', 'rain-bell 0.01'])
    expect(ticks('siege')).toEqual(['rain-bell 0.01', 'siege-x 0.01'])
    // (the raid on the walls is fought in the city)
    expect(ticks('city')).toEqual(['city-x 0.01', 'rain-bell 0.01', 'siege-x 0.01'])
    expect(ticks('conquest')).toEqual(['rain-bell 0.01'])
  })

  it('takes a feature\'s own modes before the rule for its name', () => {
    const s = stage({ id: 'city-x', modes: ['duel'] }, { id: 'rain-bell', modes: ['stand'] })
    s.go('city')
    expect(s.frame()).toEqual([])
    s.go('duel')
    expect(s.frame()).toEqual(['city-x 0.01'])
    s.go('stand')
    expect(s.frame()).toEqual(['rain-bell 0.01'])
  })

  it('tells every feature of every change, once, before a last update', () => {
    const s = stage({ id: 'city-x' }, { id: 'duel-x' })
    const both = (mode: string): string[] => [`city-x > ${mode}`, `duel-x > ${mode}`, 'city-x 0.01', 'duel-x 0.01']
    for (const mode of ['city', 'duel', 'menu', 'siege']) {
      expect(s.go(mode)).toEqual(both(mode))
      expect(s.frame().join()).not.toContain('>')
    }
  })

  it('switches off one that throws, in its mode or as it leaves, and goes on', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = stage({ id: 'city-bad', update() { throw new Error('no') } }, { id: 'city-x' }, { id: 'duel-bad', onModeChange(_c, m) { if (m === 'city') throw new Error('no') } })
    expect(s.reg.running).toContain('city-bad') // (not in its mode yet)
    expect(s.go('city')).toEqual(['city-bad > city', 'city-x > city', 'duel-bad gone', 'city-bad gone', 'city-x 0.01'])
    expect(s.frame()).toEqual(['city-x 0.01'])
    s.go('duel')
    expect(s.frame()).toEqual([])
    expect(s.reg.running).toEqual(['city-x'])
    expect(error).toHaveBeenCalledTimes(2)
  })

  it('runs nothing after dispose, and starts afresh', () => {
    const s = stage({ id: 'city-x' })
    s.go('city')
    s.reg.dispose()
    expect(s.frame()).toEqual([])
    s.reg.mount({ mode: 'city' } as FeatureContext)
    expect(s.frame()).toEqual(['city-x 0.01'])
  })
})

describe('the features there are', () => {
  const inMode = (id: string, mode: string): boolean => {
    const plugin = plugins.find((p) => p.id === id)
    expect(plugin, `no feature ${id}`).toBeDefined()
    return modesOf(plugin!)?.includes(mode) ?? true
  }

  it.each([
    ['duel-practice-dummy', ['city']],
    ['duel-arena-modifiers', ['menu', 'duel', 'trial', 'trial2']],
    ['duel-balance-win-loss', ['duel', 'trial', 'trial2']],
    ['arena-coliseum-v2', ['duel']],
    ['arena-rematch-flow', ['city', 'base', 'duel']],
    ['arena-team-modes', ['menu', 'city', 'base', 'duel']],
    ['arena-tournament-ladder', ['city', 'base', 'duel']],
    ['city-festival-events', EVERY],
    ['city-skyline-vistas', EVERY],
    ['city-stations', EVERY],
    ['city-npc-crowds', ['city', 'visit']],
    ['blacksmith-forging', ['city', 'base']],
    ['marketplace-stalls', ['city']],
    ['training-yard-drills', ['city']],
    ['open-starter-courtyard', ['city']],
    ['defend-cannons', ['city', 'base']],
    ['defend-wall-archers', ['city', 'base']],
    ['gate-defense-traps', ['city', 'base']],
    ['wall-cannon-upgrades', ['city']],
    ['war-gate-rally-horn', ['siege', 'city', 'base']],
    ['war-gate-tactics', ['city', 'base']],
    ['army-morale-waves', ['siege', 'city', 'base']],
    ['squad-formations', ['siege', 'city', 'base']],
    ['siege-champions', ['siege']],
    ['siege-campaign-progress', ['siege', 'city', 'base']],
    ['siege-loot-relics', ['siege', 'city', 'base']],
  ])('%s runs where it has work', (id, modes) => {
    for (const mode of modes) expect(inMode(id, mode), `${id} in ${mode}`).toBe(true)
  })

  it('name only modes there are', () => {
    for (const p of plugins) for (const mode of modesOf(p) ?? []) expect(EVERY, p.id).toContain(mode)
  })

  // (a feature that asks `mode === 'x'` means to do something there)
  it('are not held back in a mode their own register.ts asks for', () => {
    const muted = Object.entries(sources).flatMap(([path, text]) => {
      const modes = modesOf(real[path].default)
      // (`duel-arena-modifiers` asks in `onModeChange`, which is never held back)
      if (!modes || !real[path].default.update || real[path].default.id === 'duel-arena-modifiers') return []
      return [...text.matchAll(/\bmode === '([a-z0-9]+)'/g)].filter((m) => !modes.includes(m[1])).map((m) => `${real[path].default.id}: ${m[1]}`)
    })
    expect(muted).toEqual([])
  })

  it('leave the frame to those that have work in it', () => {
    const ticking = (mode: string): number => plugins.filter((p) => p.update && (modesOf(p)?.includes(mode) ?? true)).length
    const all = plugins.filter((p) => p.update).length
    for (const mode of EVERY) expect(ticking(mode), mode).toBeLessThan(all)
    console.log(`features with an update: ${all}; run in ${EVERY.map((m) => `${m} ${ticking(m)}`).join(', ')}`)
  })
})

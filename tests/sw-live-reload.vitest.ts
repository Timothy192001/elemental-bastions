// A page that is open while a new build ships, and a phone that takes the game's picture: loaded anew once where nothing is
// lost by it, never in a fight, never round and round. In the built game: src/features/loop-qa-polish/lab/live.cjs.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// ---- a small page -------------------------------------------------------------------------------------------------------

type Heard = (e: { target?: unknown }) => void
class Target {
  private readonly on = new Map<string, Set<Heard>>()
  addEventListener(type: string, fn: Heard): void {
    this.on.set(type, (this.on.get(type) ?? new Set()).add(fn))
  }
  removeEventListener(type: string, fn: Heard): void {
    this.on.get(type)?.delete(fn)
  }
  fire(type: string, target: unknown = this): void {
    for (const fn of [...(this.on.get(type) ?? [])]) fn({ target })
  }
  get listeners(): number {
    return [...this.on.values()].reduce((n, s) => n + s.size, 0)
  }
}
class El {
  constructor(readonly inside = '') {}
  textContent = ''
  closest(s: string): El | null {
    return s === this.inside ? this : null
  }
}
/** An open dialog, by its class. */
const dialog = (cls: string, seen = true) => ({ matches: (s: string) => s.split(',').includes(cls), getClientRects: () => ({ length: seen ? 1 : 0 }) })

const tab = new Map<string, string>()
const store = { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v) }
const reload = vi.fn()
const pauseLine = new El()
const win = Object.assign(new Target(), { sessionStorage: store as typeof store | null })
const doc = Object.assign(new Target(), {
  hidden: false, dialogs: [] as ReturnType<typeof dialog>[], setup: false,
  querySelector: (s: string) => (s === '#menu.ebq-open' && doc.setup ? {} : null),
  querySelectorAll: (s: string) => (s === '[aria-modal="true"]' ? doc.dialogs : []),
  getElementById: (id: string) => (id === 'ebf-pause-line' ? pauseLine : null),
})
const sw = Object.assign(new Target(), { controller: null as object | null })
const nav = { onLine: true, serviceWorker: sw }
vi.stubGlobal('window', win)
vi.stubGlobal('document', doc)
vi.stubGlobal('navigator', nav)
vi.stubGlobal('location', { reload, search: '', href: 'http://localhost/' })
vi.stubGlobal('Element', El)
vi.stubGlobal('HTMLElement', El)
vi.stubGlobal('localStorage', { ...store, removeItem: (k: string) => void tab.delete(k) })

const { LIVE, LiveUpdate, claim, liveUpdate, watchBuild } = await import('../src/live-update.ts')
const { PICTURE, Picture } = await import('../src/features/loop-qa-polish/picture.ts')
const { default: loop } = await import('../src/features/loop-qa-polish/register.ts')
const { checkShadersWhileThere, steadyRenderer } = await import('../src/game/steady-renderer.ts')
const { FeatureRegistry } = await import('../src/features/registry.ts')

const DT = 1 / 60
let clock = 1_800_000_000_000
const MIN = 60_000

beforeEach(() => {
  tab.clear()
  reload.mockReset()
  Object.assign(doc, { hidden: false, dialogs: [], setup: false })
  Object.assign(nav, { onLine: true })
  Object.assign(sw, { controller: {} })
  win.sessionStorage = store
  pauseLine.textContent = ''
  clock += 24 * 60 * MIN
})

/** One opening of the page, with the game's screens on it. `store`: the tab's memory, which outlives a reload. */
function open(o: { store?: typeof store | null } = {}) {
  const at = { phase: 'menu', mode: 'menu', launching: false, clear: true }
  const again = vi.fn()
  const live = new LiveUpdate({ now: () => clock, store: () => (o.store === undefined ? store : o.store), clear: () => at.clear, reload: again })
  const off = watchBuild(live)
  return {
    at, live, again, off,
    /** the loading screen lifts */
    up: () => live.watch(() => at.phase === 'menu' && at.mode === 'menu' && !at.launching),
    run(seconds: number) {
      for (let t = 0; t < seconds; t += DT) live.step(DT)
    },
    show: (phase: string, mode: string) => Object.assign(at, { phase, mode }),
  }
}

// ---- a new build --------------------------------------------------------------------------------------------------------

describe('a new build takes over behind an open page', () => {
  it('is loaded at once behind the loading screen, and from the main menu', () => {
    const boot = open()
    sw.fire('controllerchange')
    expect(boot.again).toHaveBeenCalledTimes(1)
    boot.off()
    tab.clear()
    const menu = open()
    menu.up()
    sw.fire('controllerchange')
    menu.run(1)
    expect(menu.again).toHaveBeenCalledTimes(1)
    menu.off()
  })

  it('is no reason on a first visit, whose worker is of the same build; the next one is', () => {
    sw.controller = null
    const p = open()
    p.up()
    sw.controller = {}
    sw.fire('controllerchange')
    p.run(5)
    expect(p.again).not.toHaveBeenCalled()
    sw.fire('controllerchange')
    p.run(5)
    expect(p.again).toHaveBeenCalledTimes(1)
    p.off()
  })

  it.each([
    ['Duel', 'play', 'duel'], ['Practice', 'play', 'trial2'], ['Attack and Defend', 'play', 'siege'], ['the fly-in', 'intro', 'duel'],
    ['the last blow', 'ending', 'duel'], ['the result', 'ended', 'siege'], ['the base, where the walls are defended', 'menu', 'city'],
    ['a building\u2019s screen', 'menu', 'base'], ['a visit', 'menu', 'visit'],
  ])('waits through %s, however long, and comes with the main menu', (_, phase, mode) => {
    const p = open()
    p.up()
    p.show(phase, mode)
    sw.fire('controllerchange')
    p.run(30)
    expect(p.again).not.toHaveBeenCalled()
    expect(p.live.waiting).toBe(true)
    p.show('menu', 'menu')
    p.run(1)
    expect(p.again).toHaveBeenCalledTimes(1)
    p.off()
  })

  it('does not stop on a menu that is only passed through, nor while a match is loading', () => {
    const p = open()
    p.up()
    p.show('play', 'duel')
    sw.fire('controllerchange')
    for (let i = 0; i < 20; i++) {
      p.show('menu', 'menu')
      p.run(LIVE.settle / 2)
      p.show('menu', 'base')
      p.run(0.1)
    }
    p.show('menu', 'menu')
    p.at.launching = true
    p.run(20)
    expect(p.again).not.toHaveBeenCalled()
    p.off()
  })

  it('is told once, however many times it is heard', () => {
    const p = open()
    p.up()
    for (let i = 0; i < 5; i++) sw.fire('controllerchange')
    win.fire('vite:preloadError')
    p.run(5)
    sw.fire('controllerchange')
    p.run(5)
    expect(p.again).toHaveBeenCalledTimes(1)
    p.off()
    expect(sw.listeners + win.listeners + doc.listeners).toBe(0)
  })

  it('leaves the page alone once nobody can say what is on the screen', () => {
    const p = open()
    p.live.watch(null)
    sw.fire('controllerchange')
    doc.fire('visibilitychange')
    p.run(10)
    expect(p.again).not.toHaveBeenCalled()
    p.off()
  })

  it('does without service workers', () => {
    const { serviceWorker, ...rest } = nav
    vi.stubGlobal('navigator', rest)
    expect(() => open().off()).not.toThrow()
    vi.stubGlobal('navigator', nav)
    expect(serviceWorker).toBe(sw)
  })
})

// ---- the guard ----------------------------------------------------------------------------------------------------------

describe('never round and round', () => {
  it('a page that asks at every opening is loaded anew once', () => {
    let reloads = 0
    // each opening finds the same part missing, and hears of a new worker as well; ten hours of it, the page left standing
    for (let opening = 0; opening < 50; opening++) {
      const p = open()
      win.fire('vite:preloadError')
      p.up()
      sw.fire('controllerchange')
      p.run(5)
      clock += 5000
      p.off()
      if (!p.again.mock.calls.length) {
        // turned down: and it stays turned down, for the page does not ask by itself
        clock += 10 * 60 * MIN
        p.run(60)
        expect(p.again).not.toHaveBeenCalled()
        expect(p.live.waiting).toBe(false)
        break
      }
      reloads++
    }
    expect(reloads).toBe(1)
  })

  it('at most three times an hour, a minute apart', () => {
    let given = 0
    for (let s = 0; s < 3600; s++) if (claim(store, clock + s * 1000)) given++
    expect(given).toBe(LIVE.most)
    expect(claim(store, clock + LIVE.cooldown + LIVE.span)).toBe(true)
  })

  it('not at all when that cannot be remembered', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') } }
    const deaf = { getItem: () => null, setItem: () => {} }
    expect([claim(null, clock), claim(full, clock), claim(deaf, clock)]).toEqual([false, false, false])
    const p = open({ store: null })
    sw.fire('controllerchange')
    expect(p.again).not.toHaveBeenCalled()
    p.off()
  })

  it('a clock that was put back does not open it, and nonsense in the store does not break it', () => {
    expect(claim(store, clock)).toBe(true)
    expect(claim(store, clock - 48 * 60 * MIN)).toBe(false)
    for (const junk of ['{', 'null', '{"a":1}', '["x",null]']) {
      tab.set(LIVE.key, junk)
      expect(claim(store, clock)).toBe(true)
      expect(claim(store, clock + 1000)).toBe(false)
    }
  })
})

// ---- a part that is gone ------------------------------------------------------------------------------------------------

describe('a part of the old build is no longer there', () => {
  it('waits for the fight to end, like a new build', () => {
    const p = open()
    p.up()
    p.show('play', 'siege')
    win.fire('vite:preloadError')
    p.run(20)
    expect(p.again).not.toHaveBeenCalled()
    p.show('menu', 'menu')
    p.run(1)
    expect(p.again).toHaveBeenCalledTimes(1)
    p.off()
  })

  it('without a network it is no sign of a new build', () => {
    nav.onLine = false
    const p = open()
    win.fire('vite:preloadError')
    nav.onLine = true
    win.fire('online')
    expect(p.again).not.toHaveBeenCalled()
    p.off()
  })

  it('is listened for before the first part is asked for', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(main.indexOf('watchBuild(liveUpdate)')).toBeGreaterThan(0)
    expect(main.indexOf('watchBuild(liveUpdate)')).toBeLessThan(main.search(/\bimport\(/))
  })
})

// ---- the picture --------------------------------------------------------------------------------------------------------

describe('the field\u2019s picture', () => {
  const make = () => {
    const hands = { pause: vi.fn(), relight: vi.fn(), gone: vi.fn() }
    const p = new Picture(hands)
    const run = (seconds: number, f: Partial<Parameters<typeof p.step>[0]> = {}): void => {
      for (let t = 0; t < seconds; t += DT) p.step({ hidden: false, phase: 'play', mode: 'duel', paused: false, ...f }, DT)
    }
    return { hands, p, run }
  }

  it('given back: the light is painted again, once', () => {
    const { hands, p, run } = make()
    run(5)
    p.lost()
    p.back()
    run(5)
    expect(hands.relight).toHaveBeenCalledTimes(1)
    expect(hands.gone).not.toHaveBeenCalled()
  })

  it('not under the base, which has a light of its own: when the field is next seen', () => {
    const { hands, p, run } = make()
    p.lost()
    p.back()
    run(5, { phase: 'menu', mode: 'city' })
    run(5, { phase: 'menu', mode: 'visit' })
    expect(hands.relight).not.toHaveBeenCalled()
    run(1)
    expect(hands.relight).toHaveBeenCalledTimes(1)
  })

  it('a fight does not go on unseen', () => {
    const { hands, p, run } = make()
    p.lost()
    run(1, { paused: true })
    expect(hands.pause).not.toHaveBeenCalled()
    run(DT)
    expect(hands.pause).toHaveBeenCalled()
  })

  it('a locked phone may take its time; only what stays black on the screen is gone, and may still come back', () => {
    const { hands, p, run } = make()
    p.lost()
    run(600, { hidden: true })
    run(PICTURE.patience - 1, { paused: true })
    expect(hands.gone).not.toHaveBeenCalled()
    run(60, { paused: true })
    expect(hands.gone.mock.calls).toEqual([[true]])
    // Resume: held again, and told again
    p.step({ hidden: false, phase: 'play', mode: 'duel', paused: false }, DT)
    expect(hands.pause).toHaveBeenCalledTimes(1)
    expect(hands.gone.mock.calls).toEqual([[true], [true]])
    p.back()
    run(1)
    expect(hands.gone.mock.calls).toEqual([[true], [true], [false]])
    expect(hands.relight).toHaveBeenCalledTimes(1)
  })
})

it('shader logs are not read from a picture that is gone, though three.js has not been told yet', () => {
  let lost = false
  const renderer = { debug: { checkShaderErrors: true }, getContext: () => ({ isContextLost: () => lost }) }
  checkShadersWhileThere(renderer as unknown as Parameters<typeof checkShadersWhileThere>[0])
  expect(renderer.debug.checkShaderErrors).toBe(true)
  lost = true
  expect(renderer.debug.checkShaderErrors).toBe(false)
  lost = false
  expect(renderer.debug.checkShaderErrors).toBe(true)
  renderer.debug.checkShaderErrors = false
  expect(renderer.debug.checkShaderErrors).toBe(false)
})

it('a screen that is closed, or loses its picture, while its shaders are made ready: nothing throws, nobody waits for ever', async () => {
  let lost = false
  const programs = new Map<string, { currentProgram?: { isReady(): boolean } }>()
  const renderer = {
    debug: { checkShaderErrors: true }, getContext: () => ({ isContextLost: () => lost }),
    compile: () => new Set(programs.keys()), properties: { get: (m: string) => programs.get(m) ?? {} },
    compileAsync: null as unknown as () => Promise<unknown>,
  }
  steadyRenderer(renderer as unknown as Parameters<typeof steadyRenderer>[0])
  const slow = { currentProgram: { isReady: () => false } }
  const nap = (): Promise<void> => new Promise((r) => setTimeout(r, 30))
  const waits = async (end: () => void): Promise<void> => {
    let over = false
    programs.set('robe', slow).set('stone', { currentProgram: { isReady: () => true } })
    const p = renderer.compileAsync().then(() => (over = true))
    await nap()
    expect(over).toBe(false)
    end()
    await p
  }
  await waits(() => programs.clear())
  await waits(() => (lost = true))
})

describe('the plugin that joins them', () => {
  const canvas = new El()
  const game = { phase: 'menu', mode: 'menu', paused: false, launching: false, raid: null as object | null, time: 'dusk', relit: 0 }
  const hooks: Record<string, (v?: unknown) => unknown> = {
    loadInfo: () => ({ launching: game.launching }),
    cityRaid: () => game.raid,
    pause: () => void (game.paused = true),
    timeOfDay: (v) => (v !== undefined && game.relit++, game.time),
  }
  const ctx = {
    scene: {}, camera: {}, renderer: { domElement: canvas }, hud: {}, element: 'earth', player: () => null,
    get phase() { return game.phase }, get mode() { return game.mode }, get paused() { return game.paused },
    hook: (name: string, v?: unknown) => hooks[name](v),
  } as unknown as Parameters<InstanceType<typeof FeatureRegistry>['mount']>[0]
  const reg = new FeatureRegistry({ './loop-qa-polish/register.ts': { default: loop } })
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) reg.update(DT)
  }

  beforeEach(() => {
    reg.dispose()
    liveUpdate.drop('picture')
    Object.assign(game, { phase: 'menu', mode: 'menu', paused: false, launching: false, raid: null, relit: 0 })
    reg.mount(ctx)
    return () => reg.dispose()
  })

  // (the page's own `liveUpdate` is loaded anew once in its life, so it is asked for that once only: the last test here)
  it('a match: held, lit again when the picture is back, no reload', () => {
    Object.assign(game, { phase: 'play', mode: 'duel' })
    run(1)
    win.fire('webglcontextlost', canvas)
    run(2)
    expect(game.paused).toBe(true)
    win.fire('webglcontextrestored', canvas)
    run(2)
    expect(game.relit).toBe(1)
    expect(liveUpdate.waiting).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('a hook that fails costs the light, not the feature', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const was = hooks.timeOfDay
    hooks.timeOfDay = () => { throw new Error('no picture') }
    win.fire('webglcontextlost', canvas)
    win.fire('webglcontextrestored', canvas)
    run(1)
    hooks.timeOfDay = was
    expect(warn).toHaveBeenCalled()
    expect(reg.running).toEqual(['loop-qa-polish'])
    warn.mockRestore()
  })

  it('another canvas\u2019s picture is none of its business', () => {
    win.fire('webglcontextlost', new El())
    run(20)
    expect(liveUpdate.waiting).toBe(false)
  })

  it('an online duel lies over a game that says "menu": the page waits, as it does for a form that is being filled in', () => {
    doc.dialogs = [dialog('.ebi')]
    liveUpdate.ask('update')
    run(30)
    doc.dialogs = []
    doc.setup = true
    run(30)
    doc.setup = false
    doc.hidden = true
    run(30)
    doc.hidden = false
    nav.onLine = false
    run(30)
    expect(reload).not.toHaveBeenCalled()
    expect(liveUpdate.waiting).toBe(true)
    liveUpdate.drop('update')
  })

  it('gone for good: told on the pause menu, never in the fight or a raid; then the page starts afresh, once', () => {
    Object.assign(game, { phase: 'play', mode: 'siege' })
    win.fire('webglcontextlost', canvas)
    run(60)
    expect(pauseLine.textContent).toMatch(/taken the picture/)
    expect(reload).not.toHaveBeenCalled()
    // back in the base: on its walls a raid goes on, with a picture of its own
    Object.assign(game, { phase: 'menu', mode: 'city', raid: {} })
    doc.dialogs = [dialog('.ebct-root')]
    run(30)
    expect(reload).not.toHaveBeenCalled()
    game.raid = null
    run(1)
    expect(reload).toHaveBeenCalledTimes(1)
    run(60)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

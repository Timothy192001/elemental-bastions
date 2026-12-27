// The fortification rings in the Build panel (src/features/ov73-city-tier-ring-presets): what each preset is, and one press
// after another on a real base. The page has no DOM here: the panel is a stand-in, and the real one is tried in the built
// game by the feature's lab/check.cjs.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error a plain script
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { BuildHud } from '../src/bases/integration/city-details/build-hud.ts'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import { plots, readSettlement, spawn, structures, type Settlement } from '../src/bases/integration/city-details/construction.ts'
import plugin, { ROW } from '../src/features/ov73-city-tier-ring-presets/register.ts'
import { GAP, PRESETS, layoutOf, same, wish, wordsOf, type RingId } from '../src/features/ov73-city-tier-ring-presets/rules.ts'
import { FeatureRegistry } from '../src/features/registry.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/ov73-city-tier-ring-presets'
const empty = (): Settlement => plots.map(() => null)

describe('the presets', () => {
  it('are three, each a ring more and a level higher than the last', () => {
    expect(PRESETS.map((p) => p.name)).toEqual(['Inner Keep', 'Bastion Ring', 'Outer Citadel'])
    PRESETS.forEach((p, n) => {
      const all = layoutOf(p)
      expect(all).toHaveLength(plots.length)
      const built = all.flatMap((b, i) => (b ? [i] : []))
      expect(built).toHaveLength((n + 1) * 2)
      for (const i of built) expect(all[i]!.level).toBe(n + 1)
      // (as the game reads them back from the device)
      expect(readSettlement(JSON.stringify(all))).toEqual(all)
    })
  })

  it('grow from the middle outward, alike on both sides', () => {
    const far = (i: number): number => Math.hypot(plots[i].x, plots[i].z)
    for (const p of PRESETS) {
      const all = layoutOf(p)
      const [inside, outside] = [true, false].map((on) => plots.flatMap((_, i) => (!!all[i] === on ? [far(i)] : [])))
      if (outside.length) expect(Math.max(...inside)).toBeLessThan(Math.min(...outside))
      plots.forEach((a, i) => expect(all[plots.findIndex((b) => b.x === -a.x && b.z === a.z)]).toEqual(all[i]))
    }
  })

  it('say what they build', () => {
    expect(wordsOf(PRESETS[1])).toBe(`2 ${structures.tower}s, 2 ${structures.lodge}s, level 2`)
  })

  it('leave nothing to do for one that stands and was not just raised', () => {
    expect(wish(PRESETS[0], layoutOf(PRESETS[0]), undefined)).toBeNull()
    expect(wish(PRESETS[0], empty(), undefined)).toMatchObject({ back: false, to: layoutOf(PRESETS[0]) })
  })
})

// ---- on a real base

interface FakeButton { dataset: Record<string, string>; pressed: string; click(): void; setAttribute(name: string, value: string): void }

/** Enough of the panel for the feature: it finds the status line, puts its row before it, and finds its own buttons. */
function fakePanel() {
  let rows = 0
  let surveys = 0
  let buttons: FakeButton[] = []
  const status = {
    insertAdjacentHTML(where: string, html: string) {
      expect(where).toBe('beforebegin')
      rows++
      buttons = [...html.matchAll(/data-ebri="([^"]+)"/g)].map(([, ebri]) => {
        const b: FakeButton = { dataset: { do: 'place', ebri }, pressed: '', click: () => void surveys++, setAttribute: (name, value) => { if (name === 'aria-pressed') b.pressed = value } }
        return b
      })
    },
  }
  return {
    hidden: false,
    querySelector: (q: string) => (q === 'small' ? status : q === '.ebri-row' && rows ? {} : null),
    querySelectorAll: () => buttons,
    rows: () => rows,
    /** how often the city was asked to lay out its map */
    surveys: () => surveys,
    lit: () => buttons.filter((b) => b.pressed === 'true').map((b) => b.dataset.ebri),
    button: (id: string) => buttons.find((b) => b.dataset.ebri === id) as unknown as HTMLElement,
  }
}

const kept = new Map<string, string>()
const own = { paint: (BuildHud.prototype as unknown as { paint: unknown }).paint, click: BuildHud.prototype.click, show: BuildHud.prototype.show, dispose: BuildHud.prototype.dispose }
let room = true
let clock = 0
let said: (string | undefined)[] = []
let unmount: (() => void) | null = null
/** Bases take a second or more to build: one a faction, cleared for each test. */
const worlds = new Map<FactionId, CityWorld>()

async function base(faction: FactionId): Promise<CityWorld> {
  let w = worlds.get(faction)
  if (!w) {
    worlds.set(faction, (w = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })))
    expect(await w.build(async () => {})).toBe(true)
  }
  for (const i of plots.keys()) w.place(i, null, spawn)
  return w
}

/** The feature on a base that has been built, with the panel open. */
async function open(faction: FactionId = 'stone', before = empty()) {
  const w = await base(faction)
  before.forEach((b, i) => b && w.place(i, b, spawn))
  // (only now: with a page about, the city would paint its textures on canvases)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('document', { createElement: () => ({ textContent: '', remove() {} }), head: { append() {} }, querySelector: () => null })
  const place = vi.spyOn(w, 'place')
  const panel = fakePanel()
  const hud = Object.assign(Object.create(BuildHud.prototype), { panel, world: w, walker: { state: { ...spawn } } }) as BuildHud
  const paint = (): void => (hud as unknown as { paint(s?: string): void }).paint()
  paint()
  return {
    w, hud, panel, place, paint,
    now: () => w.settlement.buildings,
    /** As the city hands it on: the button that was hit. */
    tap: (id: RingId, wait = 1, whole = true) => {
      clock += wait * 1000
      hud.click(panel.button(id))
      if (whole) vi.runAllTimers()
    },
  }
}

beforeEach(() => {
  kept.clear()
  room = true
  said = []
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => { if (!room) throw new Error('QuotaExceededError'); kept.set(k, v) },
  })
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // (the panel's own words and lists want a page; what it is told to say is kept)
  vi.spyOn(BuildHud.prototype as unknown as { paint(s?: string): void }, 'paint').mockImplementation((s) => void said.push(s))
  unmount = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  unmount?.()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
afterAll(() => {
  for (const w of worlds.values()) w.dispose()
})

describe('in the Build panel', { timeout: 60_000 }, () => {
  it.each(FACTION_IDS)('one tap raises each ring in %s, and it is stored', async (faction) => {
    const { w, tap, now, panel, place } = await open(faction)
    expect(panel.lit()).toEqual([])
    for (const p of PRESETS) {
      place.mockClear()
      tap(p.id)
      expect(same(now(), layoutOf(p)), p.name).toBe(true)
      expect(place.mock.calls.length, 'each plot is built once').toBeLessThanOrEqual(plots.length)
      expect(panel.lit()).toEqual([p.id])
      expect(readSettlement(kept.get(`eb.outpost.1.${faction}`)!)).toEqual(layoutOf(p))
      for (const [i, b] of now().entries()) expect(!!w.scene.getObjectByName(`outpost-plot-${i}`), `plot ${i + 1}`).toBe(!!b)
    }
    expect(panel.rows(), 'one row however often it is painted').toBe(1)
  })

  it('goes up a plot at a time from the middle, and the panel builds nothing else meanwhile', async () => {
    const { w, hud, tap, now, place, panel } = await open()
    tap('outer-citadel', 1, false)
    expect(place.mock.calls.map(([i]) => i), 'the first at once').toEqual([0])
    expect(said.at(-1)).toBe('Raising Outer Citadel.')
    tap('inner-keep', 1, false)
    hud.click({ dataset: { do: 'place' } } as unknown as HTMLElement)
    expect(place).toHaveBeenCalledTimes(1)
    for (let n = 2; n <= plots.length; n++) {
      expect(panel.surveys()).toBe(0)
      vi.advanceTimersByTime(GAP)
      expect(place, 'never two in one go').toHaveBeenCalledTimes(n)
    }
    expect(place.mock.calls.map(([i]) => i)).toEqual([0, 1, 4, 5, 2, 3])
    expect(now()).toEqual(layoutOf(PRESETS[2]))
    expect(panel.surveys(), 'the map is laid out once more when all stands').toBe(1)
    expect(w.scene.getObjectByName('outpost-plot-3')).toBeTruthy()
  })

  it('is finished before the panel shuts, and written down when the base is left', async () => {
    const root = { classList: { toggle() {} }, querySelector: () => ({ setAttribute() {} }) }
    const { hud, tap, now, panel } = await open()
    Object.assign(hud, { root, pins: { hidden: false, remove() {} }, markers: { visible: true, removeFromParent() {} } })
    tap('bastion-ring', 1, false)
    hud.show(false)
    expect(panel.hidden).toBe(true)
    expect(now()).toEqual(layoutOf(PRESETS[1]))
    panel.hidden = false
    const free = { dispose() {} }
    Object.assign(panel, { remove() {} })
    Object.assign(hud, { frame: free, ordinary: free, selected: free })
    tap('outer-citadel', 1, false)
    hud.dispose()
    expect(vi.getTimerCount()).toBe(0)
    expect(readSettlement(kept.get('eb.outpost.1.stone')!)).toEqual(layoutOf(PRESETS[2]))
  })

  it('a second tap gives back what stood there, but not the echo of the first', async () => {
    const { w, tap, now } = await open()
    w.place(0, { kind: 'forge', level: 3 }, spawn)
    w.place(3, { kind: 'stall', level: 1 }, spawn)
    const mine = structuredClone(now())
    tap('inner-keep')
    tap('inner-keep', 0.2)
    expect(now()).toEqual(layoutOf(PRESETS[0]))
    expect(said.at(-1)).toMatch(/undo/)
    tap('inner-keep')
    expect(now()).toEqual(mine)
    expect(said.at(-1)).toMatch(/back/)
    tap('inner-keep')
    expect(now(), 'and up again').toEqual(layoutOf(PRESETS[0]))
  })

  it('never takes back what was built by hand since', async () => {
    const { w, tap, now } = await open()
    tap('bastion-ring')
    w.place(2, { kind: 'stall', level: 1 }, spawn)
    w.place(2, null, spawn)
    w.place(4, { kind: 'forge', level: 1 }, spawn)
    tap('bastion-ring')
    expect(now()).toEqual(layoutOf(PRESETS[1]))
    tap('bastion-ring')
    expect(now()[4], 'back to the last thing that was there').toEqual({ kind: 'forge', level: 1 })
  })

  it('names a plot somebody stands on, and finishes it with the next tap, both ways', async () => {
    const { hud, tap, now, panel } = await open()
    const at = hud['walker'].state
    Object.assign(at, plots[1])
    tap('inner-keep')
    expect(now().map(Boolean)).toEqual([true, false, false, false, false, false])
    expect(said.at(-1)).toMatch(/plot 2\. Tap Inner Keep/)
    expect(panel.lit()).toEqual([])
    Object.assign(at, spawn)
    tap('inner-keep')
    expect(now()).toEqual(layoutOf(PRESETS[0]))
    tap('inner-keep')
    expect(now(), 'the whole way back, not to the half').toEqual(empty())
  })

  it('does nothing to a ring that stood there already, and says when the device keeps nothing', async () => {
    const { tap, now, panel, place } = await open('stone', layoutOf(PRESETS[2]))
    expect(panel.lit()).toEqual(['outer-citadel'])
    tap('outer-citadel')
    expect(place).not.toHaveBeenCalled()
    expect(said.at(-1)).toMatch(/already/)
    room = false
    tap('inner-keep')
    expect(now()).toEqual(layoutOf(PRESETS[0]))
    expect(said.at(-1)).toMatch(/storage/i)
  })

  it('does nothing while the panel is shut, leaves other buttons alone, and goes without a trace', async () => {
    const { hud, tap, now, panel, place, paint } = await open()
    panel.hidden = true
    tap('inner-keep')
    expect(place).not.toHaveBeenCalled()
    panel.hidden = false
    Object.assign(hud, { index: 2, kind: 'stall' })
    hud.click({ dataset: { do: 'place' } } as unknown as HTMLElement)
    expect(now()[2]).toEqual({ kind: 'stall', level: 1 })
    unmount!()
    unmount = null
    for (const name of ['click', 'show', 'dispose'] as const) expect(BuildHud.prototype[name], name).toBe(own[name])
    const fresh = Object.assign(hud, { panel: fakePanel() })
    paint()
    expect((fresh as unknown as { panel: ReturnType<typeof fakePanel> }).panel.rows()).toBe(0)
    vi.restoreAllMocks()
    expect((BuildHud.prototype as unknown as { paint: unknown }).paint).toBe(own.paint)
  })
})

describe('its manners', () => {
  it('only in the panel: nothing on the HUD, and buttons that the city knows as building', () => {
    expect(ROW.match(/<button /g)).toHaveLength(3)
    expect(ROW.match(/data-do="place"/g)).toHaveLength(3)
    // (the panel looks its own up by these)
    expect(ROW).not.toMatch(/<(?:small|select|span)\b/)
    const text = readFileSync(`${FOLDER}/register.ts`, 'utf8')
    expect(text).not.toMatch(/document\.body|ctx\.hud/)
  })

  it('uses only words of our own', () => {
    for (const f of ['tests/ov73-city-tier-ring-presets.vitest.ts', ...(readdirSync(FOLDER, { recursive: true }) as string[]).filter((n) => /\.\w+$/.test(n)).map((n) => `${FOLDER}/${n}`)])
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => expect(BANNED.test(line), `${f}:${i + 1}: ${line}`).toBe(false))
  })

  it('leaves under 2,000 bytes a tick behind', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const reg = new FeatureRegistry({ [`./${plugin.id}/register.ts`]: { default: plugin } })
    reg.mount({ mode: 'city' } as FeatureContext)
    expect(reg.running).toEqual([plugin.id])
    let best = Infinity
    for (let round = 0; round < 5; round++) {
      gc()
      const before = process.memoryUsage().heapUsed
      for (let i = 0; i < 2000; i++) reg.update(1 / 60)
      best = Math.min(best, (process.memoryUsage().heapUsed - before) / 2000)
    }
    reg.dispose()
    console.log(`ring presets: ${best.toFixed(1)} bytes a tick`)
    expect(best).toBeLessThan(2000)
    expect(plugin.update, 'it has no work in a frame at all').toBeUndefined()
  })
})

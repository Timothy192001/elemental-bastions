// What an audit of the built game on a phone (390x844 and 844x390: menu, base, practice, duel, attack, defend) found wrong,
// each fault once. No page can be laid out here, so what a rule of the page's CSS does is worked out from the real sheets, in
// the order the page has them: which rule wins, and where that puts a box.
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bonusText } from '../src/bases/integration/stage2/words.ts'
import { SKILL_TREES } from '../src/bases/progression/skills/index.ts'
import { CSS as SIEGE_CSS } from '../src/bases/siege/hud/styles.ts'
import { injectBattleStyles } from '../src/features/battle-cinematics/styles.ts'
import { CSS as SQUADS_CSS } from '../src/features/siege-minimap-orders/styles.ts'

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const PAGE = read('src/style.css')
const PHONES = [[390, 844], [844, 390]] as const

afterEach(() => vi.unstubAllGlobals())

// ---- a small cascade ----------------------------------------------------------------------------------------------------

interface Rule { media: string[]; selector: string; css: Map<string, string>; order: number }
interface El { tag?: string; id?: string; cls?: readonly string[]; attrs?: Readonly<Record<string, string>>; up?: El }

function rules(...sheets: string[]): Rule[] {
  const out: Rule[] = []
  const walk = (css: string, media: string[]): void => {
    for (let i = 0; i < css.length;) {
      const open = css.indexOf('{', i)
      if (open < 0) return
      let end = open + 1
      for (let deep = 1; deep; end++) deep += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0
      const head = css.slice(i, open).replace(/^[\s;]+|\s+$/g, '')
      const body = css.slice(open + 1, end - 1)
      if (head.startsWith('@media')) walk(body, [...media, head.slice(6).trim()])
      else if (!head.startsWith('@')) {
        const own = new Map(body.split(';').map((d) => d.split(/:(.*)/s).map((s) => s.trim())).filter((d) => d.length > 1).map(([k, v]) => [k, v] as const))
        out.push({ media, selector: head, css: own, order: out.length })
      }
      i = end
    }
  }
  for (const s of sheets) walk(s.replace(/\/\*.*?\*\//gs, ''), [])
  return out
}

const splitAt = (s: string, by: RegExp): string[] => {
  const out = ['']
  let deep = 0
  for (const c of s) {
    deep += c === '(' || c === '[' ? 1 : c === ')' || c === ']' ? -1 : 0
    if (!deep && by.test(c)) out.push('')
    else out[out.length - 1] += c
  }
  return out.map((x) => x.trim()).filter(Boolean)
}

const asked = (media: string, w: number, h: number): boolean =>
  splitAt(media, /,/).some((q) => q.split(/\band\b/).every((part) => {
    const [, k, v] = /\(\s*([\w-]+)\s*:\s*([^)]+)\)/.exec(part) ?? []
    if (k === 'orientation') return v.trim() === (h >= w ? 'portrait' : 'landscape')
    const m = /^(min|max)-(width|height)$/.exec(k ?? '')
    if (!m) return false
    const is = m[2] === 'width' ? w : h
    return m[1] === 'min' ? is >= parseFloat(v) : is <= parseFloat(v)
  }))

type Weight = [number, number, number]
const heavier = (a: Weight, b: Weight): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

/** One compound (`body.a:not(.b)`) on one element: its weight, or null where it does not fit. */
function compound(s: string, e: El): Weight | null {
  const w: Weight = [0, 0, 0]
  for (let rest = s; rest;) {
    const fn = /^:(is|not|where|has)\(/.exec(rest)
    if (fn) {
      let end = fn[0].length
      for (let deep = 1; deep; end++) deep += rest[end] === '(' ? 1 : rest[end] === ')' ? -1 : 0
      if (fn[1] === 'has') return null
      const fits = splitAt(rest.slice(fn[0].length, end - 1), /,/).map((x) => fit(x, e)).filter((x) => x !== null)
      if (fits.length > 0 === (fn[1] === 'not')) return null
      const top = fits.sort(heavier).pop()
      if (top && fn[1] === 'is') top.forEach((n, i) => (w[i] += n))
      rest = rest.slice(end)
      continue
    }
    const m = /^(?:\*|([a-z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\])/i.exec(rest)
    if (!m) return null
    if (m[1] ? m[1] !== e.tag : m[2] ? m[2] !== e.id : m[3] ? !e.cls?.includes(m[3]) : m[4] ? !(m[4] in (e.attrs ?? {})) || (m[5] !== undefined && e.attrs![m[4]] !== m[5]) : false) return null
    if (m[2]) w[0]++
    else if (m[3] || m[4]) w[1]++
    else if (m[1]) w[2]++
    rest = rest.slice(m[0].length)
  }
  return w
}

function fit(selector: string, e: El): Weight | null {
  const parts = splitAt(selector.replace(/\s*>\s*/g, ' >'), /\s/)
  const last = parts.pop()!
  const own = compound(last.replace(/^>/, ''), e)
  if (!own || !parts.length) return own
  for (let up = e.up; up; up = last.startsWith('>') ? undefined : up.up) {
    const rest = fit(parts.join(' '), up)
    if (rest) return [own[0] + rest[0], own[1] + rest[1], own[2] + rest[2]]
  }
  return null
}

/** The rule that gives `e` its `prop` on a w x h page. */
function winner(all: readonly Rule[], e: El, prop: string, [w, h]: readonly [number, number]): Rule | null {
  let best: { rule: Rule; loud: boolean; weight: Weight } | null = null
  for (const rule of all) {
    const v = rule.css.get(prop)
    if (v === undefined || !rule.media.every((m) => asked(m, w, h))) continue
    const weight = splitAt(rule.selector, /,/).map((s) => fit(s, e)).filter((x) => x !== null).sort(heavier).pop()
    const loud = /!important/.test(v)
    if (weight && (!best || (loud !== best.loud ? loud : heavier(weight, best.weight) >= 0))) best = { rule, loud, weight }
  }
  return best?.rule ?? null
}
const value = (all: readonly Rule[], e: El, prop: string, page: readonly [number, number]): string | null =>
  winner(all, e, prop, page)?.css.get(prop)?.replace(/\s*!important/, '') ?? null

/** A length on that page, in pixels (no notch). `null` for `auto`. */
function px(v: string | null, of: number, vars: Readonly<Record<string, number>> = {}): number | null {
  if (v === null || v === 'auto') return null
  const sum = v
    .replace(/var\((--[\w-]+)(?:,\s*([\d.]+)(?:px)?)?\)/g, (_, k: string, or?: string) => String(vars[k] ?? Number(or)))
    .replace(/env\([^)]*\)/g, '0').replace(/([\d.]+)%/g, (_, n: string) => String((Number(n) * of) / 100)).replace(/([\d.]+)px/g, '$1')
    .replace(/\bcalc\(/g, '(').replace(/\b(max|min)\(/g, 'Math.$1(')
  expect(sum, v).toMatch(/^[\d\s.,()+*/-]*(Math\.(max|min)[\d\s.,()+*/-]*)*$/)
  return new Function(`return ${sum}`)() as number
}

// ---- the faults ---------------------------------------------------------------------------------------------------------

describe('the base menu', () => {
  it('writes the chosen tab in the colour that belongs to its background', () => {
    // the screen's own sheet goes into the page after the page's: at equal weight it took the background and left the dark letters
    const all = rules(PAGE, /const CSS = `([^`]*)`/.exec(read('src/bases/integration/stage2/styles.ts'))![1])
    const root: El = { tag: 'div', cls: ['ebst-root'], up: { tag: 'body', cls: ['eb-phone'] } }
    const tab: El = { tag: 'button', attrs: { 'aria-selected': 'true' }, up: { tag: 'div', cls: ['ebst-tabs'], up: root } }
    for (const page of PHONES) {
      const ink = winner(all, tab, 'color', page)
      expect(ink?.css.get('color')).toBe('#251808')
      expect(winner(all, tab, 'background', page)).toBe(ink)
    }
  })

  it('does not wait for base sieges: they are here', () => {
    expect(read('src/bases/integration/stage2/screen.ts')).not.toMatch(/base sieges open|fought as (Bastion Siege|Last Stand)/i)
    const said = Object.values(SKILL_TREES).flat().map(bonusText)
    expect(said.filter((t) => /first base sieges/.test(t))).toEqual([])
    expect(said.some((t) => /not used in battle yet/.test(t)), 'and says what counts for nothing yet').toBe(true)
  })
})

describe('the walkable base', () => {
  it('takes the thumb hints off the Build sheet', () => {
    // (as it stands in the feature)
    const OVER = /const OVER = '([^']+)'/.exec(read('src/features/mobile-first-run-polish/register.ts'))![1]
    const sheet: El = { tag: 'section', cls: ['ebct-builder'], up: { tag: 'div', cls: ['ebct-root'], attrs: { role: 'dialog' } } }
    expect(fit(OVER, sheet)).not.toBeNull()
    expect(fit(OVER, { ...sheet, attrs: { hidden: '' } }), 'only while it is open').toBeNull()
    expect(fit(OVER, sheet.up!), 'the base itself is no sheet').toBeNull()
  })
})

describe('Visit Bases', () => {
  it('closes to where it was opened: the walkable base or the main menu', async () => {
    vi.resetModules()
    let onClose = (): void => undefined
    const quiet = (): void => undefined
    const city = { isOpen: false, open: vi.fn(() => (city.isOpen = true)), close: () => void (city.isOpen = false) }
    vi.doMock('../src/bases/integration/city-details/index.ts', () => ({ CITY_SEED: 1, city }))
    vi.doMock('../src/bases/integration/stage2/index.ts', () => ({ stage2: { isOpen: false } }))
    vi.doMock('../src/bases/factions/save/index.ts', async (real) => ({ ...(await real<object>()), loadBasesSave: () => ({ faction: 'flame' }) }))
    vi.doMock('../src/bases/integration/stage5/tour.ts', () => ({ Tour: class {} }))
    vi.doMock('../src/bases/integration/stage5/lists.ts', () => ({ openPeople: quiet, openBases: (o: { onClose(): void }) => ((onClose = o.onClose), { close: quiet, show: quiet, update: quiet }) }))
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: quiet, removeItem: quiet })
    vi.stubGlobal('window', { addEventListener: quiet })
    vi.stubGlobal('location', { search: '', hostname: 'localhost', protocol: 'https:', host: 'localhost' })
    vi.stubGlobal('document', { getElementById: () => ({}), querySelector: () => null, head: { append: quiet } })
    const { stage5 } = await import('../src/bases/integration/stage5/stage5.ts')
    const menu = { hidden: false, querySelector: () => null }
    stage5.init({ menu, idle: () => true, reduceMotion: () => true, underSiege: () => false, voiceOut: () => null } as unknown as Parameters<typeof stage5.init>[0])
    city.isOpen = true
    expect(stage5.open()).toBe(true)
    expect(city.isOpen, 'the base gives its picture back meanwhile').toBe(false)
    expect(menu.hidden).toBe(true)
    onClose()
    // one frame between the two is nobody's: only there do the features take off what they put round three.js's drawing
    stage5.update(1 / 60)
    expect([city.isOpen, stage5.isOpen]).toEqual([false, false])
    expect(menu.hidden, 'without the main menu flashing up').toBe(true)
    stage5.update(1 / 60)
    expect(city.isOpen, 'and stands there again').toBe(true)
    expect(menu.hidden, 'with the menu under it as it was').toBe(false)
    city.isOpen = false
    city.open.mockClear()
    expect(stage5.open()).toBe(true)
    onClose()
    for (let i = 0; i < 3; i++) stage5.update(1 / 60)
    expect(city.open, 'from the main menu: to the main menu').not.toHaveBeenCalled()
    expect(menu.hidden).toBe(false)
  })
})

describe('the fly-in to a fight', () => {
  interface Hud { show(on: boolean): void }
  it.each([['touch', true], ['keyboard', false]] as const)('has the controls of a %s from its first picture', async (device, touch) => {
    const files = import.meta.glob<Record<string, { prototype?: Hud }>>('../src/game/*-hud.ts')
    const [path] = Object.keys(files).filter((f) => /\/game\/\w{4}ing-hud\.ts$/.test(f))
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
    const kind = Object.values(await files[path]()).find((k) => typeof k?.prototype?.show === 'function')!.prototype!
    const on = new Set<string>()
    vi.stubGlobal('document', { body: { classList: { toggle: (c: string, is: boolean) => (is ? on.add(c) : on.delete(c)), remove: (c: string) => on.delete(c), add: (c: string) => on.add(c) } } })
    const quiet = (): void => undefined
    const hud = {
      on: false, root: {}, touch: {}, note: { classList: { remove: quiet } }, input: { device: () => device },
      setHeld: quiet, free: quiet, unmark: quiet, fit: quiet, show: kind.show,
    }
    hud.show(true)
    expect(on.has('ebe-ontouch')).toBe(touch)
    hud.show(false)
    expect([...on]).toEqual([])
  })
})

describe('the arena', () => {
  it('has no Heartstone sign between two fighters, and gives it back', async () => {
    const [{ CORE_SIGN }, { default: coliseum }, { useMap }] = await Promise.all([
      import('../src/game/arena.ts'), import('../src/features/arena-coliseum-v2/register.ts'), import('../src/game/maps.ts')])
    // (what the world calls them)
    expect(read('src/game/world.ts')).toMatch(/beam\.name = CORE_SIGN[\s\S]*label\.name = CORE_SIGN/)
    expect(CORE_SIGN).toBeTruthy()
    // (the pictures it paints for itself: nothing here looks at them)
    const brush: unknown = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : /^create|^get/.test(String(k)) ? () => brush : () => undefined), set: () => true })
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => brush }) })
    vi.stubGlobal('Path2D', class {})
    vi.stubGlobal('ImageData', class { data: Uint8ClampedArray; constructor(w: number, h: number) { this.data = new Uint8ClampedArray(w * h * 4) } })
    useMap('ruined-plain')
    const scene = new THREE.Scene()
    const [sign, stone] = [new THREE.Object3D(), new THREE.Object3D()]
    sign.name = CORE_SIGN
    scene.add(new THREE.Group().add(sign, stone))
    const camera = new THREE.PerspectiveCamera()
    const ctx = {
      scene, camera, renderer: { capabilities: { getMaxAnisotropy: () => 1 }, domElement: {} }, phase: 'play', mode: 'duel', element: 'fire', paused: false,
      player: () => null, hook: () => ({ tier: 'low' }), hud: {},
    } as unknown as Parameters<NonNullable<typeof coliseum.update>>[0]
    coliseum.mount?.(ctx)
    coliseum.onModeChange?.(ctx, 'duel', 'menu')
    for (let i = 0; i < 240; i++) {
      sign.visible = true // (the game says so every frame)
      coliseum.update?.(ctx, 1 / 60)
    }
    expect(camera.layers.test(sign.layers), 'the sign is out of the picture').toBe(false)
    expect(camera.layers.test(stone.layers), 'the stone stands').toBe(true)
    ;(ctx as { mode: string }).mode = 'menu'
    coliseum.onModeChange?.(ctx, 'menu', 'duel')
    coliseum.update?.(ctx, 1 / 60)
    expect(camera.layers.test(sign.layers), 'and Last Stand has it again').toBe(true)
  })
})

describe('the announcer on a phone', () => {
  const all = rules(PAGE, SIEGE_CSS, SQUADS_CSS)
  const line = (...cls: string[]): El => ({ tag: 'div', id: 'ebf-call', up: { tag: 'div', id: 'hud', up: { tag: 'body', cls: ['eb-phone', 'ebe-open', ...cls] } } })
  const box = (e: El, page: readonly [number, number]): { left: number; right: number; top: number } => {
    const [w, h] = page
    const [left, right, width] = ['left', 'right', 'width'].map((p) => px(value(all, e, p, page), w))
    const l = left ?? w - right! - width!
    return { left: l, right: l + width!, top: px(value(all, e, 'top', page), h)! }
  }

  it.each(PHONES)('keeps a whole sentence on the page (%i x %i)', (...page) => {
    for (const e of [line(), line('eb-siege'), line('eb-siege', 'ebmo-warned')]) {
      // "Hold your ground! Let them spend themselves on our walls." is 361 px long
      expect(value(all, e, 'white-space', page)).toBe('normal')
      const b = box(e, page)
      expect(b.left).toBeGreaterThanOrEqual(0)
      expect(b.right).toBeLessThanOrEqual(page[0])
      expect(b.right - b.left, 'wide enough for three rows').toBeGreaterThanOrEqual(150)
    }
  })

  it.each(PHONES)('clears a siege\'s status card and map (%i x %i)', (...page) => {
    const vars = { '--map': 92, '--safe-r': 8, '--safe-t': 8 }
    const root: El = { tag: 'div', cls: ['ebsg-root'], up: { tag: 'body', cls: ['eb-siege', 'eb-phone', 'ebe-open'] } }
    const card: El = { tag: 'div', cls: ['ebsg-status'], up: root }
    const [right, top, width] = ['right', 'top', 'width'].map((p) => px(value(all, card, p, page), page[0], vars)!)
    const b = box(line('eb-siege'), page)
    const beside = b.right <= page[0] - right - width
    const under = b.top >= Math.max(top + 60, vars['--safe-t'] + vars['--map'])
    expect(beside || under).toBe(true)
  })

  it('shortens a squad\'s name, never its count', () => {
    const li: El = { tag: 'li', up: { tag: 'ul', cls: ['ebmo-squads'], up: { tag: 'div', cls: ['ebmo'] } } }
    for (const page of PHONES) {
      expect(value(all, li, 'display', page)).toBe('grid')
      expect(value(all, li, 'grid-template-columns', page)).toBe('fit-content(100%) auto')
      expect(value(all, { tag: 'b', up: li }, 'text-overflow', page)).toBe('ellipsis')
      expect(value(all, { tag: 'em', up: li }, 'text-overflow', page)).toBeNull()
    }
  })
})

describe('the thin line of a punch\'s breath', () => {
  it('lies under the stamina, never over the moves', () => {
    const all = rules(PAGE)
    const e: El = { tag: 'div', id: 'eb-tac-stamina', up: { tag: 'div', id: 'hud', up: { tag: 'body', cls: ['eb-phone', 'ebe-ontouch', 'ebe-open'] } } }
    const u = { '--ebe-u': 1 }
    const at = PHONES.map((page) => {
      // (the game writes a place for a wide page on the line itself)
      expect(winner(all, e, 'bottom', page)?.css.get('bottom')).toMatch(/!important$/)
      return px(value(all, e, 'bottom', page), page[1], u)!
    })
    expect(at[0], 'upright: over the last row of moves, which ends 254 up').toBeGreaterThan(254)
    expect(at[0], 'and under the stamina').toBeLessThan(264)
    expect(at[1], 'sideways: at the foot').toBeLessThan(10)
    const right = px(value(all, e, 'right', PHONES[1]), PHONES[1][0], u)!
    expect(right, 'and left of the moves').toBeGreaterThanOrEqual(326)
  })
})

describe('the end screen on a phone', () => {
  it('writes what each number is in full', () => {
    let css = ''
    injectBattleStyles({ getElementById: () => null, createElement: () => ({ set textContent(t: string) { css = t }, remove() {} }), head: { appendChild() {}, append() {} } } as unknown as Document)
    const all = rules(PAGE, css)
    const dt: El = { tag: 'dt', up: { tag: 'div', cls: ['ebbc-stat'], up: { tag: 'dl', cls: ['ebbc-summary-grid'] } } }
    for (const page of PHONES) expect([value(all, dt, 'white-space', page), value(all, dt, 'text-overflow', page)]).toEqual([null, null])
  })

  it('has siege results that fit a box of one number', () => {
    // 58 px of 17 px letters upright, 74 of 16 sideways: nine of them
    const own = /get page\(\): EndPage \{[\s\S]*?\n {2}\}/.exec(read('src/bases/integration/stage3/stage3.ts'))![0]
    for (const [, said] of own.matchAll(/value:[^}]*?'([^']+)'/g)) expect(said.length, said).toBeLessThanOrEqual(9)
    const dd: El = { tag: 'dd', up: { tag: 'div', cls: ['stat'], up: { tag: 'dl', up: { tag: 'div', id: 'endstats' } } } }
    expect(px(value(rules(PAGE), dd, 'font-size', PHONES[0]), 0)).toBeLessThanOrEqual(17)
  })
})

describe('the ground', () => {
  type Sh = Parameters<THREE.Material['onBeforeCompile']>[0]
  const compiled = (m: THREE.Material): string => {
    const sh = { uniforms: {}, vertexShader: '', fragmentShader: '#include <fog_fragment>' } as unknown as Sh
    m.onBeforeCompile(sh, null as never)
    return sh.fragmentShader
  }

  it('goes over into the far land without an edge', async () => {
    await import('../src/game/atmosphere.ts')
    const { farHaze } = await import('../src/game/backdrop.ts')
    const land = farHaze(new THREE.MeshStandardMaterial(), 150)
    const tower = farHaze(new THREE.MeshStandardMaterial())
    // where the field ends the land has the field's own fog, and none of the far haze yet
    const seam = /float farK = smoothstep\( 0\.0, (\d+)\.0, max\( abs\( vFogWorld\.x \), abs\( vFogWorld\.z \) \) - uFarHalf \);/.exec(compiled(land))
    expect(Number(seam?.[1])).toBeGreaterThanOrEqual(100)
    for (const eased of ['mix( fogDist, ', 'mix( 1.0, uFarDim, farK )', 'mix( 1.0, uFarCap, farK )']) expect(compiled(land)).toContain(eased)
    expect(compiled(tower)).toContain('float farK = 1.0;')
    expect(land.customProgramCacheKey()).not.toBe(tower.customProgramCacheKey())
  })

  it('does not cut the low mist off in a straight line', async () => {
    const { airUniforms, makeMotes } = await import('../src/bases/city-details/lighting-atmosphere/effects.ts')
    const { fragmentShader, vertexShader } = makeMotes(airUniforms(new THREE.Texture(), 0), 4, 1).material as THREE.ShaderMaterial
    const mist = /if \(vMist > 0\.5\) \{[\s\S]*?\n {6}\}/.exec(fragmentShader)![0]
    const [, from, to] = /a \*= smoothstep\(([\d.]+), ([\d.]+), vHigh\);/.exec(mist) ?? []
    expect(Number(from), 'nothing of it where the ground is').toBeGreaterThan(0)
    expect(Number(to), 'and a soft way there').toBeGreaterThan(0.6)
    expect(vertexShader).toMatch(/vHigh = .*p\.y - uFloor \+ position\.y/)
  })
})

// The standoff at the start of a duel's round can be read: one voice at a time, on a plate, and Punch lit while it is the
// button to hold. No page needed; measured on the drawn game at the phones' sizes: src/features/duel-standoff-words/lab/check.cjs.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StandoffLine } from '../src/features/duel-standoff-words/line.ts'
import { ASKING, speak } from '../src/features/duel-standoff-words/rules.ts'
import { CSS, LOOK } from '../src/features/duel-standoff-words/styles.ts'

const game = readFileSync('src/game/game.ts', 'utf8')

describe('who speaks', () => {
  it('knows every title the game gives its standoff', () => {
    const said = [...game.matchAll(/sOffHud\?\.say\(([^\n]*)\)/g)].flatMap((m) => [...m[1].split(', ')[0].matchAll(/'([A-Z][^']*)'/g)].map((t) => t[1]))
    expect(new Set(said)).toEqual(new Set([ASKING, 'Standoff skipped', 'Clean Draw', 'Fooled', 'Too soon', 'Too late']))
    for (const title of said) {
      const { words } = speak(title, '', false)
      expect(words, title).not.toBeNull()
      if (title !== 'Standoff skipped') expect(words!.hint.length, `${title}: it says what to do`).toBeGreaterThan(8)
    }
    expect(game).toContain("? '' : 'Hajime!')")
  })

  it('lets the hint go before "Hajime!", which came in the same moment', () => {
    const s = speak(ASKING, 'Hajime!', false)
    expect(s).toMatchObject({ on: true, hush: true, punch: 'press' })
    expect(`${s.words!.title} ${s.words!.hint}`).toMatch(/hold Punch.*Let go when their foot slides.*Move to skip/)
  })

  it('no longer offers to skip once Punch is held, for then there is no skipping', () => {
    const s = speak(ASKING, '', true)
    expect(s.punch).toBe('hold')
    expect(`${s.words!.title} ${s.words!.hint}`).not.toMatch(/skip/i)
  })

  it('says "Hajime!" to whoever walks out of it, or that it was skipped once the call is gone', () => {
    expect(speak('Standoff skipped', 'Hajime!', false)).toEqual({ on: true, words: null, hush: false, punch: '' })
    expect(speak('Standoff skipped', '', false).words!.title).toBe('Standoff skipped')
  })

  it('gives way to any other call, and leaves the page alone when there is no standoff', () => {
    for (const call of ['K.O. · You win the round', 'Time · Round lost', 'Round 2']) expect(speak('Clean Draw', call, false)).toMatchObject({ words: null, hush: false })
    for (const call of ['', 'Hajime!', 'Round 1']) expect(speak('', call, true)).toEqual({ on: false, words: null, hush: false, punch: '' })
  })
})

describe('how it looks', () => {
  const lin = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
  const lum = (c: readonly number[]): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
  it('can be read on a white sky and on a dark stand', () => {
    for (const behind of [255, 128, 0]) {
      const plate = LOOK.plate.map((p) => p * LOOK.plateAlpha + behind * (1 - LOOK.plateAlpha))
      for (const c of [LOOK.ink, LOOK.gold]) expect((lum(c) + 0.05) / (lum(plate) + 0.05)).toBeGreaterThan(4.5)
    }
  })

  it('touches nothing while there is no standoff, and takes no press', () => {
    const rules = [...CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim()).filter((s) => s && !/^(to|@)/.test(s))
    for (const s of rules) expect(s).toMatch(/#ebdu-line|body\.ebdu-/)
    expect(CSS).toContain('pointer-events:none')
    expect(CSS).toMatch(/ebdu-press:not\(\.ebdu-calm\)[^{]*\{animation/)
  })
})

/** As much of a page as the line needs. */
class El {
  id = ''
  textContent = ''
  hidden = false
  isConnected = true
  kids: El[] = []
  append(...k: El[]): void { this.kids.push(...k) }
  remove(): void { this.isConnected = false }
  querySelector(): El | null { return this.kids[0] ?? null }
}

describe('on the page', () => {
  afterEach(() => vi.unstubAllGlobals())

  function page() {
    const on = new Set<string>()
    const ears: (() => void)[] = []
    const byId: Record<string, El> = {}
    let writes = 0
    vi.stubGlobal('MutationObserver', class { constructor(f: () => void) { ears.push(f) } observe(): void {} disconnect(): void {} })
    vi.stubGlobal('document', {
      createElement: () => new El(), getElementById: (id: string) => byId[id] ?? null, head: new El(),
      body: { classList: { toggle: (c: string, v: boolean) => { writes++; if (v) on.add(c); else on.delete(c) }, remove: (...c: string[]) => c.forEach((k) => on.delete(k)) } },
    })
    const hud = new El()
    const line = new StandoffLine(hud as never, () => false)
    line.find() // (the game has made neither line yet)
    const stand = (byId['ebb-stand'] = new El())
    const call = (byId['ebd-call'] = new El())
    stand.append(new El())
    stand.hidden = call.hidden = true
    line.find()
    const say = (title: string, round: string): void => {
      stand.hidden = !title
      stand.kids[0].textContent = title
      call.hidden = !round
      call.textContent = round
      ears[0]()
    }
    return { line, box: hud.kids[0], on, say, writes: () => writes }
  }

  it('follows a round from the hint to the end, and leaves nothing behind', () => {
    const { line, box, on, say } = page()
    say(ASKING, 'Hajime!')
    expect(box.hidden).toBe(false)
    expect([...on].sort()).toEqual(['ebdu-hush', 'ebdu-on', 'ebdu-press'])
    line.held(true)
    expect(box.kids[0].textContent).toBe('Steady…')
    expect(on.has('ebdu-hold') && !on.has('ebdu-press')).toBe(true)
    say('Too soon', '')
    expect(box.kids[1].textContent).toContain('until their foot slides')
    expect(on.has('ebdu-hold')).toBe(false)
    say('', '')
    expect(box.hidden).toBe(true)
    expect(on.size).toBe(0)
  })

  it('gives the start card back after a skip under "Hajime!"', () => {
    const { box, on, say } = page()
    say(ASKING, 'Hajime!')
    say('Standoff skipped', 'Hajime!')
    expect(box.hidden).toBe(true)
    expect([...on]).toEqual(['ebdu-on'])
    say('', 'Hajime!')
    expect(on.size).toBe(0)
  })

  it('writes nothing while nothing changes, whatever is pressed', () => {
    const { line, say, writes } = page()
    say(ASKING, 'Hajime!')
    const n = writes()
    for (let i = 0; i < 100; i++) line.held(false), line.find()
    say(ASKING, '')
    expect(writes()).toBe(n)
    say('', '')
    const m = writes()
    for (let i = 0; i < 100; i++) line.held(i % 2 === 0)
    expect(writes()).toBe(m)
  })

  it('takes everything away again', () => {
    const { line, box, on, say } = page()
    say(ASKING, 'Hajime!')
    line.dispose()
    expect(on.size).toBe(0)
    expect(box.isConnected).toBe(false)
  })
})

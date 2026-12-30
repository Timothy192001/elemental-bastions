// When a duel's round or a match is decided the page makes room for it (src/features/deciding-blow-view): when, and for how long.
// What it looks like is checked in the built game: src/features/deciding-blow-view/lab/check.cjs.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import plugin from '../src/features/deciding-blow-view/register.ts'
import { CSS, DECIDED, endsRound } from '../src/features/deciding-blow-view/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { DUEL, newDuel, roundLabel, stepDuel } from '../src/game/duel.ts'
import { DuelHud } from '../src/game/duel-hud.ts'

const on = new Set<string>()
let sheets = 0
let off: (() => void) | null = null
/** a HUD without a page: only what `say` and `hide` touch */
const hud = (): DuelHud => Object.assign(Object.create(DuelHud.prototype) as DuelHud, { root: { hidden: false }, call: { hidden: true, textContent: '' } })

beforeEach(() => {
  on.clear()
  sheets = 0
  vi.stubGlobal('document', {
    createElement: () => ({ textContent: '', remove: () => void sheets-- }),
    head: { append: () => void sheets++ },
    body: { classList: { toggle: (c: string, v: boolean) => void (v ? on.add(c) : on.delete(c)), remove: (c: string) => void on.delete(c) } },
  })
  off = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  off?.()
  vi.unstubAllGlobals()
})

it('knows the calls that end a round from all the others', () => {
  for (const t of ['K.O. · You win the round', 'K.O. · Round lost', 'Time · You win the round', 'Time · Round lost', 'Draw']) expect(endsRound(t), t).toBe(true)
  for (const t of ['', 'Round 1', 'Round 2', 'Final round', 'Hajime!', 'Dojo', 'Practice', 'Clean Draw', 'Drawing near', 'Timeless']) expect(endsRound(t), t).toBe(false)
})

it('is on from the last blow of a round to the call of the next, with the game\'s own rounds', () => {
  const h = hud()
  const d = newDuel(3)
  const dt = 1 / 60
  h.say(roundLabel(d))
  let decided = 0
  let wrong = 0
  let foe = 1
  for (let i = 0; i < 60 * 12 && d.round < 2; i++) {
    if (d.phase === 'fight' && d.t > 2) foe = 0
    const ev = stepDuel(d, dt, 1, foe)
    if (ev === 'hajime') h.say('Hajime!')
    if (ev === 'round-end') h.say('K.O. · You win the round')
    if (ev === 'next') h.say(roundLabel(d))
    if (on.has(DECIDED)) decided += dt
    if (on.has(DECIDED) !== (d.phase === 'outro')) wrong++
  }
  expect(d.round).toBe(2)
  expect(wrong).toBe(0)
  expect(decided).toBeCloseTo(DUEL.outro, 1)
})

it('lets go when the duel leaves the page', () => {
  const h = hud()
  h.say('K.O. · Round lost')
  expect(on.has(DECIDED)).toBe(true)
  h.hide()
  expect(on.has(DECIDED)).toBe(false)
})

it('still says what it is told, and gives everything back', () => {
  const h = hud() as unknown as { say(t: string): void; call: { hidden: boolean; textContent: string } }
  h.say('Draw')
  expect(h.call).toEqual({ hidden: false, textContent: 'Draw' })
  expect(sheets).toBe(1)
  const mine = DuelHud.prototype.say
  off!()
  off = null
  expect(DuelHud.prototype.say).not.toBe(mine)
  expect([sheets, on.size]).toEqual([0, 0])
  h.say('Draw')
  expect(on.size).toBe(0)
})

it('hides the controls without taking them away from a waiting thumb, and leaves pause and the bars', () => {
  expect(CSS).not.toMatch(/pointer-events|display:|visibility/)
  expect(CSS).toContain('#touch')
  expect(CSS).not.toMatch(/pause|#ebd-hud|#end\b|minimap/)
  // (the Arena's two and three a side go on fighting when one of them falls)
  expect(CSS).toContain(`body.${DECIDED}:not(.ebtm-on)`)
})

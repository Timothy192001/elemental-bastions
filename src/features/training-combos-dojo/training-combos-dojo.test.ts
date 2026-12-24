// The Dojo Trials without a page: the rules, the medals and their pay, and the plugin as the registry drives it.
import assert from 'node:assert/strict'
import { COMBOS, COMBO_LAST } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { GUARD } from '../../game/guard.ts'
import { FeatureRegistry } from '../registry.ts'
import type { FeatureContext } from '../types.ts'
import { atYard, cityFree, yardOf, REACH, type CityReport } from './reach.ts'
import {
  FLIP_AIR, MEDAL_AT, TRIAL_IDS, TUNING, isHit, medalFor, pressRun, resultOf, runOver, scoreOf, startRun, stepRun, trialBeats,
  type Judgement, type Result, type Run, type TrialId, type Verdict,
} from './trials.ts'

const ELS: readonly ElementId[] = ['earth', 'water', 'fire', 'air']

/** A page's storage, which can be made to refuse. */
const kept = new Map<string, string>()
let full = false
const world = globalThis as unknown as Record<string, unknown>
world.localStorage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem(k: string, v: string) {
    if (full) throw new Error('full')
    kept.set(k, v)
  },
}
const { MEDALS_KEY, MEDAL_COINS, award, coinsFor, loadRecords, normalizeRecords } = await import('./medals.ts')
const { getProgression } = await import('../../progression/store.ts')

/** Plays a whole run, each press `off` seconds from its beat (null: no press at all), at `fps`. */
function play(trial: TrialId, el: ElementId, off: (i: number) => number | null, fps = 60, seed = 7): Run {
  const r = startRun(trial, el, seed)
  const dt = 1 / fps
  const said: Judgement[] = []
  for (let n = 0; !runOver(r); n++) {
    assert.ok(n < fps * 90, 'it ends')
    // presses between the last frame and this one, as the page hears them
    for (let i = r.next; i < r.beats.length; i = r.next) {
      const o = off(i)
      if (o === null) break
      const at = r.beats[i].at + o
      if (at < r.t || at >= r.t + dt) break
      const got = pressRun(r, r.beats[i].act, at - r.t)
      if (!got.length) break
      said.push(...got)
    }
    said.push(...stepRun(r, dt))
  }
  // every beat is judged once, in order
  assert.deepEqual(said.map((j) => j.beat), r.beats.map((_, i) => i))
  return r
}
const verdicts = (r: Run): (Verdict | null)[] => [...new Set(r.verdicts)]

// ---- what each trial asks for
for (const el of ELS) for (const trial of TRIAL_IDS) for (const seed of [1, 2, 99]) {
  const beats = trialBeats(trial, el, seed)
  assert.deepEqual(beats, trialBeats(trial, el, seed))
  assert.equal(beats[0].at, TUNING.lead)
  // two beats never share a press: the first one's window is over before the next one's perfect part begins
  for (let i = 1; i < beats.length; i++) assert.ok(beats[i].at - beats[i - 1].at > 0.3, `${trial} ${el} ${i}`)
  // quick: under forty seconds
  assert.ok(beats[beats.length - 1].at + TUNING.tail < 40, `${trial} ${el} is short`)
}
{
  const flow = trialBeats('flow', 'fire', 1)
  assert.equal(flow.length, 15)
  assert.deepEqual(flow.slice(0, 5).map((b) => b.step), [0, 1, 2, 3, 4])
  assert.equal(COMBOS.fire.length, 5)
  // each chain is quicker than the one before, the last at a fight's own speed
  const long = (g: number): number => flow[g * 5 + 4].at - flow[g * 5].at
  assert.ok(long(0) > long(1) && long(1) > long(2))
  assert.ok(Math.abs(long(2) - COMBOS.fire.slice(0, 4).reduce((n, h) => n + h.dur, 0)) < 1e-9)

  const parry = trialBeats('parry', 'water', 5)
  assert.equal(parry.length, 8)
  parry.forEach((b, i) => {
    assert.ok(b.step < COMBO_LAST)
    if (!i) return
    assert.ok(b.show < parry[i - 1].show, 'the wind-ups get shorter')
    assert.ok(b.at - b.show > parry[i - 1].at + 0.5, 'one attack at a time')
  })

  const flip = trialBeats('flip', 'air', 1)
  assert.deepEqual(flip.slice(0, 4).map((b) => b.act), ['jump', 'jump', 'jump', 'strike'])
  // the counter comes with the feet on the ground
  assert.ok(FLIP_AIR > 0.6 && FLIP_AIR < 1.4, `${FLIP_AIR}`)
  assert.ok(flip[3].at - flip[2].at > FLIP_AIR)
}

// ---- playing them: at any frame rate a press is worth the same
for (const el of ELS) for (const trial of TRIAL_IDS) for (const fps of [30, 60, 120]) {
  const best = play(trial, el, () => 0, fps)
  assert.deepEqual(verdicts(best), ['perfect'], `${trial} ${el} ${fps}`)
  assert.deepEqual(resultOf(best), { score: 1000, medal: 'gold', perfect: best.beats.length, good: 0, missed: 0 } satisfies Result)
  const none = play(trial, el, () => null, fps)
  assert.equal(resultOf(none).score, 0)
  assert.equal(resultOf(none).medal, null)
  assert.ok(none.verdicts.every((v) => v === 'late' || v === 'lost'))
}
// a good press everywhere is a bronze, never a silver
for (const trial of TRIAL_IDS) {
  const r = play(trial, 'earth', () => -0.1)
  assert.deepEqual(verdicts(r), ['good'])
  assert.equal(scoreOf(r), 600)
  assert.equal(resultOf(r).medal, 'bronze')
}

// ---- the parry window is the game's own, with a little grace after the blow
{
  const at = (off: number): Verdict | undefined => {
    const r = startRun('parry', 'fire', 3)
    r.t = r.beats[0].at + off
    return pressRun(r, 'block')[0]?.verdict
  }
  assert.equal(at(-GUARD.perfectWindow + 0.001), 'perfect')
  assert.equal(at(-GUARD.perfectWindow - 0.01), 'good')
  assert.equal(at(-GUARD.parryWindow + 0.001), 'good')
  assert.equal(at(-GUARD.parryWindow - 0.01), 'early')
  assert.equal(at(TUNING.block.good.late - 0.001), 'good')
  assert.equal(at(TUNING.block.good.late + 0.01), 'late')
  assert.equal(at(-1), undefined)
}
// hammering the button wins nothing
for (const trial of TRIAL_IDS) for (const gap of [0.08, 0.13, 0.2]) {
  const r = startRun(trial, 'water', 11)
  for (let t = 0, next = 0; !runOver(r); t += 1 / 60) {
    stepRun(r, 1 / 60)
    if (t < next) continue
    next = t + gap
    pressRun(r, r.beats[Math.min(r.next, r.beats.length - 1)].act)
  }
  const { medal, score } = resultOf(r)
  assert.ok(medal !== 'gold' && medal !== 'silver', `${trial} every ${gap} s: ${score}`)
  if (trial === 'parry') assert.equal(medal, null)
}

// ---- a round of flips holds together
{
  const r = startRun('flip', 'air', 1)
  const before = r.beats.map((b) => b.at)
  r.t = r.beats[0].at + 0.1
  assert.deepEqual(pressRun(r, 'jump'), [{ beat: 0, verdict: 'good' }])
  // the rest of this round follows the jump, the next round does not
  for (const i of [1, 2, 3]) assert.ok(Math.abs(r.beats[i].at - before[i] - 0.1) < 1e-9)
  assert.equal(r.beats[4].at, before[4])
  // the wrong button ends the round
  r.t = r.beats[1].at
  assert.deepEqual(pressRun(r, 'strike').map((j) => j.verdict), ['wrong', 'lost', 'lost'])
  assert.equal(r.next, 4)
  assert.ok(!isHit('lost') && !isHit('wrong'))
}

// ---- medals
assert.deepEqual([0, MEDAL_AT.bronze - 1, MEDAL_AT.bronze, MEDAL_AT.silver, MEDAL_AT.gold, 1000].map(medalFor), [null, null, 'bronze', 'silver', 'gold', 'gold'])
assert.equal(coinsFor(null, 'gold'), MEDAL_COINS.bronze + MEDAL_COINS.silver + MEDAL_COINS.gold)
assert.equal(coinsFor('bronze', 'silver'), MEDAL_COINS.silver)
assert.equal(coinsFor('gold', 'bronze'), 0)
assert.equal(coinsFor(null, null), 0)

const EMPTY = { best: 0, medal: null }
for (const bad of [null, 7, 'x', [], { parry: 3, flow: { best: 'no', medal: 'platinum' }, flip: { best: Infinity } }]) {
  assert.deepEqual(normalizeRecords(bad), { parry: EMPTY, flow: EMPTY, flip: EMPTY })
}
assert.deepEqual(normalizeRecords({ parry: { best: 700, medal: null } }).parry, { best: 700, medal: 'silver' })
assert.deepEqual(normalizeRecords({ parry: { best: 100, medal: 'gold' } }).parry, { best: 100, medal: 'gold' })

{
  const got = (score: number): Result => ({ score, medal: medalFor(score), perfect: 0, good: 0, missed: 0 })
  const coins = (): number => getProgression().coins
  const start = coins()
  assert.deepEqual(award('parry', got(100)), { coins: 0, record: true, medal: false })
  assert.deepEqual(award('parry', got(500)), { coins: 10, record: true, medal: true })
  assert.equal(coins(), start + 10)
  // the same again pays nothing, a worse one takes nothing away
  assert.deepEqual(award('parry', got(500)), { coins: 0, record: false, medal: false })
  assert.deepEqual(award('parry', got(0)), { coins: 0, record: false, medal: false })
  assert.deepEqual(loadRecords().parry, { best: 500, medal: 'bronze' })
  // silver and gold at once
  assert.equal(award('parry', got(990)).coins, 40)
  assert.equal(coins(), start + 50)
  assert.deepEqual(JSON.parse(kept.get(MEDALS_KEY)!).parry, { best: 990, medal: 'gold' })
  assert.deepEqual(loadRecords().flow, EMPTY)
  // a device that stores nothing still pays each medal once
  full = true
  assert.equal(award('flow', got(700)).coins, 25)
  assert.equal(award('flow', got(700)).coins, 0)
  assert.equal(coins(), start + 75)
  full = false
}

// ---- at the yard
{
  const yard = yardOf([['Train Army', 10, 0], ['Blacksmith', 0, 0], ['Train Army', 10, 6]])
  assert.equal(yard.length, 2)
  const x = (d: number) => ({ x: 10 - d, z: 0 })
  assert.ok(atYard(yard, x(REACH.near - 0.1), false))
  assert.ok(!atYard(yard, x(REACH.near + 0.1), false))
  assert.ok(atYard(yard, x(REACH.near + 0.1), true))
  assert.ok(!atYard(yard, x(REACH.out + 0.1), true))
  const c: CityReport = { faction: 'tide', ready: true, failed: '', at: { x: 0, z: 0 }, defense: null, map: { open: false } }
  assert.ok(cityFree(c))
  for (const no of [{ ready: false }, { failed: 'x' }, { at: null }, { defense: {} }, { map: { open: true } }]) assert.ok(!cityFree({ ...c, ...no }))
}

// ---- the plugin on a page of a few pieces
{
  type Listener = (e: unknown) => void
  class El {
    className = ''
    id = ''
    textContent = ''
    hidden = false
    type = ''
    tabIndex = 0
    parentElement: El | null = null
    readonly children: El[] = []
    readonly on = new Map<string, Listener>()
    append(...all: (El | string)[]): void {
      for (const e of all) if (e instanceof El) {
        e.parentElement = this
        this.children.push(e)
      }
    }
    remove(): void {
      const l = this.parentElement?.children
      l?.splice(l.indexOf(this), 1)
      this.parentElement = null
    }
    addEventListener(type: string, f: Listener): void { this.on.set(type, f) }
    querySelector(): null { return null }
    getClientRects(): { length: number } { return { length: 1 } }
  }
  const head = new El()
  const root = new El()
  let inCity = false
  const dialogs: El[] = [root]
  const keys = new Map<string, Listener>()
  world.document = {
    head, createElement: () => new El(), querySelector: () => (inCity ? root : null), querySelectorAll: () => dialogs,
  }
  world.window = {
    addEventListener: (type: string, f: Listener) => void keys.set(type, f),
    removeEventListener: (type: string) => void keys.delete(type),
  }
  const { default: plugin, createDojoTrials } = await import('./register.ts')
  assert.equal(plugin.id, 'training-combos-dojo') // (its folder's name)

  const log: string[] = []
  let close = (): void => {}
  let loads = 0
  let fail = false
  class FakeDojo {
    constructor(faction: string, onClose: () => void) {
      log.push(`open ${faction}`)
      close = onClose
    }
    update(): void { log.push('update') }
    key(e: KeyboardEvent): void { log.push(`key ${e.code}`) }
    close(): void {
      log.push('close')
      close()
    }
  }
  const feature = createDojoTrials(() => {
    loads++
    return fail ? Promise.reject(new Error('offline')) : Promise.resolve({ Dojo: FakeDojo })
  })
  const report: CityReport = { faction: 'gale', ready: true, failed: '', at: { x: 50, z: 0 }, defense: null, map: { open: false } }
  let held = false
  const ctx = {
    get mode() { return inCity ? 'city' : 'menu' },
    hook(name: string, on?: boolean): unknown {
      if (name === 'cityHold') return void (held = !!on)
      return name === 'cityInfo' ? report : [['Train Army', 0, 0]]
    },
  } as unknown as FeatureContext
  const registry = new FeatureRegistry({ './training-combos-dojo/register.ts': { default: feature } })
  const errors: unknown[][] = []
  const { error } = console
  console.error = (...a: unknown[]) => void errors.push(a)
  const press = (code: string): boolean => {
    let taken = false
    keys.get('keydown')?.({ type: 'keydown', code, repeat: false, preventDefault() {}, stopImmediatePropagation() { taken = true } })
    return taken
  }
  const beat = (): void => registry.update(0.1)
  const settled = (): Promise<void> => new Promise((go) => setTimeout(go, 0))
  const button = (): El | undefined => root.children.find((e) => e.className === 'ebdt-near')

  registry.mount(ctx)
  assert.equal(head.children.length, 1)
  beat()
  assert.ok(!press('KeyG'), 'no city, no key')

  inCity = true
  beat()
  assert.equal(button()!.hidden, true)
  assert.ok(!press('KeyG'), 'too far away')
  report.at = { x: 1, z: 1 }
  beat()
  assert.equal(button()!.hidden, false)
  // something else is open over the city
  const other = new El()
  dialogs.push(other)
  assert.ok(!press('KeyG'))
  dialogs.pop()
  beat()

  assert.ok(!press('KeyE'))
  assert.ok(press('KeyG'))
  assert.ok(held && button()!.hidden)
  assert.ok(press('KeyG'), 'one at a time')
  await settled()
  assert.deepEqual([loads, log.join()], [1, 'open gale'])
  beat()
  assert.ok(press('Escape'), 'the city does not hear it')
  assert.equal(log.join(), 'open gale,update,key Escape')
  close()
  beat()
  assert.ok(!held)
  beat()
  assert.equal(button()!.hidden, false)
  assert.ok(!press('Escape'))

  // by its button; called off while it loads
  button()!.on.get('click')!({})
  assert.ok(held && press('Escape'))
  await settled()
  beat()
  beat()
  assert.ok(!held && feature.dojo === null)

  // its code does not come: the walk goes on, and it can be tried again
  fail = true
  assert.ok(press('KeyG'))
  await settled()
  beat()
  beat()
  assert.ok(!held && !button()!.hidden)
  assert.equal(errors.length, 1)
  fail = false

  // the city is left with a trial open
  press('KeyG')
  await settled()
  assert.ok(feature.dojo)
  inCity = false
  beat()
  assert.equal(log[log.length - 1], 'close')
  assert.ok(!held && !button() && feature.dojo === null)

  registry.dispose()
  assert.equal(head.children.length, 0)
  assert.equal(keys.size, 0)
  console.error = error
  assert.equal(errors.length, 1)
}

console.log('training-combos-dojo: all checks passed')

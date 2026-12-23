import assert from 'node:assert/strict'
import type { Done, Job, JobBaker } from './baker.ts'
import { RATE } from './dsp.ts'
import type { AnySound } from './make-sound.ts'
import { DRUMS, FORM, MENU_STEP, carries, themeNotes, type ThemeEvent, type ThemeNow } from './soundtrack-score.ts'
import { THEME_HZ, THEME_NOTES, THEME_NOTE_IDS, bakeTheme, type ThemeNote } from './soundtrack-sounds.ts'
import { THEME, THEME_GAIN, Soundtrack } from './soundtrack.ts'
import { SCALE, stepSeconds, type MatchMood } from '../game/score.ts'

const STEPS = FORM.length * 64
const DRUM_NOTES: readonly ThemeNote[] = ['war-drum', 'hand-drum', 'log-drum', 'rattle']
const at = (tension: number, state: MatchMood = 'even'): ThemeNow => ({ tension, state })
const all = (now: ThemeNow): ThemeEvent[] => Array.from({ length: STEPS }, (_, n) => themeNotes(n, now)).flat()
const count = (l: ThemeEvent[], ...notes: ThemeNote[]): number => l.filter((e) => notes.includes(e.note)).length

// ── the composition ──
{
  const calm = all(at(0))
  assert.equal(count(calm, 'hand-drum', 'log-drum', 'rattle'), 0, 'at rest only a far heartbeat')
  assert.ok(count(calm, 'war-drum') > 0 && count(calm, 'zither') > 20 && count(calm, 'flute', 'flute-short') > 10 && count(calm, 'drone') === FORM.length * 2 && count(calm, 'wind') > 0)
  assert.ok(calm.length / STEPS < 0.3, `calm is mostly space (${(calm.length / STEPS).toFixed(2)} notes a step)`)
  // deep first, light last, and never fewer drums as the fight grows
  let was = 0
  for (const t of [0, 0.2, 0.35, 0.5, 0.75, 1]) {
    const l = all(at(t))
    const drums = l.filter((e) => DRUM_NOTES.includes(e.note)).reduce((s, e) => s + e.vel, 0)
    assert.ok(drums > was, `louder drums at ${t}`)
    was = drums
    assert.equal(count(l, 'hand-drum') > 0, t > DRUMS.hand.from)
    assert.equal(count(l, 'rattle') > 0, t > DRUMS.rattle.from)
    for (const e of l) assert.ok(e.vel > 0 && e.vel <= 1 && e.rate > 0.3 && e.rate < 4.2 && e.steps >= 0, JSON.stringify(e))
  }
  // everything tuned is in the score's scale, whatever the mood
  for (const state of ['even', 'winning', 'losing', 'final'] as const) {
    assert.ok(carries(state))
    for (const e of all(at(0.55, state))) {
      if (e.note === 'zither' || e.note.startsWith('flute')) assert.ok(SCALE.some((hz) => Math.abs(hz / THEME_HZ - e.rate) < 1e-6))
    }
  }
  for (const state of ['storm', 'march', 'walls'] as const) assert.ok(!carries(state), 'they have their own music')
  assert.ok(count(all(at(0, 'final')), 'hand-drum') > 0, 'the last core is never calm')
  // the tunes keep inside their phrases, and it comes round
  for (const { zither = [], flute = [] } of FORM) for (const [p] of [...zither, ...flute]) assert.ok(p >= 0 && p < 64)
  assert.deepEqual(themeNotes(5 + STEPS, at(0.7)), themeNotes(5, at(0.7)))
  assert.deepEqual(themeNotes(NaN, at(1)), [])
  assert.ok(themeNotes(0, at(NaN)).length > 0)
}

// ── the instruments ──
const made = new Map<string, Float32Array>()
for (const id of THEME_NOTE_IDS) {
  for (let take = 0; take < THEME_NOTES[id].takes; take++) {
    const d = bakeTheme(id, take)
    made.set(`${id}/${take}`, d)
    assert.ok(d.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.96), `${id} never clips`)
    assert.ok(Math.abs(d[d.length - 1]) < 0.001 && Math.abs(d[0]) < 0.05, `${id} starts and ends without a click`)
  }
}
const bytes = [...made.values()].reduce((s, d) => s + d.length * 4, 0)
assert.ok(bytes < 6e6, `light enough for a phone (${(bytes / 1e6).toFixed(1)} MB)`)

// ── the mix: the whole of it, written out ──
function render(now: ThemeNow, step: number, k: number, from = 0, steps = 256): { peak: number; rms: number; low: number } {
  const out = new Float32Array(Math.ceil((steps * step + 10) * RATE))
  let turn = 0
  for (let n = 0; n < steps; n++) {
    for (const e of themeNotes(from + n, now)) {
      const d = made.get(`${e.note}/${turn++ % THEME_NOTES[e.note].takes}`)!
      const a = Math.round(n * step * RATE)
      const off = e.steps > 0 ? e.steps * step * RATE : Infinity
      const g = THEME_GAIN[e.note] * e.vel * k
      for (let i = 0; i * e.rate < d.length - 1; i++) out[a + i] += d[Math.floor(i * e.rate)] * g * (i > off ? Math.exp(-(i - off) / (0.3 * RATE)) : 1)
    }
  }
  let peak = 0
  let sum = 0
  let low = 0
  let lp = 0
  const len = Math.round(steps * step * RATE)
  for (let i = 0; i < len; i++) {
    peak = Math.max(peak, Math.abs(out[i]))
    sum += out[i] ** 2
    lp += (out[i] - lp) * 0.023 // about 120 Hz
    low += lp ** 2
  }
  return { peak, rms: Math.sqrt(sum / len), low: Math.sqrt(low / len) }
}
{
  const menu = render(at(0), MENU_STEP, THEME.menu)
  const calm = render(at(0), stepSeconds(at(0), 'water'), 1)
  const mid = render(at(0.45), stepSeconds(at(0.45), 'water'), 1)
  const hot = render(at(1), stepSeconds(at(1), 'fire'), 1)
  if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VERBOSE) console.log({ mb: bytes / 1e6, menu, calm, mid, hot })
  assert.ok(hot.peak < 0.3 && menu.peak < 0.3, 'far under full scale, so the fight has room over it')
  assert.ok(mid.rms > calm.rms && hot.rms > mid.rms * 1.1, 'it grows with the fight')
  assert.ok(hot.low > calm.low * 2, 'and it grows from the bottom')
  assert.ok(menu.rms > 0.008, 'the menus are not silent')
}

// ── in Web Audio (a stand-in that keeps the books) ──
{
  class P { v = 0; setValueAtTime(v: number): void { this.v = v } setTargetAtTime(v: number): void { this.v = v } }
  class N { gain = new P(); playbackRate = new P(); buffer: unknown = null; onended: unknown = null; connect(): void {} disconnect(): void {} start(): void {} stop(): void {} }
  const ctx = {
    currentTime: 0, state: 'running',
    createGain: () => new N(),
    createBufferSource: () => new N(),
    createBuffer: (_c: number, length: number, rate: number) => ({ duration: length / rate, getChannelData: () => new Float32Array(length) }),
  }
  let give: (() => void)[] = []
  const bake: JobBaker = <T extends AnySound>(list: Job<T>[], done: Done<T>) => { give = list.map((j) => () => done(j.id, j.take, new Float32Array(32000))) }
  let hidden = false
  const s = new Soundtrack(bake, () => hidden)
  const total = (): number => Object.values(s.played).reduce((a, b) => a + b, 0)
  assert.equal(s.step(0, 0, 0.2, 'even', 1), false, 'before the first tap the score plays its own')
  s.tick()
  s.attach(ctx as unknown as BaseAudioContext, new N() as unknown as AudioNode, false)
  assert.equal(s.step(0, 0, 0.2, 'even', 1), false, 'and until the notes are made')
  for (const g of give.splice(0, 3)) g()
  assert.ok(s.ready, 'three instruments are enough to begin')
  for (const g of give) g()
  const wait = (sec: number): void => { for (let i = 0; i < sec * 10; i++) { ctx.currentTime += 0.1; s.tick() } }
  wait(20)
  const menu = total()
  assert.ok(menu > 10 && !s.played['hand-drum'], 'the menus have music, and it is calm')
  // a match takes over the beat
  const t0 = ctx.currentTime
  for (let i = 0; i < 120; i++) { ctx.currentTime = t0 + i * 0.15; assert.equal(s.step(i, ctx.currentTime + 0.2, 0.15, 'even', 1), true); s.tick() }
  assert.equal(s.info().tension, 1)
  assert.equal(s.info().step, 120, 'one beat: nothing of its own beside it')
  assert.ok((s.played['hand-drum'] ?? 0) > 10)
  assert.equal(s.step(120, ctx.currentTime, 0.15, 'storm', 1), false, 'the Storm plays its own')
  // it is over: the sting alone, then calm again
  const end = total()
  wait(THEME.wait - 0.2)
  assert.equal(total(), end)
  wait(20)
  assert.ok(total() > end && s.info().tension === 0)
  // behind another tab
  hidden = true
  const away = total()
  wait(10)
  assert.equal(total(), away)
  hidden = false
  wait(10)
  assert.ok(total() > away && total() - away < 80, 'back, without hurrying to catch up')
}

console.log('soundtrack ok')

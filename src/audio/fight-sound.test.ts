import assert from 'node:assert/strict'
import type { Done, Job, JobBaker } from './baker.ts'
import type { AnySound } from './make-sound.ts'
import { CLASH, Clash } from './clash.ts'
import { RATE } from './dsp.ts'
import { BEDS, bedLevels } from './element-beds.ts'
import { FightSound } from './fight-sound.ts'
import { FIGHT_GAIN } from './fight-music.ts'
import { MOTIFS, fightNotes, type FightNote, type FightNow } from './fight-score.ts'
import { BED_IDS, BED_LOOP, SCORE_NOTES, SCORE_NOTE_IDS, VOICE_HZ, bakeScore } from './score-sounds.ts'
import { SCALE } from '../game/score.ts'

const ELS = ['earth', 'water', 'fire', 'air'] as const
const FPS = 60

// ── how hot the fight is ──
{
  const c = new Clash()
  let was = 0
  let jump = 0
  const go = (s: number, fighting: boolean, blow?: () => void): number => {
    for (let i = 0; i < s * FPS; i++) {
      if (blow && i % 24 === 0) blow()
      c.step(1 / FPS, fighting)
      jump = Math.max(jump, Math.abs(c.heat - was))
      was = c.heat
    }
    return c.heat
  }
  assert.equal(go(3, true), 0, 'nobody fights: quiet')
  assert.ok(go(6, true, () => c.add('swing')) <= CLASH.gain.swing[1] + 1e-9, 'hitting the air is no clash')
  c.reset()
  const hot = go(4, true, () => c.add('hit'))
  assert.ok(hot > 0.85, `blows drive it up (${hot.toFixed(2)})`)
  assert.ok(go(1.2, true) > 0.8, 'a breath between two blows changes nothing')
  assert.ok(go(12, true) < 0.05, 'apart for a while: calm again')
  go(4, true, () => c.add('hit'))
  assert.ok(go(1, false) < 0.85 && go(3.7, false) < 0.12, 'between rounds it is calm before the next one starts')
  c.add('big')
  assert.ok(go(1, false) < 0.12, 'and the winner\'s bow does not start it again')
  assert.ok(jump < 0.05, `never a step (${jump.toFixed(3)})`)
  c.step(NaN, true)
  assert.ok(Number.isFinite(c.heat))
}

// ── what is played ──
const now = (heat: number, o: Partial<FightNow> = {}): FightNow => ({ heat, mine: 'fire', foe: 'water', busy: false, ...o })
const bars = (f: FightNow, n = 8): FightNote[] => Array.from({ length: 16 * n }, (_, i) => fightNotes(i, f)).flat()
const count = (l: FightNote[], note: string): number => l.filter((e) => e.note === note).length
{
  assert.equal(bars(now(0)).length, 0, 'silent when nobody fights')
  assert.equal(bars(now(NaN)).length, 0)
  const heats = [0.1, 0.25, 0.45, 0.7, 1].map((h) => bars(now(h)))
  for (let i = 1; i < heats.length; i++) {
    const loud = (l: FightNote[]): number => l.reduce((s, e) => s + e.vel, 0)
    assert.ok(loud(heats[i]) > loud(heats[i - 1]), 'hotter is more')
  }
  assert.ok(count(heats[0], 'odaiko') === 16 && count(heats[0], 'rim') + count(heats[0], 'shime') + count(heats[0], 'chappa') === 0, 'first a heartbeat')
  assert.ok(count(heats[4], 'odaiko') > 40 && count(heats[4], 'shime') > 100 && count(heats[4], 'chappa') > 0)
  // each side sings in its own voice, and a duel has both
  for (const mine of ELS) {
    const l = bars(now(0.7, { mine, foe: mine === 'air' ? 'earth' : 'air' }))
    assert.ok(count(l, `voice-${mine}`) > 0 && count(l, `voice-${mine === 'air' ? 'earth' : 'air'}`) > 0)
    const alone = bars(now(0.7, { mine, foe: null }))
    assert.deepEqual([...new Set(alone.filter((e) => e.note.startsWith('voice')).map((e) => e.note))], [`voice-${mine}`])
    for (const e of [...l, ...alone]) if (e.note.startsWith('voice')) assert.ok(SCALE.some((hz) => Math.abs(hz / VOICE_HZ - e.rate) < 1e-6), 'in the score\'s scale')
    for (const p of MOTIFS[mine].phrases) for (const [at] of p) assert.ok(at >= 0 && at < 16)
  }
  for (const l of heats) for (const e of l) assert.ok(e.vel > 0 && e.vel <= 1 && e.late >= 0 && e.late < 1)
  // under the Storm's own drums the pulse keeps back
  const top = (l: FightNote[]): number => Math.max(...l.filter((e) => e.note === 'odaiko').map((e) => e.vel))
  assert.ok(top(bars(now(1, { busy: true }))) < top(bars(now(1))) * 0.7)
}

// ── how it is made ──
for (const id of SCORE_NOTE_IDS) {
  for (let t = 0; t < SCORE_NOTES[id].takes; t++) {
    const d = bakeScore(id, t)
    assert.ok(d.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.96), `${id} never clips`)
    assert.ok(Math.abs(d[d.length - 1]) < 0.001, `${id} ends without a click`)
  }
}
for (const id of BED_IDS) {
  const d = bakeScore(id)
  assert.equal(d.length, BED_LOOP.seconds * RATE)
  assert.ok(d.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.96), `${id} never clips`)
  // no seam: the step from the last sample to the first is like any other
  let step = 0
  for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
  assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, `${id} comes round without a click`)
  // and it neither swells nor sinks where it comes round
  const rms = (a: number, b: number): number => Math.sqrt(d.slice(a * RATE, b * RATE).reduce((s, x) => s + x * x, 0) / ((b - a) * RATE))
  const parts = [0, 1, 2, 3, 4, 5].map((s) => rms(s, s + 1))
  assert.ok(Math.max(...parts) / Math.min(...parts) < 1.9, `${id} is even (${parts.map((x) => x.toFixed(3)).join(' ')})`)
}

// ── the beds' levels ──
{
  const l = bedLevels('earth', 'water', 0)
  assert.ok(l.earth > l.water && l.water > 0 && l.fire === 0 && l.air === 0)
  assert.ok(bedLevels('earth', 'water', 1).earth > l.earth)
  assert.deepEqual(bedLevels(null, null, 1), { earth: 0, water: 0, fire: 0, air: 0 })
  assert.equal(bedLevels('fire', 'fire', 0).fire, bedLevels('fire', null, 0).fire, 'one element, one bed')
}

// ── in Web Audio (a stand-in that keeps the books) ──
{
  class P { v = 0; setValueAtTime(v: number): void { this.v = v } setTargetAtTime(v: number): void { this.v = v } }
  class N {
    gain = new P(); playbackRate = new P(); buffer: unknown = null; loop = false; started = -1; stopped = -1; to: unknown[] = []
    onended: (() => void) | null = null
    connect(n: unknown): void { this.to.push(n) }
    disconnect(): void { this.to.length = 0 }
    start(t: number): void { this.started = t }
    stop(t: number): void { this.stopped = t }
  }
  const src: N[] = []
  const ctx = {
    currentTime: 0,
    createGain: () => new N(),
    createBufferSource: () => { const n = new N(); src.push(n); return n },
    createBuffer: (_c: number, length: number, rate: number) => ({ duration: length / rate, getChannelData: () => new Float32Array(length) }),
  }
  const asked: string[] = []
  const bake: JobBaker = <T extends AnySound>(list: Job<T>[], done: Done<T>) => {
    for (const j of list) { asked.push(j.id); done(j.id, j.take, new Float32Array(3200)) }
  }
  const f = new FightSound(bake)
  f.step(0, 0, 0.15, 'even')
  f.attach(ctx as unknown as BaseAudioContext, new N() as unknown as AudioNode, new N() as unknown as AudioNode)
  assert.ok(f.info().ready)
  assert.ok(!asked.some((a) => a.startsWith('bed')), 'no bed before its element is on the field')
  const run = (s: number, fighting: boolean, hits: boolean): void => {
    for (let i = 0; i < s * FPS; i++) {
      ctx.currentTime += 1 / FPS
      if (hits && i % 20 === 0) f.heard('hit')
      f.update(1 / FPS, { mine: 'earth', foe: 'air', fighting })
      if (i % 9 === 0) f.step(i / 9, ctx.currentTime + 0.1, 0.15, 'even')
    }
  }
  run(1, false, false)
  assert.deepEqual(f.beds.running.sort(), ['air', 'earth'])
  assert.deepEqual(asked.filter((a) => a.startsWith('bed')).sort(), ['bed-air', 'bed-earth'])
  assert.equal(src.length, 2, 'only the beds: no drums before the round')
  assert.ok(src.every((n) => n.loop))
  const rest = f.info().beds.earth
  run(10, true, true)
  assert.ok(f.info().beds.earth > rest * 1.5)
  assert.ok((f.info().played.odaiko ?? 0) > 5 && (f.info().played['voice-earth'] ?? 0) > 0)
  for (const n of src.slice(2)) {
    const amp = (n.to[0] as N).gain.v
    assert.ok(amp > 0 && amp <= Math.max(...Object.values(FIGHT_GAIN)) && n.started >= 0)
  }
  run(6, false, false)
  const quiet = src.length
  run(4, false, false)
  assert.equal(src.length, quiet, 'between rounds the drums are silent')
  assert.ok(f.info().beds.earth < rest * 1.1)
  // another element takes over: the old bed goes, and after a while its loop too
  for (let i = 0; i < (BEDS.idle + 1) * FPS; i++) {
    ctx.currentTime += 1 / FPS
    f.update(1 / FPS, { mine: 'fire', foe: 'air', fighting: true })
  }
  assert.deepEqual(f.beds.running.sort(), ['air', 'fire'])
  f.stop()
  assert.deepEqual(f.beds.running, [])
  assert.ok(src.filter((n) => n.loop).every((n) => n.stopped > 0))
}

console.log('fight sound ok')

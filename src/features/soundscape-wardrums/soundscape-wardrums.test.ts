import assert from 'node:assert/strict'
import { MENU_STEP } from '../../audio/soundtrack-score.ts'
import type { MixVolumes } from '../../game/mix.ts'
import { MODES } from '../../game/modes.ts'
import { DrumClock, MusicBeat, PARTS, WAR, bandGain, easeTo, handAt, isSiege, matchIntensity, raidIntensity, type RaidNow } from './drums.ts'
import { DrumEngine, MOST, TRIM, type Bus } from './engine.ts'
import { BodyWatch, CastWatch, CountWatch, STREET, Street, foeGain } from './listen.ts'
import { DRUMS, FOLEY, RING, WHOOSH, lengthOf, type Recipe } from './recipes.ts'
import { SCORE_AHEAD, Soundscape, type Game } from './runtime.ts'

const near = (a: number, b: number, by: number, what = ''): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- the recipes: every number can be played, nothing drones on
const all: [string, Recipe][] = [...Object.entries(DRUMS), ...Object.entries(WHOOSH), ['parry', RING], ...Object.entries(FOLEY)]
for (const [id, r] of all) {
  const layers = [...(r.tones ?? []), ...(r.noises ?? [])]
  assert.ok(layers.length > 0, id)
  assert.ok(lengthOf(r) <= 2.5, `${id} is short`)
  for (const l of layers) {
    assert.ok(l.dur > 0 && l.gain > 0 && l.gain <= 1 && (l.attack ?? 0) < l.dur, `${id}: a layer that can be heard`)
    for (const hz of [l.from, l.to, 'via' in l ? l.via : undefined]) if (hz !== undefined) assert.ok(hz >= 20 && hz <= 12000, `${id}: ${hz} Hz`)
  }
}
// four elements told apart: embers and gravel are grit (one high, one low), whistles are narrow, the tide swells slowest
const grit = (r: Recipe): number => r.noises?.find((n) => n.source === 'grit')?.from ?? 0
assert.ok(grit(WHOOSH.fire) > 1.5 * grit(WHOOSH.earth) && grit(WHOOSH.earth) > 0)
assert.equal(grit(WHOOSH.water) + grit(WHOOSH.air), 0)
assert.ok(WHOOSH.air.noises!.some((n) => (n.q ?? 0) > 10) && !WHOOSH.water.noises!.some((n) => (n.q ?? 0) > 10))
assert.ok(WHOOSH.water.noises![0].attack! > Math.max(WHOOSH.fire.noises![0].attack!, WHOOSH.air.noises![0].attack!, WHOOSH.earth.noises![0].attack!))

// ---- how fierce
assert.deepEqual(Object.keys(MODES).filter(isSiege).sort(), ['assault', 'depth', 'siege', 'stand'])
assert.ok(!isSiege('duel') && !isSiege('trial2') && !isSiege('menu'))
assert.ok(matchIntensity({ state: 'even', tension: 0 }) < matchIntensity({ state: 'walls', tension: 0 }))
assert.ok(matchIntensity({ state: 'walls', tension: 0 }) < matchIntensity({ state: 'walls', tension: 0.5 }))
near(matchIntensity({ state: 'final', tension: 1 }), 1, 1e-9)
near(matchIntensity({ state: 'even', tension: NaN }), 0.1, 1e-9)
const raid = (o: Partial<RaidNow> = {}): RaidNow => ({ phase: 'wave', wave: 1, waves: 5, raiders: 6, gate: 1, ...o })
for (let w = 1; w < 5; w++) assert.ok(raidIntensity(raid({ wave: w })) < raidIntensity(raid({ wave: w + 1 })), `wave ${w + 1} is fiercer`)
assert.ok(raidIntensity(raid({ gate: 0.2 })) > raidIntensity(raid()), 'a failing gate')
assert.ok(raidIntensity(raid({ phase: 'rest' })) < raidIntensity(raid()))
for (const phase of ['held', 'lost'] as const) assert.equal(raidIntensity(raid({ phase })), 0)
assert.equal(raidIntensity(raid({ wave: 5, raiders: 99, gate: 0 })), 1)
near(easeTo(0, 1, 1), WAR.rise, 1e-9)
near(easeTo(1, 0, 1), 1 - WAR.fall, 1e-9)
assert.equal(easeTo(0.5, 0.51, 1), 0.51)

// ---- what is struck: more hands and louder the fiercer it is
for (const lines of Object.values(PARTS)) for (const { line } of lines) assert.ok(/^[1-9.]{16}$/.test(line), line)
const strokes = (k: number): number => {
  let n = 0
  for (let h = 0; h < 64; h++) handAt(h, k, (_d, hard) => (assert.ok(hard > 0 && hard <= 1), n++))
  return n
}
const steps = [0.1, 0.35, 0.5, 0.65, 0.9].map(strokes)
steps.forEach((n, i) => i && assert.ok(n > steps[i - 1], `strokes ${steps.join(' ')}`))
assert.equal(bandGain(0), 0)
assert.ok(bandGain(0.2) < bandGain(0.9))
handAt(-16, 0.1, (d) => assert.equal(d, 'great')) // (any hand can be asked for)

// ---- the music's beat is found from outside: a stand-in planner as game/music.ts and soundtrack.ts have it
function planner(dur: number, ahead: number, first = 0.07) {
  let step = 0
  let next = first
  let tick = 0.013
  return {
    at: (n: number) => first + n * dur,
    read(now: number): number {
      for (; tick <= now; tick += 0.1 + 0.004 * Math.sin(tick * 7)) while (next < tick + ahead) (next += dur), step++
      return step
    },
  }
}
for (const [dur, ahead] of [[0.131, 0.3], [0.187, 0.3], [MENU_STEP, 0.4]] as const) {
  const p = planner(dur, ahead)
  const beat = new MusicBeat()
  let t = 0
  assert.equal(beat.holds(0), false)
  for (; t < 12; t += 1 / 32) beat.hear(t, { step: p.read(t), dur, ahead })
  assert.ok(beat.holds(t))
  near(beat.at, p.at(beat.step), 0.036, `beat of ${dur}`)
  assert.equal(beat.holds(t + 2), false, 'music that stopped is not followed')
}

// ---- the clock: every hand once, in order, never in the past; from its own time to the music's and back
{
  const clock = new DrumClock()
  const p = planner(MENU_STEP, 0.4)
  const got: { hand: number; at: number; led: boolean }[] = []
  for (let t = 0; t < 20; t += 1 / 60) {
    if (t > 5 && t < 14) clock.beat.hear(t, { step: p.read(t), dur: MENU_STEP, ahead: 0.4 })
    clock.run(t, 0.5, (hand, at) => {
      assert.ok(at >= t - 1e-9 && at < t + WAR.ahead, 'planned a little ahead')
      got.push({ hand, at, led: clock.beat.holds(t) })
    })
  }
  const led = got.filter((g) => g.led)
  assert.ok(led.length > 50 && got.length - led.length > 40)
  led.forEach((g, i) => i && assert.equal(g.hand, led[i - 1].hand + 1, 'no hand is left out or struck twice'))
  for (const g of led.slice(24)) near(g.at, p.at(g.hand / 2), 0.036, 'on the music, two hands to a slow step')
  // a page that slept: it goes on, without the strokes in between
  let n = 0
  clock.run(60, 0.5, () => n++)
  assert.ok(n <= 2, `${n} strokes after a sleep`)
}

// ---- moves, parries, the foe, the street
{
  const w = new CastWatch()
  const at = (move: string | null, frame = 1, follow = false) => w.sees(move === null ? null : { move, frame, follow })
  assert.deepEqual([at(null), at('slab-shot'), at('slab-shot', 9), at('slab-shot', 2), at('slab-shot', 12, true), at('slab-shot', 15, true)], [false, true, false, true, true, false])
  assert.deepEqual([at('dodge'), at('break-free'), at('water-jet'), at(null), at('water-jet')], [false, false, true, false, true])
  const c = new CountWatch('x')
  assert.deepEqual([c.sees({ x: 7 }), c.sees({ x: 7 }), c.sees({ x: 9 }), c.sees({})], [0, 0, 2, 0], 'what was before is not news')
  c.forget()
  assert.equal(c.sees({ x: 5 }), 0)
  // a body is asked about only when it begins something
  const b = new BodyWatch()
  const body = { animator: { playing: '', motion: { shown: { t: 0 } } } }
  const does = (playing: string, t: number) => { Object.assign(body.animator, { playing }); body.animator.motion.shown.t = t; return b.begins(body) }
  assert.deepEqual([does('', 0.4), does('', 0.1), does('a', 0), does('a', 0.1), does('a', 0.5), does('a', 0.02), does('b', 0.04), does('', 3), b.begins(null)], [false, false, true, false, false, true, true, true, false])

  assert.ok(foeGain(2, 0) > foeGain(12, 5) && foeGain(12, 5) > 0)
  assert.equal(foeGain(40, 0), 0)
  assert.equal(foeGain(NaN, 0), 0)

  let seed = 1
  const street = new Street(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
  const heard: { id: string; t: number }[] = []
  for (let t = 0; t < 900; t += 0.1) {
    const s = street.step(0.1)
    if (!s) continue
    assert.ok(Math.abs(s.pan) <= 0.8 && s.gain <= 1)
    heard.push({ id: s.id, t })
  }
  assert.equal(new Set(heard.map((h) => h.id)).size, Object.keys(FOLEY).length, 'all of them come')
  heard.forEach((h, i) => {
    if (!i) return
    assert.notEqual(h.id, heard[i - 1].id, 'never the same twice running')
    assert.ok(h.t - heard[i - 1].t >= STREET.gap[0] - 0.2)
  })
}

// ---- the engine, on a stand-in for Web Audio
class Param {
  value = 0
  times: number[] = []
  setValueAtTime(v: number, t: number) { return this.on(v, t) }
  linearRampToValueAtTime(v: number, t: number) { return this.on(v, t) }
  exponentialRampToValueAtTime(v: number, t: number) { return assert.ok(v > 0, 'no exponential ramp to nothing'), this.on(v, t) }
  setTargetAtTime(v: number, t: number) { return this.on(v, t) }
  private on(v: number, t: number) {
    assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= (this.times.at(-1) ?? 0), 'a time after the last one')
    this.times.push(t)
    this.value = v
    return this
  }
}
class Node_ {
  gain = new Param()
  frequency = new Param()
  Q = new Param()
  pan = new Param()
  threshold = new Param()
  ratio = new Param()
  buffer: unknown = null
  type = ''
  loop = false
  onended: (() => void) | null = null
  started = -1
  stopped = -1
  to: unknown = null
  connect(n: unknown) { return (this.to = n) }
  gone = false
  disconnect() { this.gone = true }
  start(t: number) { this.started = t }
  stop(t: number) { assert.ok(t > this.started && this.started >= 0), (this.stopped = t) }
}
class FakeContext {
  state = 'running'
  currentTime = 0
  sampleRate = 8000
  destination = {}
  made: Node_[] = []
  gains: Node_[] = []
  createBuffer(_c: number, n: number, rate: number) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d } }
  private node() { const n = new Node_(); this.made.push(n); return n }
  createGain() { const n = this.node(); this.gains.push(n); return n }
  createOscillator() { return this.node() }
  createBufferSource() { return this.node() }
  createBiquadFilter() { return this.node() }
  createStereoPanner() { return this.node() }
  /** goes on to `t`, and ends what is over */
  to(t: number) { this.currentTime = t; for (const n of this.made) if (n.onended && n.stopped <= t) { n.onended(); n.onended = null } }
}
const LOUD: MixVolumes = { masterVolume: 1, musicVolume: 1, sfxVolume: 1, ambienceVolume: 1, voiceVolume: 1, masterOn: true, musicOn: true, sfxOn: true }
/** The game's sound: nothing before the first tap, then one context and one mixer. */
const setUp = () => {
  const g = { ctx: null as FakeContext | null, pre: new Node_() }
  const engine = new DrumEngine({ getContext: () => g.ctx, getMixer: () => g.ctx && { pre: g.pre } } as unknown as Bus)
  const tap = (): FakeContext => (g.ctx = new FakeContext())
  return { g, tap, engine }
}
{
  const { g, tap, engine } = setUp()
  engine.setLevels(LOUD, false)
  assert.equal(engine.play('parry', RING, 'effects'), false)
  assert.equal(engine.running, false, 'nothing before the first tap')
  const ctx = tap()
  assert.equal(engine.running, true)
  assert.deepEqual(ctx.gains.slice(0, 3).map((n) => n.to), [g.pre, g.pre, g.pre], 'ahead of the one limiter')
  near(ctx.gains[0].gain.value, TRIM.music, 1e-9, 'levels set before the tap hold')
  for (const [id, r] of all) {
    assert.equal(engine.play(id, r, 'effects', { rate: 1.1, pan: 0.3 }), true, id)
    ctx.to(ctx.currentTime + 4)
  }
  assert.equal(engine.info().voices, 0, 'all cleared away')
  for (let i = 0; i < MOST + 5; i++) engine.play('great', DRUMS.great, 'music')
  assert.equal(engine.info().voices, MOST)
  ctx.to(ctx.currentTime + 4)

  // the switches and mute
  const heard = (v: Partial<MixVolumes>, muted = false) => {
    engine.setLevels({ ...LOUD, ...v }, muted)
    const got = (['music', 'effects', 'ambience'] as const).filter((g) => engine.play('stick', DRUMS.stick, g))
    ctx.to(ctx.currentTime + 1)
    return got.join(' ')
  }
  assert.equal(heard({}), 'music effects ambience')
  assert.equal(heard({ musicOn: false }), 'effects ambience')
  assert.equal(heard({ sfxOn: false }), 'music ambience')
  assert.equal(heard({ ambienceVolume: 0 }), 'music effects')
  assert.equal(heard({ masterOn: false }), '')
  assert.equal(heard({}, true), '')
  assert.deepEqual(ctx.gains.slice(0, 3).map((g) => g.gain.value), [0, 0, 0], 'what still rings is silenced too')

  // while the game's sound sleeps nothing is planned into it
  engine.setLevels(LOUD, false)
  ctx.state = 'suspended'
  assert.equal(engine.running, false)
  assert.equal(engine.play('great', DRUMS.great, 'music'), false)
  ctx.state = 'running'
  assert.equal(engine.play('great', DRUMS.great, 'music'), true)
  engine.dispose()
  assert.ok(ctx.gains.slice(0, 3).every((n) => n.gone), 'out of the mixer')
  assert.equal(ctx.state, 'running', 'the context is the game\'s own')
  assert.equal(engine.play('parry', RING, 'effects'), false)
}

// ---- all of it against a stand-in for the game
{
  const { g: sound, tap, engine } = setUp()
  const sounds: Record<string, number> = {}
  const g = {
    phase: 'menu', mode: 'menu', element: 'fire' as const, paused: false, muted: false,
    me: { el: 'fire', move: null as string | null, frame: 0, follow: false, x: 0, z: 0 },
    foe: null as null | { el: string; move: string | null; frame: number; follow: boolean; x: number; z: number },
    mood: { state: 'walls', tension: 0.6 },
    raid: null as RaidNow | null,
  }
  const hooks: Record<string, () => unknown> = {
    musicInfo: () => ({ playing: true, mood: g.mood }),
    trial2Info: () => (asked++, { on: true, me: { ...g.me }, foe: g.foe }),
    cityRaid: () => (g.raid ? { report: () => g.raid } : null),
    cityInfo: () => ({ faction: 'gale' }),
  }
  const ctx = {
    get phase() { return g.phase }, get mode() { return g.mode }, get element() { return g.element }, get paused() { return g.paused },
    hook: <T,>(name: string): T => (assert.ok(hooks[name], `hook ${name}`), hooks[name]() as T),
  }
  // the bodies: each shows the move it does
  const body = (of: () => { move: string | null; frame: number } | null) => ({ animator: { get playing() { return of()?.move ?? '' }, motion: { shown: { get t() { return (of()?.frame ?? 0) / 30 } } } } })
  const bodies = { me: body(() => g.me), foe: body(() => g.foe) }
  const game: Game = { get muted() { return g.muted }, tally: sounds, music: { ready: false, alone: false, step: 0 }, bodies: () => bodies }
  let asked = 0
  const s = new Soundscape(ctx, engine, () => LOUD, game)
  const run = (seconds: number): Record<string, number> => {
    const was = { ...engine.played }
    for (let t = 0; t < seconds; t += 1 / 60) {
      sound.ctx?.to(sound.ctx.currentTime + 1 / 60)
      s.update(1 / 60)
    }
    return Object.fromEntries(Object.entries(engine.played).map(([k, n]) => [k, n - (was[k] ?? 0)] as const).filter(([, n]) => n > 0))
  }
  const go = (mode: string, phase: string) => {
    Object.assign(g, { mode, phase })
    s.onModeChange()
  }
  assert.deepEqual(run(1), {}, 'nothing before a tap')
  tap()
  assert.deepEqual(run(20), {}, 'the menu is left alone')

  go('siege', 'intro')
  assert.deepEqual(run(2), {}, 'not before it begins')
  g.phase = 'play'
  const first = run(8)
  assert.ok(first.great > 5 && first.frame > 5 && first.stick > 5, JSON.stringify(first))
  assert.ok(asked <= 1, `nobody does anything: asked ${asked} times in 8 s`)
  g.me.move = 'fire-jab'
  assert.equal(run(0.3)['cast-fire'], 1)
  g.me.frame = 20
  assert.deepEqual(Object.keys(run(0.3)).filter((k) => k.startsWith('cast')), [], 'once a move')
  g.me.frame = 1
  assert.equal(run(1 / 60)['cast-fire'], 1, 'the same one again, heard in the same frame')
  g.foe = { el: 'water', move: 'water-jet', frame: 1, follow: false, x: 6, z: 0 }
  assert.equal(run(0.2)['cast-water'], 1)
  g.foe = { ...g.foe, move: 'ice-spikes', x: 60 }
  assert.equal(run(0.2)['cast-water'], undefined, 'too far off')
  g.paused = true
  run(0.2)
  assert.deepEqual(run(3), {}, 'a pause is quiet')
  g.paused = false
  g.muted = true
  run(0.3)
  assert.deepEqual(run(3), {}, 'mute')
  g.muted = false

  go('duel', 'play')
  g.me.move = 'fire-axe'
  const duel = run(5)
  assert.equal(duel['cast-fire'], 1)
  assert.ok(!duel.great, 'no war drums in a duel')

  // the city: the street, then the raid in its place
  go('city', 'menu')
  const street = run(40)
  assert.ok(Object.keys(street).length >= 2 && Object.keys(street).every((k) => k in FOLEY), JSON.stringify(street))
  g.raid = raid({ wave: 4 })
  sounds['el:blade/me'] = 5
  run(3)
  sounds['el:blade/me']++
  const war = run(6)
  assert.equal(war['cast-air'], 1, 'the city\'s own element is thrown')
  assert.ok(war.great > 5 && !Object.keys(war).some((k) => k in FOLEY), JSON.stringify(war))
  g.raid = raid({ phase: 'held' })
  run(8)
  assert.ok(!run(3).great, 'won: the drums have died away')
  assert.ok(asked < 20, `asked ${asked} times in all`)
  engine.dispose()
}

// ---- the score keeps its own number to itself: if it is changed, this tells
{
  const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(p: URL, e: string): string }
  const music = readFileSync(new URL('../../game/music.ts', import.meta.url), 'utf8')
  assert.equal(Number(/SCHEDULE_AHEAD_SEC = ([\d.]+)/.exec(music)?.[1]), SCORE_AHEAD)
}

console.log('soundscape-wardrums: ok')

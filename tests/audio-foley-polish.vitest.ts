// Sound under the hands and the feet: steps that go with the boots at every speed, one push under a move, few voices at
// once, one AudioContext and one limiter for all of it, nothing made while nothing happens, and levels that are still
// there after a reload. In the running game: src/features/combat-hit-feel-audio-polish/lab/check.cjs, PART=steps.
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RATE } from '../src/audio/dsp.ts'
import { AudioBus } from '../src/game/audio.ts'
import { footSound, paceFor } from '../src/game/footsteps.ts'
import { TRACKS } from '../src/game/tracks.ts'
import { WarDrums } from '../src/features/city-sound-mixer/drums.ts'
import { FOLEY, FOLEY_IDS, FoleySound, bakeFoley } from '../src/features/combat-hit-feel-audio-polish/foley.ts'
import { Footfalls, type Body } from '../src/features/combat-hit-feel-audio-polish/footfalls.ts'
import { CAP, CAST, CastGate, CUES } from '../src/features/combat-hit-feel-audio-polish/rules.ts'
import { HitSound, type Bus } from '../src/features/combat-hit-feel-audio-polish/sound.ts'
import { Contact, Prints, STEP, cycleAt, everyAt, newTread, treadAt } from '../src/features/combat-hit-feel-audio-polish/steps.ts'

const FOLDERS = ['city-sound-mixer', 'combat-hit-feel-audio-polish', 'soundscape-wardrums', 'warrior-audio'] as const
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ---- a stand-in for Web Audio that counts what hangs in it ----

class Node_ {
  gain = { value: 0 }
  pan = { value: 0 }
  buffer: { duration: number } | null = null
  onended: (() => void) | null = null
  at = -1
  to: Node_ | null = null
  connect(o: Node_): Node_ { return (this.to = o) }
  disconnect(): void { this.to = null }
  start(t: number): void { this.at = t }
}
class Context {
  state = 'running'
  currentTime = 1
  sources: Node_[] = []
  gains: Node_[] = []
  createBuffer(_c: number, n: number, rate: number) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d } }
  createBufferSource() { const s = new Node_(); this.sources.push(s); return s }
  createGain() { const g = new Node_(); this.gains.push(g); return g }
  createStereoPanner() { return new Node_() }
  /** goes on to `t`; what is over by then ends */
  to(t: number): void {
    this.currentTime = t
    for (const s of this.sources) if (s.onended && s.at + s.buffer!.duration <= t) { s.onended(); s.onended = null }
  }
  get sounding(): number { return this.sources.filter((s) => s.onended).length }
}
const sound = () => {
  const ctx = new Context()
  const out = new Node_()
  const bus = { muted: false, getContext: () => ctx, output: () => out }
  return { ctx, out, bus: bus as typeof bus & Bus }
}

// ---- somebody who walks: two boots, lifted and set down as often as a person's at that speed ----

class Legs {
  readonly body: Body
  x = 0
  falls = 0
  private readonly root = new THREE.Object3D()
  private readonly boots = [0, 1].map(() => ({ ball: new THREE.Object3D() }))
  private readonly from = [0, 0]
  private readonly swings = [false, false]
  private phase = 0
  constructor() {
    const touched = { boots: this.boots }
    this.body = { root: this.root, animator: { touching: () => touched } }
  }
  walk(v: number, dt: number): void {
    this.x += v * dt
    this.phase += v > 0 ? dt / cycleAt(v) : 0
    this.root.matrixWorld.makeTranslation(this.x, 0, 0)
    this.boots.forEach(({ ball }, i) => {
      const p = (this.phase + i * 0.5) % 1
      const at = ball.matrixWorld.elements
      const swing = v > 0 && p < 0.4
      if (swing && !this.swings[i]) this.from[i] = at[12]
      if (!swing && this.swings[i]) this.falls++
      this.swings[i] = swing
      // off the ground for four tenths of the way round, to where the body will be; then it stands
      const k = p / 0.4
      const to = this.x + v * cycleAt(v) * (0.3 + (0.4 - p))
      if (swing) ball.matrixWorld.makeTranslation(this.from[i] + (to - this.from[i]) * k * k * (3 - 2 * k), 0.1, 0)
    })
  }
}

describe('a step at every speed', () => {
  it('is a soft heel and then the toes at a slow walk, one crisp fall at a run', () => {
    const slow = treadAt(1.2, false, newTread())
    const jog = treadAt(4.4, false, newTread())
    const sprint = treadAt(9.6, true, newTread())
    expect(slow.step).toBeLessThan(0.5)
    expect(slow.roll).toBeGreaterThan(0.6)
    expect(slow.rollAt).toBeGreaterThan(0.1)
    expect(slow.tap).toBe(0)
    expect([jog.roll, jog.push]).toEqual([0, 0])
    expect(jog.tap).toBeGreaterThan(0.5)
    expect(jog.step).toBe(1)
    expect(sprint.step).toBeGreaterThan(jog.step)
    expect(sprint.push).toBeGreaterThan(0)
  })

  it('changes gradually, and is never softer for going faster', () => {
    let last = treadAt(0.6, false, newTread())
    for (let v = 0.62; v < 9; v += 0.02) {
      const now = treadAt(v, false, newTread())
      for (const k of ['step', 'armour', 'cloth', 'tap'] as const) {
        expect(now[k]).toBeGreaterThanOrEqual(last[k])
        expect(now[k] - last[k]).toBeLessThan(0.03)
      }
      expect(now.roll).toBeLessThanOrEqual(last.roll)
      expect(now.rollAt).toBeLessThanOrEqual(last.rollAt)
      last = now
    }
  })

  it.each([30, 60, 120])('a boot is heard once each time it comes down, at %i frames a second', (hz) => {
    for (const v of [1.2, 2.5, 5, 9]) {
      const legs = new Legs()
      const c = new Contact()
      const at = legs.body.animator.touching().boots[0].ball.matrixWorld.elements
      let n = 0
      for (let i = 0; i < 20 * hz; i++) {
        legs.walk(v, 1 / hz)
        if (c.step(1 / hz, at[12], at[14], v)) n++
      }
      expect(Math.abs(n - legs.falls / 2), `${v} m/s`).toBeLessThanOrEqual(1.5)
    }
  })

  it('a slide, a ride and a push have no steps in them', () => {
    const c = new Contact()
    let n = 0
    for (let i = 0; i < 120; i++) if (c.step(1 / 60, i * 0.15, 0, 9)) n++
    expect(n).toBe(0)
  })

  it('others: footprints every 0.8 m are thinned to a person\u2019s stride, each walker by themselves', () => {
    expect([1, 5, 10].map(everyAt)).toEqual([1, 2, 3])
    const p = new Prints(24)
    const heard = [0, 0]
    let told = 0
    for (let t = 0, a = 0, b = 0; t < 20; t += 1 / 60) {
      a += 9.5 / 60
      b += 1.2 / 60
      if (a >= TRACKS.stride) { a -= TRACKS.stride; told++; if (p.heard(9.5 * t, 0, t)) heard[0]++ }
      if (b >= TRACKS.stride) { b -= TRACKS.stride; if (p.heard(1.2 * t, 30, t)) heard[1]++ }
    }
    expect(told / 20).toBeGreaterThan(11)
    expect(heard[0] / 20).toBeGreaterThan(3)
    expect(heard[0] / 20).toBeLessThan(4.5)
    expect(heard[1] / 20).toBeGreaterThan(1.2)
  })
})

describe('the player\u2019s steps in a match', () => {
  let bus: AudioBus
  let legs: Legs
  let steps: Footfalls
  let seen: Body | null
  const plain = AudioBus.prototype.footstep
  const count = (): number => Object.entries(bus.tally).filter(([k]) => k.startsWith('step:')).reduce((n, [, v]) => n + v, 0)
  /** The game: a print each 0.8 m, and a frame. Returns steps heard and boots set down. */
  const go = (v: number, seconds: number, hz = 60): { heard: number; falls: number; told: number } => {
    const was = [count(), legs.falls]
    let told = 0
    let walked = 0
    for (let i = 0; i < seconds * hz; i++) {
      legs.walk(v, 1 / hz)
      walked += v / hz
      if (walked >= TRACKS.stride) {
        walked -= TRACKS.stride
        told++
        bus.footstep(footSound('grass', paceFor(v, 7.3), true, false))
      }
      steps.update(1 / hz, true)
    }
    return { heard: count() - was[0], falls: legs.falls - was[1], told }
  }

  beforeEach(() => {
    bus = new AudioBus()
    legs = new Legs()
    seen = legs.body
    steps = new Footfalls(sound().bus, () => seen)
    // (it finds the body, and a boot comes down)
    go(3, 2)
  })
  afterEach(() => steps.dispose())

  it.each([[1.5, 60], [4, 60], [7.3, 60], [9.6, 60], [1.5, 30], [9.6, 30]])('at %f m/s and %i frames a second they are the boots\u2019', (v, hz) => {
    go(v, 0.6, hz)
    const { heard, falls } = go(v, 10, hz)
    expect(Math.abs(heard - falls)).toBeLessThanOrEqual(1)
    expect(heard / 10).toBeLessThan(4)
  })

  it('a sprint is no longer twelve clicks a second', () => {
    go(9.6, 0.6)
    const { heard, told } = go(9.6, 5)
    expect(told / 5).toBeGreaterThan(11)
    expect(heard).toBeLessThan(told / 3)
  })

  it('without a body to look at the prints are thinned instead', () => {
    seen = null
    go(0, 1)
    seen = { root: legs.body.root, animator: { touching: () => ({ boots: [] }) } }
    go(9.6, 1)
    const { heard } = go(9.6, 10)
    expect(heard / 10).toBeGreaterThan(3)
    expect(heard / 10).toBeLessThan(4.5)
  })

  it('a landing and a roll have the ground to themselves, a turn on the spot stays the game\u2019s', () => {
    go(5, 1)
    const n = count()
    bus.footstep(footSound('grass', 'roll', true, false))
    expect(count()).toBe(n + 1)
    go(5, STEP.rolled - 0.05)
    expect(count()).toBe(n + 1)
    go(0, 1)
    const still = count()
    bus.footstep(footSound('stone', 'walk', true, false))
    expect(count()).toBe(still + 1)
  })

  it('legs that go on in the air are not heard', () => {
    go(6, 1)
    const n = count()
    for (let i = 0; i < 60; i++) {
      legs.walk(6, 1 / 60)
      steps.update(1 / 60, true)
    }
    expect(count() - n).toBeLessThanOrEqual(1)
  })

  it('leaves the game as it was', () => {
    expect(AudioBus.prototype.footstep).not.toBe(plain)
    steps.dispose()
    expect(AudioBus.prototype.footstep).toBe(plain)
  })

  it('softens the city\u2019s slow walk and hands its numbers back untouched', () => {
    const heard: number[] = []
    class City { step(_on: string, s: { loud: number }): void { heard.push(s.loud) } }
    const own = City.prototype.step
    const f = new Footfalls(sound().bus, () => null, City)
    const s = { hard: 0.2, loud: 0.5 }
    new City().step('stone', s)
    s.hard = 1
    new City().step('stone', s)
    expect(heard[0]).toBeLessThan(0.4)
    expect(heard[1]).toBe(0.5)
    expect(s.loud).toBe(0.5)
    f.dispose()
    expect(City.prototype.step).toBe(own)
  })
})

describe('few voices, none of them left hanging', () => {
  it('what is made for the feet is short and never over full', () => {
    for (const id of FOLEY_IDS) {
      const d = bakeFoley(id, 0)
      expect(d.length / RATE).toBeLessThan(0.2)
      expect(Math.max(...d.map(Math.abs))).toBeLessThanOrEqual(0.95)
      expect(Math.abs(d[d.length - 1])).toBeLessThan(0.01)
    }
  })

  it('a minute of the wildest running and fighting', () => {
    const { ctx, bus } = sound()
    const feet = new FoleySound(bus)
    const hits = new HitSound(bus)
    for (let i = 0; i < 60; i++) feet.prepare(), hits.prepare()
    expect([feet.ready, hits.ready]).toEqual([true, true])
    let most = 0
    for (let f = 0; f < 3600; f++) {
      ctx.to(1 + f / 60)
      for (const id of FOLEY_IDS) feet.play(id, 1, 0.1)
      for (const id of CUES) hits.play(id)
      most = Math.max(most, ctx.sounding)
    }
    expect(most).toBeLessThanOrEqual(FOLEY.voices + CAP.voices)
    ctx.to(1000)
    expect(ctx.sounding).toBe(0)
    expect(ctx.gains.every((g) => g.to === null)).toBe(true)
  })

  it('nothing is planned while it is muted, asleep or taken away', () => {
    const { ctx, bus } = sound()
    const feet = new FoleySound(bus)
    for (let i = 0; i < 30; i++) feet.prepare()
    for (const state of ['suspended', 'interrupted', 'closed']) {
      ctx.state = state
      expect(feet.play('push', 1)).toBe(false)
    }
    ctx.state = 'running'
    bus.muted = true
    expect(feet.play('push', 1)).toBe(false)
    expect(ctx.sources).toHaveLength(0)
  })

  it('a move lets go once, whatever it is made of, and a blow on the player is not a move of theirs', () => {
    const g = new CastGate()
    expect((['ignite', 'fire-burst', 'flame', 'thunderbolt', 'fire-crescent'] as const).map((c) => g.ask(c, 1, 5, 'flame'))).toEqual(['cast-flame', null, null, null, null])
    expect(g.ask('wave', 1, 5 + CAST.gap, 'tide')).toBe('cast-tide')
    expect(g.ask('groan', 0.2, 6, 'stone')).toBeNull()
    expect(g.ask('crumble', 1, 6, 'stone')).toBeNull()
    g.struck(7)
    expect(g.ask('blade', 1, 7.05, 'gale')).toBeNull()
    // (a swing that every element's moves have)
    expect(g.ask('blade', 1, 7.2, 'stone')).toBe('cast-stone')
  })

  it('all four sound features play through the game\u2019s one context and one limiter', () => {
    for (const folder of FOLDERS) {
      for (const file of readdirSync(new URL(`../src/features/${folder}`, import.meta.url)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
        const text = read(`src/features/${folder}/${file}`)
        expect(text, `${folder}/${file}`).not.toMatch(/new \w*AudioContext|audioContextClass|createDynamicsCompressor|\.destination/)
      }
    }
  })
})

describe('levels are there after a reload', () => {
  class Store {
    kept = new Map<string, string>()
    getItem(k: string): string | null { return this.kept.get(k) ?? null }
    setItem(k: string, v: string): void { this.kept.set(k, v) }
    removeItem(k: string): void { this.kept.delete(k) }
  }
  let store: Store
  beforeEach(() => {
    store = new Store()
    vi.stubGlobal('localStorage', store)
    vi.stubGlobal('window', { localStorage: store })
    vi.resetModules()
  })
  afterEach(() => vi.unstubAllGlobals())
  const saved = async (values: unknown) => {
    store.setItem('eb_settings', typeof values === 'string' ? values : JSON.stringify(values))
    vi.resetModules()
    return (await import('../src/game/settings.ts')).getSettings()
  }

  it('Master, Effects, Ambience and the picture quality', async () => {
    const mine = { version: 2, masterVolume: 0.35, sfxVolume: 0, ambienceVolume: 0.62, musicOn: false, quality: 'low' }
    expect(await saved(mine)).toMatchObject({ masterVolume: 0.35, sfxVolume: 0, ambienceVolume: 0.62, musicOn: false, quality: 'low' })
  })

  it('what is broken or out of bounds never makes it silent or too loud', async () => {
    const plain = await saved('{')
    expect(await saved({ version: 2, masterVolume: 'loud', sfxVolume: null, quality: 'ultra' })).toEqual(plain)
    expect((await saved({ version: 2, masterVolume: 40 })).masterVolume).toBeLessThanOrEqual(1)
  })

  it('the drums\u2019 own level, and the mute button', async () => {
    const modules = { '../soundscape-wardrums/engine.ts': { DrumEngine: { prototype: { setLevels() {}, play: () => true } } } }
    const first = new WarDrums(store, modules)
    first.set(0.3)
    first.dispose()
    expect(new WarDrums(store, modules).level).toBe(0.3)
    const { AudioBus: Fresh } = await import('../src/game/audio.ts')
    expect(new Fresh().muted).toBe(false)
    new Fresh().toggle()
    expect(new Fresh().muted).toBe(true)
  })
})

describe('house rules', () => {
  const MINE = [
    ...['foley', 'footfalls', 'steps', 'cues', 'rules', 'sound', 'register'].map((f) => `src/features/combat-hit-feel-audio-polish/${f}.ts`),
    ...['engine', 'runtime', 'listen', 'register'].map((f) => `src/features/soundscape-wardrums/${f}.ts`),
    ...['combat-hit-feel-audio-polish', 'soundscape-wardrums'].map((f) => `src/features/${f}/README.md`),
  ]
  it('no button, nothing on the page, no borrowed words', () => {
    // (put together here, so that this file does not say them either)
    const words = new RegExp(['ava' + 'tar', 'ben' + 'd(er|ing)?s?\\b'].join('|'), 'i')
    for (const f of MINE) {
      const text = read(f)
      expect(text, f).not.toMatch(words)
      expect(text, f).not.toMatch(/createElement|innerHTML/)
    }
  })
})

// Plain node tests of the four, which no script ran but this one. They count the bytes a frame leaves behind, too.
describe('the sound features\u2019 own tests', () => {
  it.concurrent.each(FOLDERS)('%s', async (name) => {
    await new Promise<void>((done, fail) =>
      execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/${name}/${name}.test.ts`], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
  }, 120_000)
})

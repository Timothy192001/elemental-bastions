// Duel stand voices, without a sound card: the crowd's real mood (arena-crowd-atmosphere's CrowdMood) on the Duel's real
// stands, and a sink that writes down what it is told. Mute, the Voices slider, pause, a rematch and a court without people.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { AudioBus } from '../src/game/audio.ts'
import { useMap } from '../src/game/maps.ts'
import { falloff } from '../src/game/mix.ts'
import { ruinAt } from '../src/game/ruins.ts'
import { surfaceAt } from '../src/game/terrain.ts'
import { CrowdMood, PEOPLE, SIDES, layBays, seatPeople } from '../src/features/arena-crowd-atmosphere/rules.ts'
import plugin from '../src/features/astra-duel-stand-voices/register.ts'
import { Sections, StandVoices, VOICE, heard, pushBack, type Ear, type Sink, type Spot, type VoiceKind } from '../src/features/astra-duel-stand-voices/rules.ts'
import { BusSink, findBus, type Bus } from '../src/features/astra-duel-stand-voices/sink.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/astra-duel-stand-voices'
const STEP = 1 / 60
const [STONE, TIDE, FLAME, GALE] = [0, 1, 2, 3]

/** A sink that keeps what it is told, at the time it is told. */
class ListSink implements Sink {
  on = true
  readonly heard: { kind: VoiceKind; t: number; x: number; y: number; z: number }[] = []
  clock = 0
  ready(): boolean {
    return this.on
  }
  event(kind: VoiceKind, at: Spot): void {
    this.heard.push({ kind, t: this.clock, x: at.x, y: at.y, z: at.z })
  }
  of(kind: VoiceKind): number {
    return this.heard.filter((h) => h.kind === kind).length
  }
}

let sections: () => Sections
beforeAll(() => {
  useMap('ruined-plain')
  const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
  const seats = seatPeople(bays, PEOPLE.high)
  sections = () => new Sections(bays, seats)
})

/** The ear at (x, z), the camera looking along `yaw`. */
const earAt = (x: number, z: number, yaw: number) => (o: Ear): void => {
  o.x = x
  o.y = 1.6
  o.z = z
  o.yaw = yaw
}

/** A crowd, its voices and a sink, run together as the game runs them: the mood first, then us, each frame. */
function court(ear = earAt(0, -8, 0)) {
  const mood = new CrowdMood()
  const voices = new StandVoices(sections())
  const sink = new ListSink()
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds - 1e-9; t += STEP) {
      mood.update(STEP)
      sink.clock += STEP
      voices.update(mood, STEP, sink, ear)
    }
  }
  run(0.5)
  return { mood, voices, sink, run }
}

/** When the crowd's rows of `side` are first seen to rise (the shader's `ebcaUp` for the keenest of them, past 0.08). */
function risesAt(mood: CrowdMood, side: number, run: (s: number) => void, clock: { clock: number }): number {
  for (let i = 0; i < 60; i++) {
    if (mood.cheer[side] * 1.4 > 0.08) return clock.clock
    run(STEP)
  }
  return Infinity
}

describe('the plugin', () => {
  it('says who it is', () => {
    expect(plugin.id).toBe('astra-duel-stand-voices')
    expect(plugin.label).toBeTruthy()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })

  it('uses only its own words, adds nothing to press, opens no sound of its own and draws nothing', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    expect(files.length).toBeGreaterThanOrEqual(4)
    for (const f of [...files.map((x) => `${FOLDER}/${x}`), 'tests/astra-duel-stand-voices.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      if (f.startsWith('tests/') || f.endsWith('.md')) continue
      expect(text).not.toMatch(/createElement|new (window\.)?AudioContext|webkitAudioContext|new THREE\.|Math\.random|game\/game\.ts|Math\.hypot|[\w)\]]\s*\*\*\s*[\w(]/)
    }
  })
})

describe('the stands', () => {
  it('know every section and everybody in it', () => {
    const s = sections()
    expect(s.bays).toBeGreaterThanOrEqual(24)
    for (let f = 0; f < 4; f++) expect([...s.stand].filter((x) => x === f).length).toBeGreaterThanOrEqual(5)
  })

  it('find the loudest section of a side in that side\'s own stand, among the heads of its people', () => {
    const s = sections()
    const up = [0, 0, 0.9, 0]
    const bay = s.weigh('cheer', FLAME, up, [0, 0, 0, 0])
    expect(s.stand[bay]).toBe(FLAME)
    for (let b = 0; b < s.bays; b++) if (s.stand[b] === FLAME) expect(s.loud[b]).toBeLessThanOrEqual(s.loud[bay])
    const at = s.spot(bay, { x: 0, y: 0, z: 0 })
    const a = Math.atan2(at.x, at.z)
    // (the flame's stand is the third, round 225 degrees; 33 to 39 m out, heads over the benches)
    expect(Math.abs(Math.atan2(Math.sin(a - s.angle[bay]), Math.cos(a - s.angle[bay])))).toBeLessThan(0.12)
    const d = Math.sqrt(at.x * at.x + at.z * at.z)
    expect(d).toBeGreaterThan(33)
    expect(d).toBeLessThan(40)
    expect(at.y).toBeGreaterThan(1.5)
    // nobody stirs: nowhere to sound from
    expect(s.weigh('cheer', TIDE, [0, 0, 0, 0], [0, 0, 0, 0])).toBe(-1)
  })

  it('count only the people that came: fewer on a lower tier, the same sections', () => {
    const s = sections()
    s.people = PEOPLE.low
    const bay = s.weigh('cheer', STONE, [1, 0, 0, 0], [0, 0, 0, 0])
    const low = s.loud.reduce((a, b) => a + b, 0)
    s.people = PEOPLE.high
    s.weigh('cheer', STONE, [1, 0, 0, 0], [0, 0, 0, 0])
    const high = s.loud.reduce((a, b) => a + b, 0)
    expect(s.stand[bay]).toBe(STONE)
    expect(low).toBeLessThan(high * 0.6)
  })
})

describe('a heavy blow', () => {
  it('raises a roar from the striker\'s stand in the frame its rows begin to rise, and a quieter groan from the loser\'s', () => {
    const { mood, voices, sink, run } = court()
    const told = sink.clock
    mood.blow('flame', 'tide', 0.75)
    const rise = risesAt(mood, FLAME, run, sink)
    run(1)
    expect(sink.heard.map((h) => h.kind)).toEqual(['cheer', 'groan'])
    const [roar, groan] = voices.last()
    expect(roar.stand).toBe(FLAME)
    expect(groan.stand).toBe(TIDE)
    // within 150 ms of the rows rising: in fact in the same frame
    expect(sink.heard[0].t - rise).toBeLessThanOrEqual(0.15)
    expect(sink.heard[0].t - told).toBeLessThanOrEqual(STEP + 1e-9)
    // the answer: a moment after, and quieter where the player stands
    expect(sink.heard[1].t - sink.heard[0].t).toBeCloseTo(VOICE.answer, 1)
    expect(groan.level).toBeLessThanOrEqual(roar.level * VOICE.quieter + 1e-4)
    expect(groan.level).toBeGreaterThan(0)
  })

  it('is heard from the side its stand is seen on, however the camera turns between two exchanges', () => {
    const shown = new THREE.PerspectiveCamera(60, 844 / 390, 0.1, 400)
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 2.4]) {
      const { mood, voices, run } = court(earAt(0, -8, yaw))
      mood.blow('stone', 'gale', 0.8)
      run(1)
      // the game's camera behind the ear, looking along `yaw`
      shown.position.set(-Math.sin(yaw) * 6, 4, -8 - Math.cos(yaw) * 6)
      shown.lookAt(Math.sin(yaw) * 10, 1.5, -8 + Math.cos(yaw) * 10)
      shown.updateMatrixWorld()
      for (const v of voices.last()) {
        const p = new THREE.Vector3(v.x, v.y, v.z).project(shown)
        const before = new THREE.Vector3(v.x, v.y, v.z).applyMatrix4(shown.matrixWorldInverse).z < 0
        // (one in front and off to a side: heard from that side; one behind: never from the other side of the picture)
        if (before && Math.abs(p.x) > 0.15) expect(Math.sign(v.pan), `${v.kind} at yaw ${yaw}`).toBe(Math.sign(p.x))
      }
    }
  })

  it('does not roar again while the stand stays up, nor for the rise after it', () => {
    const { mood, sink, run } = court()
    mood.blow('gale', 'stone', 0.6)
    for (let i = 0; i < 90; i++) {
      // the next big blow lands while the stand is still on its feet
      if (i === 20) mood.blow('gale', 'stone', 0.7)
      run(STEP)
    }
    run(2)
    expect(sink.of('cheer')).toBe(1)
    expect(sink.of('groan')).toBe(1)
  })

  it('roars again for the next exchange, once the stand has sat down and its gap is over', () => {
    const { mood, voices, sink, run } = court()
    mood.blow('flame', 'tide', 0.6)
    run(10)
    mood.blow('tide', 'flame', 0.6)
    run(10)
    mood.blow('flame', 'tide', 0.6)
    run(1)
    expect(sink.heard.map((h) => h.kind)).toEqual(['cheer', 'groan', 'cheer', 'groan', 'cheer', 'groan'])
    expect(voices.last().map((v) => v.stand)).toEqual([FLAME, TIDE, TIDE, FLAME, FLAME, TIDE])
  })

  it('when exchanges come thick and fast, every roar is heard before any answer', () => {
    const { mood, voices, sink, run } = court()
    mood.blow('flame', 'tide', 0.6)
    run(4)
    mood.blow('tide', 'flame', 0.6)
    run(4)
    mood.blow('flame', 'tide', 0.6)
    run(1)
    expect(sink.heard.map((h) => h.kind)).toEqual(['cheer', 'groan', 'cheer', 'cheer'])
    expect(voices.last().map((v) => v.stand)).toEqual([FLAME, TIDE, TIDE, FLAME])
  })

  it('is never louder than four of the game\'s crowd voices, and keeps one free for a knockout', () => {
    const { mood, voices, sink, run } = court()
    for (let i = 0; i < 8; i++) {
      mood.blow(i % 2 ? 'flame' : 'tide', i % 2 ? 'tide' : 'flame', 0.7)
      run(0.6)
    }
    // (how many sound at once, each as long as the game plays it)
    const long = (k: VoiceKind): number => (k === 'cheer' ? VOICE.cheerFor : VOICE.groanFor)
    let most = 0
    for (const h of sink.heard) most = Math.max(most, sink.heard.filter((o) => o.t <= h.t && o.t + long(o.kind) > h.t).length)
    expect(most).toBe(VOICE.most - 1)
    expect(voices.seen.crowded + voices.seen.cooled).toBeGreaterThan(0)
    // a knockout now still has its roar: the voice kept free
    const n = sink.heard.length
    mood.round('flame', 'tide', true)
    run(0.05)
    expect(sink.heard.length).toBeGreaterThan(n)
    expect(sink.heard[n].kind).toBe('cheer')
    expect(voices.last(1)[0].stand).toBe(FLAME)
  })
})

describe('a knockout', () => {
  it('roars wide from the winners\' stand, the losers answer once, and the wave never sets it off again', () => {
    const { mood, voices, sink, run } = court()
    mood.round('stone', 'flame', true)
    run(0.5)
    expect(sink.heard.map((h) => h.kind)).toEqual(['cheer', 'cheer', 'groan'])
    const [a, b, c] = voices.last()
    expect([a.stand, b.stand, c.stand]).toEqual([STONE, STONE, FLAME])
    // two ends of the stand: the roar is as wide as the stand is
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(12)
    // the winners stay up for 5.5 s, and the wave runs twice round the court
    let wave = 0
    for (let i = 0; i < 9 * 60; i++) {
      run(STEP)
      wave = Math.max(wave, mood.wave)
    }
    expect(wave).toBeGreaterThan(0.9)
    expect(sink.heard.length).toBe(3)
  })

  it('in a mirror duel (one faction on both sides) still roars, with nobody to groan', () => {
    const { mood, sink, run } = court()
    mood.blow('tide', 'tide', 0.8)
    run(1)
    expect(sink.heard.map((h) => h.kind)).toEqual(['cheer'])
  })

  it('a round that begins is clapped, not roared at; nor is a draw', () => {
    const { mood, voices, sink, run } = court()
    mood.start()
    run(2)
    mood.round(null, null, false)
    run(2)
    expect(sink.heard.length).toBe(0)
    expect(voices.seen.starts).toBe(2)
    // and a round begun while the last one's winners still cheer
    mood.round('gale', 'stone', false)
    run(1)
    const n = sink.heard.length
    mood.start()
    run(1)
    expect(sink.heard.length).toBe(n)
  })
})

describe('the answer', () => {
  it('is put further off along its own line when its stand is nearer than the roar\'s, never closer', () => {
    const ear: Ear = { x: 0, y: 1.6, z: 0, yaw: 0.3 }
    const at = { x: 20, y: 4, z: 20 }
    const near = heard(ear, at)
    const pan = falloff(ear, at.x, at.y, at.z).pan
    pushBack(ear, at, near * 0.5)
    expect(heard(ear, at)).toBeLessThanOrEqual(near * 0.5 + 1e-4)
    expect(Math.sign(falloff(ear, at.x, at.y, at.z).pan)).toBe(Math.sign(pan))
    expect(Math.atan2(at.x, at.z)).toBeCloseTo(Math.PI / 4, 3)
    const was = { ...at }
    pushBack(ear, at, 1)
    expect(at).toEqual(was)
  })

  it('stays quieter than the roar wherever the player stands in the ring', () => {
    for (const [x, z] of [[0, 0], [8, -8], [-9, 6], [10, 3], [0, 10]]) {
      for (const [by, on] of [['stone', 'flame'], ['tide', 'gale'], ['flame', 'tide'], ['gale', 'stone']] as const) {
        const { mood, voices, run } = court(earAt(x, z, 0.7))
        mood.blow(by, on, 0.9)
        run(1)
        const [roar, groan] = voices.last()
        expect(roar.kind).toBe('cheer')
        if (!groan) continue // (too far to be heard at all)
        expect(groan.level).toBeLessThanOrEqual(roar.level * VOICE.quieter + 1e-4)
      }
    }
  })
})

describe('in the game', () => {
  /** A Duel's context and its few hooks; the court is ours to give. */
  function game() {
    const state = { mode: 'duel', phase: 'play', paused: false, tier: 'medium' }
    const camera = new THREE.PerspectiveCamera()
    const hooks: Record<string, (...a: unknown[]) => unknown> = {
      perfInfo: () => ({ tier: state.tier }),
      camYaw: () => 0,
    }
    const ctx = {
      scene: new THREE.Scene(), camera, renderer: {}, hud: {}, element: 'fire',
      player: () => ({ x: 0, y: 0, z: -8, yaw: 0, hp: 100, maxHp: 100 }),
      get mode() { return state.mode }, get phase() { return state.phase }, get paused() { return state.paused },
      hook: (name: string, ...a: unknown[]) => {
        if (!hooks[name]) throw new Error(`no hook ${name}`)
        return hooks[name](...a)
      },
    } as unknown as FeatureContext
    const mood = new CrowdMood()
    const crowd = { here: true, mood }
    const sink = new ListSink()
    plugin.use({ sink, court: () => (crowd.here ? crowd : null) })
    const off = plugin.mount!(ctx) as () => void
    /** as the registry runs a frame: the crowd's own court first (when it is not paused), then us */
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds - 1e-9; t += STEP) {
        if (!state.paused) mood.update(STEP)
        sink.clock += STEP
        plugin.update!(ctx, STEP)
      }
    }
    run(0.5)
    return { ctx, state, mood, crowd, sink, run, off }
  }

  beforeEach(() => plugin.use({ sink: null, court: null }))

  it('plays the roar and the answer through the sink, in a Duel only', () => {
    const g = game()
    g.mood.blow('flame', 'gale', 0.7)
    g.run(1)
    expect(g.sink.heard.map((h) => h.kind)).toEqual(['cheer', 'groan'])
    g.state.mode = 'siege'
    g.mood.blow('gale', 'flame', 0.7)
    g.run(3)
    expect(g.sink.heard.length).toBe(2)
    expect(plugin.now).toBeNull()
    g.off()
  })

  it('says nothing while muted or with the Voices slider down, and owes nothing afterwards', () => {
    const g = game()
    g.sink.on = false
    g.mood.blow('flame', 'gale', 0.7)
    g.run(3)
    expect(g.sink.heard.length).toBe(0)
    expect(plugin.now!.voices.seen.quiet).toBeGreaterThan(0)
    g.sink.on = true
    g.run(2)
    expect(g.sink.heard.length).toBe(0)
    g.off()
  })

  it('holds still while the game is paused, and the answer comes once it goes on', () => {
    const g = game()
    g.mood.blow('stone', 'tide', 0.7)
    g.run(STEP * 2)
    expect(g.sink.heard.map((h) => h.kind)).toEqual(['cheer'])
    g.state.paused = true
    g.run(2)
    expect(g.sink.heard.length).toBe(1)
    g.state.paused = false
    g.run(0.5)
    expect(g.sink.heard.map((h) => h.kind)).toEqual(['cheer', 'groan'])
    g.off()
  })

  it('a rematch starts afresh: nothing owed from the last match', () => {
    const g = game()
    g.mood.round('flame', 'tide', true)
    g.run(STEP * 2)
    // (the match ends before the answer: the end screen, then the rematch's intro, where its first round begins)
    g.state.phase = 'ended'
    g.run(1)
    g.state.phase = 'intro'
    g.mood.start()
    g.run(1)
    expect(g.sink.heard.map((h) => h.kind)).toEqual(['cheer'])
    g.state.phase = 'play'
    g.run(6)
    expect(g.sink.heard.length).toBe(1)
    g.mood.blow('tide', 'flame', 0.8)
    g.run(1)
    expect(g.sink.heard.map((h) => h.kind)).toEqual(['cheer', 'cheer', 'groan'])
    expect(plugin.now!.voices.last(2).map((v) => v.stand)).toEqual([TIDE, FLAME])
    g.off()
  })

  it('with nobody in the stands there is nobody to hear', () => {
    const g = game()
    g.crowd.here = false
    g.mood.round('flame', 'tide', true)
    g.run(3)
    expect(g.sink.heard.length).toBe(0)
    expect(plugin.now).toBeNull()
    // they come back (a court built anew): no roar for what was felt before they came
    g.crowd.here = true
    g.run(1)
    expect(g.sink.heard.length).toBe(0)
    g.off()
  })

  it('follows the quality tier: the sections of the people that came', () => {
    const g = game()
    g.state.tier = 'low'
    g.run(2.5)
    g.mood.blow('gale', 'stone', 0.7)
    g.run(1)
    expect(g.sink.heard.length).toBe(2)
    g.off()
  })

  it('leaves next to nothing a tick, in a fight of big blows and knockouts', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const g = game()
    // (what the frames are given is made before: the harness makes nothing that would be counted)
    const blows: (readonly [string, string, number] | null)[] = [null]
    for (let i = 0; i < 1600; i++) blows.push(i % 50 === 0 ? ([SIDES[i % 4], SIDES[(i / 50 + 1) % 4], 0.5 + (i % 3) * 0.2] as const) : null)
    let i = 0
    const frames = (n: number): void => {
      for (let k = 0; k < n; k++) {
        const b = blows[1 + (i++ % 1600)]
        if (b) g.mood.blow(b[0] as 'stone', b[1] as 'stone', b[2])
        g.mood.update(STEP)
        plugin.update!(g.ctx, STEP)
      }
    }
    frames(3000)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      frames(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
    }
    expect(g.sink.heard.length).toBeGreaterThan(12)
    g.off()
    console.info(`${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(400)
  })
})

describe('the game\'s own sound', () => {
  it('is found through the audioDebug hook, and the bus is left as it was', () => {
    const bus = new AudioBus()
    const own = AudioBus.prototype.getMixer
    const ctx = { hook: (name: string) => (name === 'audioDebug' ? { hasMaster: !!bus.getMixer() } : null) } as unknown as FeatureContext
    expect(findBus(ctx)).toBe(bus)
    expect(AudioBus.prototype.getMixer).toBe(own)
    const none = { hook: () => { throw new Error('no hook audioDebug') } } as unknown as FeatureContext
    expect(findBus(none)).toBeNull()
  })

  it('plays the game\'s cheer and groan where it is told, and only with a running clock, sound on and Voices up', () => {
    const asked: [string, Spot | undefined][] = []
    const levels = { masterVolume: 1, musicVolume: 0.7, sfxVolume: 1, ambienceVolume: 0.8, voiceVolume: 1 }
    const clock = { state: 'running' }
    const bus: Bus & { muted: boolean } = {
      muted: false,
      getContext: () => clock,
      getLevels: () => ({ ...levels }),
      event: (kind, at) => void asked.push([kind, at ? { ...at } : undefined]),
    }
    const sink = new BusSink(bus)
    expect(sink.ready()).toBe(true)
    sink.event('cheer', { x: 1, y: 2, z: 3 })
    expect(asked).toEqual([['cheer', { x: 1, y: 2, z: 3 }]])
    bus.muted = true
    expect(sink.ready()).toBe(false)
    bus.muted = false
    levels.voiceVolume = 0
    expect(sink.ready()).toBe(false)
    levels.voiceVolume = 0.4
    levels.masterVolume = 0
    expect(sink.ready()).toBe(false)
    levels.masterVolume = 1
    clock.state = 'suspended'
    expect(sink.ready()).toBe(false)
  })
})

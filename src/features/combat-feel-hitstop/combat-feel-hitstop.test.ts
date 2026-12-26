import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext } from '../types.ts'

// ---- as much of a page as the overlay touches ----

let animations = 0
class El {
  children: El[] = []
  parentElement: El | null = null
  className = ''
  textContent = ''
  nodeValue = ''
  dataset: Record<string, string> = {}
  vars: Record<string, string> = {}
  style: Record<string, unknown> = { setProperty: (k: string, v: string) => void (this.vars[k] = v) }
  played = 0
  frames: unknown = null
  setAttribute(): void {}
  append(...list: El[]): void {
    for (const e of list) {
      e.remove()
      e.parentElement = this
      this.children.push(e)
    }
  }
  remove(): void {
    const p = this.parentElement
    if (p) p.children.splice(p.children.indexOf(this), 1)
    this.parentElement = null
  }
  animate(frames: unknown): unknown {
    animations++
    this.frames = frames
    return {
      currentTime: 0, finish: () => undefined, cancel: () => undefined, play: () => void this.played++,
      effect: { setKeyframes: (f: unknown) => void (this.frames = f), updateTiming: () => undefined },
    }
  }
}
let made = 0
const body = new El()
const head = new El()
const make = (): El => (made++, new El())
const g = globalThis as unknown as Record<string, unknown>
g.innerWidth = 844
g.innerHeight = 390
g.document = { createElement: make, createTextNode: (t: string) => Object.assign(make(), { nodeValue: t }), body, head, querySelector: () => null }
g.window = g

const { HOLD, HoldClock, ROOM, Row, TELL, lineFor, safeBox, weightOf } = await import('./rules.ts')
const { Holder } = await import('./hold.ts')
const { HoldMeter, METER } = await import('./meter.ts')
const { Overlay, SHOW } = await import('./overlay.ts')
const { Feel } = await import('./feel.ts')
const { DuelReader, isDuel } = await import('./duel.ts')
const { RaidReader } = await import('./raid.ts')

// ---- the hold: 30-50 ms whatever the screen's rate, one at a time, never on top of the game's ----

for (const kind of ['heavy', 'parry', 'perfect'] as const) {
  assert.ok(HOLD[kind] >= 0.03 && HOLD[kind] <= 0.05, `${kind} is a micro hold`)
  for (const hz of [30, 60, 90, 120, 144]) {
    const c = new HoldClock()
    c.step(1 / hz)
    assert.ok(c.ask(kind))
    let frames = 0
    while (c.left > 0 && frames < 99) {
      frames++
      c.step(1 / hz)
    }
    const ms = (frames / hz) * 1000
    assert.ok(ms >= 27 && ms <= (hz === 30 ? 67 : 51), `${kind} at ${hz} Hz: ${ms.toFixed(1)} ms`)
  }
}
{
  const c = new HoldClock()
  c.step(1 / 60)
  assert.equal(c.ask('heavy', 0.07), false, 'the game holds longer already: nothing is added')
  assert.equal(c.ask('perfect'), false, 'nor right behind it')
  for (let i = 0; i < 8; i++) c.step(1 / 60)
  assert.ok(c.ask('perfect', 0.02), 'a shorter one of the game\'s is made up to ours (both run at once)')
  assert.equal(c.ask('perfect'), false, 'not while one runs')
  for (let i = 0; i < 6; i++) c.step(1 / 60)
  assert.equal(c.ask('heavy'), false, 'heavy blows do not chain into lag')
  for (let i = 0; i < 3; i++) c.step(1 / 60)
  assert.ok(c.ask('parry'), 'a parry may follow a blow sooner')
  const slow = new HoldClock()
  slow.step(0.06)
  assert.equal(slow.ask('perfect'), false, 'a stutter is not made longer')
}

// one account for everybody's holds
{
  const m = new HoldMeter()
  assert.equal(m.grant(0.15), 0.15, 'outside these matches nobody is asked')
  for (const hz of [30, 60, 144]) {
    m.start(true)
    let run = 0
    let longest = 0
    let sum = 0
    let left = 0
    for (let i = 0; i < 10 * hz; i++) {
      left = Math.max(left, m.grant(0.15)) // (somebody asks for the longest there is, every frame)
      const held = left > 0
      m.step(1 / hz, held)
      run = held ? run + 1 / hz : 0
      longest = Math.max(longest, run)
      sum += held ? 1 / hz : 0
      left = left > 1 / hz ? left - 1 / hz : 0
    }
    assert.ok(longest <= METER.most + 1.01 / hz, `${hz} Hz: ${longest} s without a break`)
    assert.ok(sum < 3.6, `${hz} Hz: held ${sum} s of ten`)
  }
  m.start(true)
  assert.equal(m.grant(0.05), 0.05)
  assert.equal(m.grant(0.01), 0, 'a sliver is only a stutter')
}

// what others hold stays held, and the hook is given back
{
  const calls: boolean[] = []
  const own = (on: boolean): void => void calls.push(on)
  const hooks: Record<string, unknown> = { freezeSim: own }
  const h = new Holder(hooks, 'freezeSim')
  const outside = hooks.freezeSim as (on: boolean) => void
  h.set(true)
  h.set(true)
  h.set(false)
  assert.deepEqual(calls, [true, false])
  outside(true)
  h.set(true)
  h.set(false)
  assert.equal(calls.at(-1), true, 'a script that froze the game keeps it frozen')
  assert.ok(h.taken)
  outside(false)
  assert.equal(calls.at(-1), false)
  h.set(true)
  h.dispose()
  assert.equal(calls.at(-1), false, 'nothing stays frozen behind it')
  assert.equal(hooks.freezeSim, own)
  new Holder(undefined, 'x').set(true)
}

// ---- rows of hits, weights, places ----

{
  const r = new Row()
  assert.equal(r.hit(1), 0)
  assert.equal(r.hit(1), 0)
  assert.equal(r.hit(1), 3)
  assert.equal(r.hit(8), 10, 'five and ten passed at once: the higher is said')
  r.step(TELL.rowGap + 0.01)
  assert.equal(r.hits, 0)
}
assert.ok(weightOf(10, 220) < 1 && weightOf(60, 220) >= 1)
{
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 }
  for (const [w, h] of [[844, 390], [667, 375], [932, 430], [390, 844], [1280, 800]]) for (const raid of [false, true]) {
    safeBox(w, h, raid, box)
    assert.ok(box.x0 > w * 0.2 && box.x1 < w * 0.8 && box.y0 > h * 0.28 && box.y1 < h * 0.72 && box.x1 > box.x0 && box.y1 > box.y0)
    // as many words as there are, all about the same foe: none on top of another while there is room, all in the box
    const live: { on: boolean; x: number; y: number }[] = []
    const lines = Math.floor((box.y1 - box.y0) / ROOM.y) + 1
    for (let i = 0; i < SHOW.words; i++) {
      const y = lineFor(400, box.y1, box, live)
      assert.ok(y >= box.y0 - 0.01 && y <= box.y1 + 0.01)
      if (i < lines - 1) assert.ok(live.every((o) => Math.abs(o.y - y) >= ROOM.y - 0.01), `${w}x${h}: word ${i} has its own line`)
      live.push({ on: true, x: 400, y })
    }
  }
}

// ---- the overlay: everything is made once ----

const overlay = new Overlay()
overlay.attach(body as unknown as HTMLElement)
const root = body.children[0]
{
  const [m, a] = [made, animations]
  for (let i = 0; i < 200; i++) {
    overlay.word('damage', '12', 0xffffff, Math.random() * 3 - 1, Math.random() * 3 - 1, i * 50)
    overlay.hurt(0xff0000, 1)
    overlay.pulse(0x00ff00, 1)
    overlay.flash(0xffffff, 0.5, 0.5, i * 50)
  }
  assert.deepEqual([made, animations], [m, a], '200 blows make no element and no animation')
  const box = safeBox(844, 390, false, { x0: 0, y0: 0, x1: 0, y1: 0 })
  for (const w of root.children.filter((c) => c.className === 'ebhf-word')) {
    const [, x, y] = /translate\((-?\d+)px,(-?\d+)px\)/.exec(String(w.style.transform))!.map(Number)
    assert.ok(x >= box.x0 - 1 && x <= box.x1 + 1 && y >= box.y0 - 1 && y <= box.y1 + 1, `a word at ${x},${y} keeps off the controls`)
  }
  assert.ok(overlay.shown.flashes <= 200 * 50 / SHOW.rest + 1, 'never more than three flashes a second')
  overlay.wordsOn = false
  const n = overlay.shown.words
  overlay.word('damage', '1', 0, 0.5, 0.5, 1e6)
  assert.equal(overlay.shown.words, n, 'Damage numbers off: no words')
  overlay.wordsOn = true
  const edge = root.children.filter((c) => c.className === 'ebhf-edge')
  const full = Number(edge[0].style.opacity)
  overlay.calm = true
  overlay.hurt(0xff0000, 1)
  assert.ok(Number(edge[0].style.opacity) < full * 0.6 && full <= SHOW.edge, 'subtle, and more so with Reduce motion')
  overlay.calm = false
}

// ---- a duel ----

const camera = new THREE.PerspectiveCamera(60, 844 / 390, 0.1, 500)
camera.position.set(0, 3, -6)
camera.lookAt(0, 1, 3)
camera.updateMatrixWorld()
{
  assert.ok(isDuel('trial2') && isDuel('duel') && !isDuel('stand'))
  const m = { mode: 'duel', me: 200, foe: 200, struck: 0, parried: 0, stop: 0, perfect: [] as { t: number; kind: string; by: number }[], stunMe: 0, stunFoe: 0, awake: false, guard: false }
  const asked: string[] = []
  const ctx = {
    camera, element: 'water', get mode() { return m.mode }, phase: 'play', paused: false,
    player: () => ({ x: 0, y: 0, z: 0, yaw: 0, hp: m.me, maxHp: 200 }),
    hook(name: string, ...args: unknown[]): unknown {
      asked.push(name)
      switch (name) {
        case 'duelInfo': return { active: true, player: { id: 1, x: 0, z: 0, hp: m.me, alive: true }, foe: { id: 2, x: 0, z: 2, hp: m.foe, maxHp: 200, alive: true } }
        case 'fighterSpots': return [{ id: 2, f: 'fire' }]
        case 'guardInfo': return { made: { struck: m.struck } }
        case 'mixInfo': return { sounds: { 'hit:parried/me': m.parried, 'hit:parried': 40 } }
        case 'fightInfo': return { last: m.perfect }
        case 'punchInfo': return { feel: { stop: m.stop } }
        case 'awakenInfo': return { awakened: m.awake }
        case 'trial2Info': return { me: { guard: m.guard } }
        case 'unit': return { stunT: args[0] === 1 ? m.stunMe : m.stunFoe }
        case 'snapshot': return { player: { blocking: false } }
      }
      throw new Error(`asked for ${name}`)
    },
  } as unknown as FeatureContext
  const feel = new Feel(overlay)
  feel.now = 1e6
  const duel = new DuelReader(ctx, feel)
  const shown = overlay.shown
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      feel.now += 16.7
      feel.clock.step(1 / 60)
      duel.update(1 / 60)
    }
  }
  tick(40)
  const quiet = { ...shown }
  tick(40)
  assert.deepEqual({ ...shown }, quiet, 'nothing happens, nothing shows')
  assert.ok(!asked.includes('combatInfo') && !asked.includes('combatLog'), 'never the lab\'s hooks: they change the fight')

  m.foe -= 20
  tick()
  assert.equal(feel.made.holds, 0, 'a jab holds nothing')
  assert.equal(shown.words, quiet.words, 'its number is the game\'s to write')
  m.foe -= 60
  m.stop = 0.06
  tick()
  assert.equal(feel.made.holds, 0, 'the game holds this one itself')
  m.stop = 0
  m.foe -= 60
  tick(6)
  assert.equal(feel.made.holds, 0, 'and one right behind it is not made up for: two in a row read as lag')
  tick(20)
  m.foe -= 60
  tick()
  assert.equal(feel.made.holds, 1, 'one the game swallowed behind a jab is held')
  m.foe = 100
  tick(30)

  m.me -= 60
  tick()
  assert.equal(shown.hurts, quiet.hurts + 1)
  assert.equal(root.children.find((c) => c.className === 'ebhf-edge')!.vars['--c'], '#ff7a3c', 'the edge is the foe\'s element')
  tick(30)

  // the foe parries: a flash in their colour, a hold, no word of ours
  let { flashes } = shown
  const { words } = shown
  let { holds } = feel.made
  m.struck++
  m.parried++
  m.stunMe = 0.6
  tick()
  assert.deepEqual([shown.flashes, shown.words, feel.made.holds], [flashes + 1, words, holds + 1])
  tick(30)
  // a plain block is none
  m.struck++
  tick()
  assert.equal(shown.flashes, flashes + 1)
  // the player's own, at the last moment; the blow after it is a counter
  m.stunMe = 0
  m.struck++
  m.parried++
  m.perfect = [{ t: 9, kind: 'perfect-parry', by: 1 }]
  ;({ flashes } = shown)
  ;({ holds } = feel.made)
  tick()
  assert.equal(shown.flashes, flashes + 1)
  assert.equal(feel.made.last, 'perfect')
  m.foe = 40
  tick(5)
  assert.equal(shown.last, 'COUNTER')
  assert.equal(shown.words, words + 1, 'said once')
  // a new round: health goes up, and that is no blow
  const before = { ...shown }
  m.foe = m.me = 200
  tick(3)
  assert.deepEqual({ ...shown }, before)
  m.awake = true
  tick(15)
  assert.ok(Number(root.children.find((c) => c.className === 'ebhf-aura')!.style.opacity) > 0, 'awakened: the edge stays')
  overlay.clear()
  // Trial 2 tells of its guard
  m.mode = 'trial2'
  m.guard = true
  m.struck++
  m.parried++
  tick(30)
  m.foe -= 10
  tick()
  assert.equal(shown.words, words + 2, 'a counter there too')
}

// ---- the raid ----
{
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const own = scene.onBeforeRender
  const man = (id: number, x: number, z: number, hp = 180) => ({ id, kind: 'blade', x, y: 0, z, hp, stun: 0, since: 9, r: 0.45 })
  const raiders = [man(1, 0, 2), man(2, 1, 2), man(3, 0, 40)]
  const raid = { group, health: 100, hero: { x: 0, y: 0, z: 0 }, walls: { manning: null as unknown }, raid: { raiders, phase: 'wave' } }
  const feel = new Feel(overlay)
  feel.now = 2e6
  const reader = new RaidReader(raid as unknown as CityDefense, 'tide', feel)
  overlay.raid = true
  scene.onBeforeRender(null as never, scene, camera, null as never, null as never, null as never)
  assert.equal(feel.camera, camera, 'the city\'s camera is learnt from its picture')
  const { shown } = overlay
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      feel.now += 16.7
      feel.clock.step(1 / 60)
      reader.update(1 / 60)
    }
  }
  tick(3)
  let was = { ...shown }
  raiders[0].hp -= 13
  raiders[1].hp -= 24
  tick()
  assert.deepEqual({ ...shown }, was, 'the garrison\'s arrows and staffs are not told')
  raiders[0].hp -= 38
  tick()
  assert.deepEqual([shown.last, shown.words - was.words, feel.made.holds], ['38', 1, 0])
  raiders[0].hp -= 81
  raiders[1].hp -= 81
  tick()
  assert.equal(shown.words - was.words, 3, 'one number for all it struck, and the row')
  assert.equal(shown.last, '3 HITS')
  assert.equal(feel.made.last, 'heavy')
  tick(30)
  // a cannon's hit far off: a number, no hold, no row
  let holds = feel.made.holds
  raiders[2].hp -= 95
  tick()
  assert.equal(shown.last, '95')
  assert.deepEqual([feel.made.holds, reader.row.hits], [holds, 3])
  // more than there was left is not told
  raiders[2].hp -= 95
  tick()
  assert.equal(shown.last, '85')
  tick(30)
  // a blade is parried: it struck this moment, is stunned, and nobody was hurt
  was = { ...shown }
  raiders[1].since = 0
  raiders[1].stun = 0.7
  tick()
  assert.deepEqual([shown.last, shown.flashes - was.flashes, feel.made.last], ['PARRY', 1, 'parry'])
  raiders[1].since = 9
  tick(60)
  // the hero is struck
  holds = feel.made.holds
  raid.health -= 14
  tick()
  assert.equal(shown.hurts, was.hurts + 1)
  assert.equal(feel.made.holds, holds, 'one blade is no heavy blow')
  assert.equal(root.children.find((c) => c.className === 'ebhf-edge')!.vars['--c'], '#f3f7fb', 'Gale comes to Tide\'s gate')
  assert.equal(reader.row.hits, 0)
  // carried inside: health is whole again
  raid.health = 5
  tick(30)
  raid.health = 100
  tick()
  assert.equal(shown.hurts, was.hurts + 3)
  // nothing is made while the raid goes on
  const [m, a] = [made, animations]
  for (let i = 0; i < 600; i++) {
    raiders[0].hp = raiders[0].hp < 60 ? 180 : raiders[0].hp - 45
    tick()
  }
  assert.deepEqual([made, animations], [m, a])
  reader.dispose()
  assert.equal(scene.onBeforeRender, own, 'the scene is as it was')
}

overlay.dispose()
assert.equal(body.children.length, 0)
assert.equal(head.children.length, 0)
console.log('combat-feel-hitstop: ok')

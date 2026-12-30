// A Punch pressed in a jump: on the game's own movement and combo rules, with the plugin round a stand-in for the runner.
import { afterEach, describe, expect, it } from 'vitest'
import { COMBO_TUNING, COMBOS, comboActive, makeCombo, stepCombo } from '../src/game/combo.ts'
import { Input } from '../src/game/input.ts'
import { canPound } from '../src/game/kit.ts'
import { makeMoveState, stepMove, type MoveIntent } from '../src/game/move.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import plugin from '../src/features/jump-in-strike/register.ts'
import { JUMP_IN, JumpIn, type JumpInSight } from '../src/features/jump-in-strike/rules.ts'

const own = { sample: Input.prototype.sample, drive: MoveRunner.prototype.drive }
afterEach(() => {
  Input.prototype.sample = own.sample
  MoveRunner.prototype.drive = own.drive
})

interface Asked { attack?: boolean; tap?: boolean; jump?: boolean; heavy?: boolean; guard?: boolean; started?: string; stun?: number; flying?: boolean; live?: boolean }
type Blow = { at: number; step: number; grounded: boolean; y: number }

/** `seconds` of the player's tick as game.ts has it (`openMove`): `ask` is what is pressed at tick `i`. */
function play(fps: number, seconds: number, ask: (i: number) => Asked, on = true) {
  const drive = { free: true, punch: false, guard: false, started: null as string | null }
  Input.prototype.sample = () => {}
  MoveRunner.prototype.drive = (() => drive) as never
  const off = on ? (plugin.mount!({} as never) as () => void) : null
  const input = Object.assign(Object.create(Input.prototype) as Input, { attack: false, heavy: false })
  const f = { alive: true, stunT: 0, swing: -1, mv: makeMoveState(), combo: makeCombo() }
  const intent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, slide: false, slope: 0, faceX: 0, faceZ: 1 }
  const dt = 1 / fps
  const blows: Blow[] = []
  let kept = 0
  let was = false
  let pounds = 0
  for (let i = 0; i < seconds * fps; i++) {
    const a = ask(i)
    input.attack = !!a.attack
    input.heavy = !!a.heavy
    input.sample()
    Object.assign(drive, { punch: !!a.tap, guard: !!a.guard, started: a.started ?? null })
    f.stunT = a.stun ?? 0
    const live = a.live ?? true
    if (a.flying) f.mv.flying = true
    MoveRunner.prototype.drive.call({} as never, f as never, {} as never, live, dt)
    if (drive.started) kept = 0
    intent.jump = !!a.jump
    stepMove(f.mv, intent, dt)
    const down = input.attack && live
    if ((down && !was) || (drive.punch && live)) kept = COMBO_TUNING.buffer
    was = down
    kept = Math.max(0, kept - dt)
    if (kept > 0 && canPound(f.mv.grounded, f.mv.airJumpsUsed > 0, f.mv.y)) {
      kept = 0
      pounds++
    }
    const footing = f.mv.crouchT < 0 && (f.mv.grounded || (f.mv.y < 0.5 && f.mv.vy <= 0))
    stepCombo(f.combo, COMBOS.fire, (kept > 0 || down) && !drive.guard && footing, dt)
    if (f.combo.started >= 0) blows.push({ at: i * dt, step: f.combo.started, grounded: f.mv.grounded, y: f.mv.y })
    if (f.combo.started >= 0 || f.combo.queued) kept = 0
    f.swing = comboActive(f.combo) ? f.combo.t : -1
  }
  off?.()
  return { blows, pounds }
}
/** a jump at once, and a tap of Punch 0.05 s long `at` seconds later */
const jumpAnd = (fps: number, at: number, more: (t: number) => Asked = () => ({})) => (i: number): Asked => {
  const t = i / fps
  return { jump: i === 0, attack: t >= at && t < at + 0.05, ...more(t) }
}

describe('a Punch pressed in a jump', () => {
  it('was forgotten in the first half of it', () => {
    expect(play(60, 2, jumpAnd(60, 0.2), false).blows).toEqual([])
  })

  for (const fps of [24, 30, 60, 120]) {
    it(`strikes once as the boots come down, whenever it was pressed (${fps} a second)`, () => {
      for (let at = 0.12; at < 0.7; at += 0.04) {
        const { blows } = play(fps, 2, jumpAnd(fps, at))
        expect(blows.length, `pressed at ${at.toFixed(2)} s`).toBe(1)
        expect(blows[0].step).toBe(0)
        expect(blows[0].grounded || blows[0].y < JUMP_IN.reach).toBe(true)
      }
    })
  }

  it('comes no later than the game\u2019s own late press', () => {
    const late = play(60, 2, jumpAnd(60, 0.6), false).blows[0].at
    expect(Math.abs(play(60, 2, jumpAnd(60, 0.2)).blows[0].at - late)).toBeLessThan(0.02)
  })

  it('is one blow, however often it is tapped, and also from a phone\u2019s quick tap', () => {
    expect(play(60, 2, (i) => ({ jump: i === 0, attack: i > 8 && i < 24 && i % 6 < 3 })).blows.length).toBe(1)
    expect(play(60, 2, (i) => ({ jump: i === 0, tap: i === 12 })).blows.length).toBe(1)
  })

  it('leaves the ground alone: a tap there and a chain are the same without it', () => {
    for (const ask of [(i: number) => ({ attack: i > 5 && i < 9 }), (i: number) => ({ attack: i % 12 < 4 })]) expect(play(60, 3, ask)).toEqual(play(60, 3, ask, false))
  })

  it('is dropped for whatever is asked for after it', () => {
    const then = (more: Asked) => play(60, 2, jumpAnd(60, 0.2, (t) => (t >= 0.3 && t < 0.35 ? more : {}))).blows
    expect(then({ guard: true })).toEqual([])
    expect(then({ started: 'dodge' })).toEqual([])
    expect(then({ heavy: true })).toEqual([])
    expect(then({ stun: 0.3 })).toEqual([])
    expect(then({ live: false })).toEqual([])
    expect(then({ jump: true })).toEqual([])
  })

  it('leaves the Ground Pound to the game: Punch after a second jump', () => {
    const ask = jumpAnd(60, 0.45, (t) => (t >= 0.3 && t < 0.31 ? { jump: true } : {}))
    expect(play(60, 2, ask).pounds).toBe(1)
    expect(play(60, 2, ask)).toEqual(play(60, 2, ask, false))
  })
})

describe('the rule', () => {
  const air: JumpInSight = { down: false, grounded: false, y: 1, vy: 0, airJumps: 0, busy: false }

  it('does not wait longer than a jump lasts', () => {
    const j = new JumpIn()
    j.step(0.02, { ...air, y: 9, down: true })
    for (let t = 0; t < JUMP_IN.keep + 0.05; t += 0.02) expect(j.step(0.02, { ...air, y: 9, vy: -1 })).toBe(false)
    expect(j.step(0.02, { ...air, y: 0, grounded: true })).toBe(false)
  })

  it('strikes from a rampart too, where there is ground high up', () => {
    const j = new JumpIn()
    j.step(0.02, { ...air, y: 5, down: true })
    expect(j.step(0.02, { ...air, y: 4, vy: -3 })).toBe(false)
    expect(j.step(0.02, { ...air, y: 4, grounded: true })).toBe(true)
    expect(j.step(0.02, { ...air, y: 4, grounded: true })).toBe(false)
  })

  it('asks for a fresh press: Punch held since the ground does not count', () => {
    const j = new JumpIn()
    j.step(0.02, { ...air, y: 0, grounded: true, down: true })
    for (const y of [0.6, 1.2, 0.6]) j.step(0.02, { ...air, y, down: true })
    expect(j.left).toBe(0)
  })
})

describe('the plugin', () => {
  it('is found by its folder\u2019s name and puts everything back', () => {
    expect(plugin.id).toBe('jump-in-strike')
    const off = plugin.mount!({} as never) as () => void
    expect(Input.prototype.sample).not.toBe(own.sample)
    expect(MoveRunner.prototype.drive).not.toBe(own.drive)
    off()
    expect(Input.prototype.sample).toBe(own.sample)
    expect(MoveRunner.prototype.drive).toBe(own.drive)
  })

  it('never touches the opponent\u2019s drive', () => {
    const drive = { free: true, punch: false, guard: false, started: null }
    const input = { attack: true, heavy: false }
    const mv = Object.assign(makeMoveState(), { grounded: false, y: 0.4, vy: -1 })
    Input.prototype.sample = () => {}
    MoveRunner.prototype.drive = (() => drive) as never
    const off = plugin.mount!({} as never) as () => void
    Input.prototype.sample.call(input as never)
    MoveRunner.prototype.drive.call({} as never, { alive: true, stunT: 0, mv } as never, null, true, 0.02)
    expect(drive.punch).toBe(false)
    MoveRunner.prototype.drive.call({} as never, { alive: true, stunT: 0, mv } as never, {} as never, true, 0.02)
    expect(drive.punch).toBe(true)
    off()
  })
})

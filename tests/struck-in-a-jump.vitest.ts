// A light blow that meets a fighter in a jump of their own (src/features/struck-in-a-jump): the game's own movement rules carry
// a real fighter's bones, and what is measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/struck-in-a-jump/register.ts'
import { FLINCH, OwnJump, type Rising } from '../src/features/struck-in-a-jump/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { GRAPH } from '../src/game/motion-graph.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { launchUp, makeMoveState, stepMove } from '../src/game/move.ts'

const DT = 1 / 60
const DEG = 180 / Math.PI
const SIDES = ['fire', 'water', 'earth', 'air'] as const
const libs = new Map<string, FullLibrary>()
const libOf = (el: string): FullLibrary => {
  if (!libs.has(el)) libs.set(el, fighter(el))
  return libs.get(el)!
}
let undo: void | (() => void)
const mount = () => { undo = plugin.mount!({} as FeatureContext) }
const unmount = () => { undo?.(); undo = undefined }
afterEach(unmount)

interface Tick { jump?: boolean; hit?: number; stagger?: boolean; launch?: number }

/** A fighter who faces +Z and moves ahead at `vz` m/s, on the game's own movement. */
class Fighter {
  readonly hero: TestHero
  readonly mv = makeMoveState()
  constructor(el: string, readonly vz = 0) {
    this.hero = new TestHero(libOf(el), false)
  }

  tick(o: Tick = {}): void {
    const { hero, mv, vz } = this
    const { holder, drive, state } = hero
    stepMove(mv, { wantX: 0, wantZ: vz, jump: !!o.jump, dodge: false, faceX: 0, faceZ: 1 } as Parameters<typeof stepMove>[1], DT)
    if (o.launch) launchUp(mv, o.launch)
    holder.position.x += mv.vx * DT
    holder.position.z += mv.vz * DT
    holder.position.y = mv.y
    holder.updateMatrixWorld(true)
    const told: Partial<CaptainState> = {
      speed: Math.hypot(mv.vx, mv.vz), grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped,
      landed: mv.landed, landImpact: mv.landImpact, landKind: mv.landKind, landFall: mv.landFall, crouching: mv.crouchT >= 0, height: mv.y,
      hits: state.hits + (o.hit === undefined ? 0 : 1), hitWeight: o.hit ?? state.hitWeight, hitSide: 'front',
      staggers: state.staggers + (o.stagger ? 1 : 0), staggerLen: 0.8,
    }
    Object.assign(state, told)
    drive.follow(holder.matrixWorld.elements, DT)
    drive.wish(0, vz ? 1 : 0, false)
    drive.update(DT, state)
    holder.updateMatrixWorld(true)
  }

  get state(): string {
    return this.hero.drive.body.graph.state
  }

  /** How far the trunk is from upright (degrees). */
  tilt(): number {
    const v = this.hero.at('neck_01').sub(this.hero.at('pelvis'))
    return Math.acos(v.y / v.length()) * DEG
  }

  /** The sharper of both knees (degrees; 0 is a straight leg). */
  fold(): number {
    const { hero } = this
    return Math.max(...(['l', 'r'] as const).map((s) => {
      const knee = hero.at(`calf_${s}`)
      return hero.at(`thigh_${s}`).sub(knee).negate().angleTo(hero.at(`foot_${s}`).sub(knee)) * DEG
    }))
  }
}

/** `at`: what happens at a tick, counted from the press of Jump (0). */
function play(el: string, at: Record<number, Tick>, vz = 0, ticks = 110) {
  const f = new Fighter(el, vz)
  for (let i = 0; i < 70; i++) f.tick()
  const states: string[] = []
  const turns: number[][] = []
  let tilt = 0
  let fold = 0
  for (let i = 0; i < ticks; i++) {
    f.tick(at[i])
    states.push(f.state)
    turns.push(f.hero.turns())
    tilt = Math.max(tilt, f.tilt())
    if (Math.abs(f.mv.vy) < 3 && !f.mv.grounded) fold = Math.max(fold, f.fold())
  }
  return { states, turns, tilt, fold, flung: states.some((s) => s.startsWith('flung')) }
}
const JUMP: Tick = { jump: true }
const HIT: Tick = { hit: 0.2 }

describe('whose rise is it', () => {
  const look = (o: Partial<Rising>): Rising => ({ grounded: false, vy: 0, jumped: false, doubleJumped: false, flipped: false, staggers: 0, ...o })
  it('a jump is the fighter\'s own until it lands', () => {
    const j = new OwnJump()
    expect(j.see(look({ grounded: true }))).toBe(false)
    expect(j.see(look({ vy: 9, jumped: true }))).toBe(true)
    expect(j.see(look({ vy: 7 }))).toBe(true)
    expect(j.see(look({ vy: -6 }))).toBe(true)
    expect(j.see(look({ vy: 8, doubleJumped: true }))).toBe(true)
    expect(j.see(look({ grounded: true }))).toBe(false)
  })
  it('a launch is not, from the ground or in the middle of a jump', () => {
    const j = new OwnJump()
    j.see(look({ grounded: true }))
    expect(j.see(look({ vy: 6 }))).toBe(false)
    j.see(look({ grounded: true }))
    j.see(look({ vy: 9, jumped: true }))
    j.see(look({ vy: 2 }))
    expect(j.see(look({ vy: 6 }))).toBe(false)
    expect(j.see(look({ vy: 5 }))).toBe(false)
  })
  it('a blow that staggers takes the jump away, one from before the jump does not', () => {
    const j = new OwnJump()
    j.see(look({ grounded: true, staggers: 1 }))
    expect(j.see(look({ vy: 9, jumped: true, staggers: 2 }))).toBe(true)
    expect(j.see(look({ vy: 8, staggers: 2 }))).toBe(true)
    expect(j.see(look({ vy: 7, staggers: 3 }))).toBe(false)
    expect(j.see(look({ vy: 6, staggers: 3 }))).toBe(false)
  })
  it('a flinch stays under what takes the whole body', () => expect(FLINCH).toBeLessThan(GRAPH.strong))
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: a light blow on the way up makes them flinch, and the jump goes on', (el) => {
    for (const hit of [0, 0.3, 0.9]) {
      const was = play(el, { 0: JUMP, 9: { hit } })
      mount()
      const now = play(el, { 0: JUMP, 9: { hit } })
      const clean = play(el, { 0: JUMP })
      unmount()
      if (hit === 0.3) console.info(`${el}: trunk off upright ${was.tilt.toFixed(0)} -> ${now.tilt.toFixed(0)} deg (a jump nobody meets ${clean.tilt.toFixed(0)}), knees at the top ${now.fold.toFixed(0)} of ${clean.fold.toFixed(0)}`)
      expect(was.flung).toBe(true)
      expect(was.tilt).toBeGreaterThan(60)
      expect(now.flung).toBe(false)
      expect(now.states).toEqual(clean.states)
      expect(now.tilt).toBeLessThan(clean.tilt + 25)
      expect(now.fold).toBeGreaterThan(clean.fold - 15)
      // it is still seen: the body is not where it would be without the blow
      expect(now.turns[14]).not.toEqual(clean.turns[14])
    }
  })

  it('jumping right after a blow is a jump, and so is one out of a run', () => {
    const cases = [[{ 0: { hit: 0.2 }, 1: JUMP }, 0], [{ 0: JUMP, 9: { hit: 0.2 } }, 9]] as const
    const old = cases.map(([at, vz]) => play('fire', at, vz).flung)
    mount()
    expect(cases.map(([at, vz]) => play('fire', at, vz).flung)).toEqual([false, false])
    console.info(`thrown before, out of a blow and out of a run: ${old}`)
    expect(old[1]).toBe(true)
  })

  it.each([
    ['a blow that throws them off the ground', { 0: { hit: 0.5, launch: 7 } }],
    ['one that staggers them in a jump', { 0: JUMP, 9: { hit: 1.2, stagger: true } }],
    ['one that throws a jumper higher', { 0: JUMP, 20: { hit: 0.5, launch: 8 } }],
  ] as [string, Record<number, Tick>][])('%s still does', (_, at) => {
    mount()
    expect(play('fire', at).flung).toBe(true)
  })

  it('leaves everything else as it is, to the last bit', () => {
    const all = () => [
      play('fire', {}), play('fire', {}, 1.6), play('fire', {}, 9), play('fire', { 0: JUMP }), play('fire', { 0: JUMP }, 9),
      play('fire', { 5: { hit: 0.3 } }), play('fire', { 5: { hit: 0.9 } }, 5), play('fire', { 5: { hit: 1.2, stagger: true } }),
      play('fire', { 0: { hit: 0.5, launch: 7 } }), play('fire', { 0: JUMP, 9: { hit: 1.2, stagger: true } }),
    ].map((p) => p.turns)
    const plain = all()
    mount()
    expect(all()).toEqual(plain)
  })

  it('is gone when it is taken out', () => {
    mount()
    expect(play('fire', { 0: JUMP, 9: { hit: 0.2 } }).flung).toBe(false)
    unmount()
    expect(play('fire', { 0: JUMP, 9: { hit: 0.2 } }).flung).toBe(true)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = (hits: boolean, jumps = true) => {
      const f = new Fighter('fire')
      const go = () => { for (let i = 0; i < 600; i++) f.tick(jumps && i % 60 === 0 ? JUMP : hits && i % 60 === 9 ? HIT : undefined) }
      go()
      let least = Infinity
      for (let n = 0; n < 5; n++) {
        gc()
        const from = process.memoryUsage().heapUsed
        go()
        least = Math.min(least, (process.memoryUsage().heapUsed - from) / 600)
      }
      return least
    }
    const was = [each(false), each(true)]
    /** what a flinch costs the motion graph by itself, on somebody who stands */
    const flinch = each(true, false) - each(false, false)
    mount()
    const now = [each(false), each(true)]
    console.info(`bytes a tick, jumping once a second: ${was[0].toFixed(0)} -> ${now[0].toFixed(0)}, and hit each time ${was[1].toFixed(0)} -> ${now[1].toFixed(0)}; a flinch on the ground is ${flinch.toFixed(0)}`)
    expect(Math.max(...now)).toBeLessThan(6000)
    // by itself it costs nothing; hit, there is the graph's own flinch over the jump
    expect(now[0] - was[0]).toBeLessThan(150)
    expect(now[1] - now[0]).toBeLessThan(flinch + 300)
  })
})

// OV-70: short chains of casts, each asked for as the one before lets go: the rules by themselves, and the plugin round the
// game's own move runner. `npx vitest run tests/ov70-elemental-combo-chains.vitest.ts`
import { readdirSync, readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { MoveRunner, inside, makeField } from '../src/features/charged-techniques/seam.ts'
import { Casts, type Actor } from '../src/features/ov70-elemental-combo-chains/casts.ts'
import plugin, { MODES, createComboChains } from '../src/features/ov70-elemental-combo-chains/register.ts'
import { ChainRing } from '../src/features/ov70-elemental-combo-chains/ring.ts'
import { CHAIN, CastChain, REWARDS, isAttack } from '../src/features/ov70-elemental-combo-chains/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { ElementId } from '../src/game/elements.ts'
import { FULL_CHARGE, HoldCharge, boostOf, chargeElement, chargeNow, showCharge } from '../src/game/hold-charge.ts'
import { makeMoveState } from '../src/game/move.ts'

const FOLDER = new URL('../src/features/ov70-elemental-combo-chains/', import.meta.url)
const DT = 1 / 60
/** three attacks of each element that are ready soon again */
const KIT: readonly (readonly [ElementId, readonly [string, string, string]])[] = [
  ['earth', ['splitstone', 'slab-shot', 'stone-kick']],
  ['fire', ['fire-jabs', 'fire-ball', 'fire-axe']],
  ['water', ['water-jet', 'water-whip', 'ice-spikes']],
  ['air', ['air-push', 'air-blade', 'air-crescent']],
]

// ---- the rules -----------------------------------------------------------------------------------------------------------

describe('the clock of a chain', () => {
  /** A cast that holds the body for `hold` s; the next button goes down `at` s after it lets go (below 0: before). */
  const ask = (c: CastChain, at: number, hold = 0.8): void => {
    const n = Math.round((hold + at) / DT)
    for (let i = 1; i <= n; i++) c.step(DT, Math.max(0, hold - i * DT), false)
    // (it waits for its move until the body is free)
    for (let i = n + 1; i * DT < hold; i++) c.step(DT, hold - i * DT, true)
  }
  const three = (at: number, ids = ['a', 'b', 'c']): string[] => {
    const c = new CastChain()
    return ids.map((id, i) => {
      if (i) ask(c, at)
      return c.cast(id)
    })
  }

  it('three different casts in time are a chain; then it begins anew', () => {
    for (const at of [-CHAIN.early + 0.03, 0, 0.2, CHAIN.late - 0.03]) expect(three(at), `${at} s`).toEqual(['open', 'link', 'finish'])
    expect(three(0.1, ['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['open', 'link', 'finish', 'open', 'link', 'finish'])
  })

  it('too soon, too late or the same button again is none', () => {
    expect(three(-CHAIN.early - 0.05)).toEqual(['open', 'open', 'open'])
    expect(three(CHAIN.late + 0.05)).toEqual(['open', 'open', 'open'])
    expect(three(0.1, ['a', 'a', 'a'])).toEqual(['open', 'open', 'open'])
    expect(three(0.1, ['a', 'b', 'a']), 'nor the first one of the chain').toEqual(['open', 'link', 'open'])
  })

  it('a hammered button does not get there by its last press', () => {
    const c = new CastChain()
    c.cast('a')
    for (let i = 1; i <= 48; i++) c.step(DT, 0.8 - i * DT, i % 8 < 2)
    expect([c.hurried, c.ripe]).toEqual([true, false])
    expect(c.cast('b')).toBe('open')
  })

  it('a button held in time may charge first, and one that came to nothing may be tried again', () => {
    const c = new CastChain()
    c.cast('a')
    ask(c, 0.1)
    for (let t = 0; t < 1.4; t += DT) c.step(DT, 0, true)
    expect(c.cast('b')).toBe('link')
    ask(c, 0.1)
    for (let t = 0; t < 1; t += DT) c.step(DT, 0, true)
    c.step(DT, 0, false)
    expect(c.ripe).toBe(true)
    c.step(DT, 0, true)
    expect(c.cast('c')).toBe('finish')
    c.cast('a')
    ask(c, 0.1)
    for (let t = 0; t < CHAIN.wait + 0.1; t += DT) c.step(DT, 0, true)
    expect(c.count, 'but not for ever').toBe(0)
  })

  it('a follow-up starts the clock over', () => {
    const c = new CastChain()
    c.cast('a')
    ask(c, 0.3)
    ask(c, 0.3)
    expect([c.count, c.cast('b')]).toEqual([1, 'link'])
  })

  it('only attacks count, just those the game lets a held button charge', () => {
    const [moves] = Object.values(import.meta.glob<Record<string, unknown>>('../src/game/*-moves.ts', { eager: true })).filter((m) => 'canCharge' in m)
    const can = moves.canCharge as (id: string) => boolean
    const book = Object.values(moves).find((v): v is Record<string, { plans: { marks: [string, number][] }[] }> => !!v && typeof v === 'object' && 'splitstone' in v)!
    const ids = Object.keys(book)
    expect(ids.length).toBeGreaterThan(50)
    for (const id of ids) expect(isAttack(id, book[id].plans[0].marks), id).toBe(can(id))
  })
})

// ---- round the game's own runner -----------------------------------------------------------------------------------------

type Hands = { id: string | null; charge: number; stamina: number; frame: number; plan: { cancel: number; rate: number } | null; cd: Record<string, number>; frozen: number }
const offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.splice(0).reverse()) off()
  showCharge(chargeNow.match, false)
  vi.restoreAllMocks()
})

function context(mode = 'duel') {
  const scene = new THREE.Scene()
  const it = { mode, phase: 'play', paused: false }
  const ctx = { scene, get mode() { return it.mode }, get phase() { return it.phase }, get paused() { return it.paused }, hook: () => null, player: () => null } as unknown as FeatureContext
  return { ctx, scene, it }
}

/** A duel's tick for the player: the real runner, its clock, its book of moves, its held button. */
function match(el: ElementId, on = true) {
  const body = (id: number, z: number) => ({ id, x: 0, z, yaw: id === 1 ? 0 : Math.PI, alive: true, hp: 220, maxHp: 220, stunT: 0, mv: makeMoveState() })
  const me = body(1, 0)
  const holds: { id: string; down: boolean; at: number }[] = []
  const taken = { moves: [] as string[], punch: false, jump: false }
  const runner = Object.create(MoveRunner.prototype) as MoveRunner
  Object.assign(runner, {
    held: new HoldCharge(), heldYaw: 0, loosed: 0, world: makeField(), sides: [], bodies: [], ai: null, begun: null, stats: { thrown: 0 }, casts: {}, all: false, open: null, targets: [],
    input: { stance: 'x', blocking: false, takeElement: () => 0, take: () => ((taken.moves.length = 0), taken), takeHolds: () => holds.splice(0) },
  })
  const inner = runner as unknown as { sides: { f: { body: { el: string } } }[]; bodies: unknown[]; newSide(a: unknown, i: number, book: undefined, lead: number): never }
  inner.sides = [me, body(2, 5)].map((a, i) => inner.newSide(a, i, undefined, 0.5))
  inner.bodies = inner.sides.map((s) => s.f.body)
  inner.sides.forEach((s) => (s.f.body.el = el))
  const { ctx, scene, it: at } = context()
  const mine = createComboChains()
  if (on) {
    offs.push(mine.mount!(ctx) as () => void)
    mine.update!(ctx, DT)
  }
  const s = inside(runner).sides[0].f.state as unknown as Hands
  const stick = { x: 0, z: 0, sprint: false, jump: false, riding: false }
  const tick = (live = true): string | null => {
    const { started } = runner.drive(me, stick, live, DT)
    if (on) mine.update!(ctx, DT)
    return started
  }
  /** Ticks until the move under way has let go, and `more` seconds (below 0: so long before). */
  const until = (more: number): void => {
    while (s.id && s.plan && (s.plan.cancel - s.frame) / (30 * s.plan.rate) > Math.max(0, -more) + 1e-6) tick()
    for (let t = 0; t < more - 1e-6; t += DT) tick()
  }
  /** A tapped button; the tick in which its move begins. */
  const cast = (id: string): string | null => {
    holds.push({ id, down: true, at: 0 }, { id, down: false, at: 0 })
    for (let i = 0; i < 40; i++) {
      const started = tick()
      if (started) return started
    }
    return null
  }
  const world = inside(runner).world as unknown as { things: { boost?: { size: number; damage: number; push: number } | null }[] }
  return { me, s, holds, tick, until, cast, runner, world, mine, scene, at, ctx, get now() { return mine.now! } }
}

describe('in a match', () => {
  it.each(KIT)('%s: the second goes off stronger, the third is the finisher and gives back', (el, [a, b, c]) => {
    const gift = REWARDS[chargeElement(el)]
    const { throws, blows } = chargeNow.match
    const play = (m: ReturnType<typeof match>) => [a, b, c].map((id) => {
      expect(m.cast(id)).toBe(id)
      const now = { charge: m.s.charge, stamina: m.s.stamina, first: m.s.cd[a] }
      m.until(0.1)
      return now
    })
    const plain = play(match(el, false))
    const m = match(el)
    const mine = play(m)
    expect(plain.map((o) => o.charge)).toEqual([0, 0, 0])
    expect(mine[0]).toEqual(plain[0])
    expect(mine[1].charge).toBeCloseTo(gift.second)
    expect(mine[1].stamina - plain[1].stamina).toBeCloseTo(gift.sip)
    expect(mine[2].charge).toBeCloseTo(gift.finisher)
    expect(mine[2].stamina - plain[2].stamina).toBeCloseTo(Math.min(100 - plain[2].stamina, gift.sip + gift.breath))
    expect(plain[2].first, 'the first move still cools').toBeGreaterThanOrEqual(0)
    expect(mine[2].first).toBeCloseTo(plain[2].first * (1 - gift.cool))
    expect(m.now.casts.made).toEqual({ opened: 1, links: 1, finishers: 1, lost: 0 })
    expect(m.now.ring.sent).toBe(2)
    expect([chargeNow.match.throws, chargeNow.match.blows], 'nobody takes it for a held button').toEqual([throws, blows])
  })

  it('the finisher that flies is larger and harder, by the game\u2019s own rule', () => {
    const m = match('fire')
    m.cast('fire-jabs')
    m.until(0.1)
    m.cast('fire-whip')
    m.until(0.1)
    m.world.things.length = 0
    m.cast('fire-ball')
    let seen: unknown = null
    for (let i = 0; i < 60 && !seen; i++) {
      m.tick()
      seen = m.world.things.find((t) => t.boost)?.boost ?? null
    }
    expect(seen).toEqual(boostOf('flame', REWARDS.flame.finisher))
    for (const el of ['stone', 'flame', 'tide', 'gale'] as const) {
      const k = 1 + (FULL_CHARGE[el].damage - 1) * REWARDS[el].finisher
      expect(k, `${el}: less than half a held button's`).toBeGreaterThan(1.2)
      expect(k).toBeLessThan(1.5)
    }
  })

  it('pressed a little before the move lets go it links as well; hammered it does not', () => {
    const m = match('air')
    m.cast('air-push')
    m.until(-0.1)
    m.cast('air-blade')
    expect(m.s.charge).toBeCloseTo(REWARDS.gale.second)
    m.until(-0.3)
    m.cast('air-crescent')
    expect([m.s.charge, m.now.casts.made.finishers, m.now.casts.chain.count]).toEqual([0, 0, 1])
  })

  it('a held button charges on top of it', () => {
    const m = match('water')
    m.cast('water-jet')
    m.until(0.1)
    m.holds.push({ id: 'ice-spikes', down: true, at: 0 })
    for (let t = 0; t < 0.9; t += DT) m.tick()
    const { level } = chargeNow.match
    expect(level).toBeGreaterThan(0.4)
    m.holds.push({ id: 'ice-spikes', down: false, at: 0 })
    expect(m.tick()).toBe('ice-spikes')
    expect(m.s.charge).toBeCloseTo(level + REWARDS.tide.second, 1)
    expect(m.now.casts.made.links).toBe(1)
  })

  it('a blow, the end of the round, a dodge or a wall ends it', () => {
    const ends: ((m: ReturnType<typeof match>) => void)[] = [
      (m) => ((m.me.stunT = 0.2), m.tick(), (m.me.stunT = 0)),
      (m) => void m.tick(false),
      (m) => ((m.s.frozen = 1), m.tick(), (m.s.frozen = 0)),
      (m) => (m.cast('dodge'), m.until(0.1)),
      (m) => (m.cast('stone-wall'), m.until(0.1)),
    ]
    ends.forEach((end, i) => {
      const m = match('earth')
      m.cast('splitstone')
      m.until(0.05)
      end(m)
      m.until(0)
      m.cast('slab-shot')
      expect([m.s.charge, m.now.casts.made.links], `end ${i}`).toEqual([0, 0])
    })
  })

  it('no breath, no cast, no reward', () => {
    const m = match('fire')
    m.cast('fire-jabs')
    m.until(0.05)
    m.s.stamina = 3
    expect(m.cast('fire-ball')).toBeNull()
    expect(m.now.casts.made.links).toBe(0)
  })
})

// ---- the plugin ----------------------------------------------------------------------------------------------------------

describe('the plugin', () => {
  it('works in matches only, and leaves nothing behind', () => {
    const { drive } = MoveRunner.prototype
    const p = createComboChains()
    const { ctx, scene, it: at } = context('menu')
    const off = p.mount!(ctx) as () => void
    expect(scene.children.length).toBe(1)
    for (const mode of ['menu', 'city', ...MODES]) {
      at.mode = mode
      p.update!(ctx, DT)
      expect(p.now!.casts.on, mode).toBe(MODES.includes(mode))
      p.onModeChange!(ctx, 'menu')
      expect(p.now!.casts.on).toBe(false)
    }
    at.phase = 'ended'
    p.update!(ctx, DT)
    expect(p.now!.casts.on).toBe(false)
    off()
    expect([scene.children.length, p.now, MoveRunner.prototype.drive]).toEqual([0, null, drive])
  })

  it('a mistake of its own switches it off and never stops the game', () => {
    const say = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const m = match('earth')
    vi.spyOn(m.now.casts, 'after').mockImplementation(() => {
      throw new Error('no')
    })
    expect(m.cast('splitstone')).toBe('splitstone')
    m.until(0.1)
    expect(m.now.casts.on).toBe(false)
    expect(say).toHaveBeenCalledOnce()
  })

  it('has no button, no page, no light and no sound of its own, and no word of anybody else\u2019s', () => {
    expect(plugin.id).toBe('ov70-elemental-combo-chains')
    const files = readdirSync(FOLDER, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(ts|md|cjs)$/.test(f.name)).map((f) => `${f.parentPath}/${f.name}`)
    expect(files.length).toBeGreaterThan(4)
    for (const f of [...files, new URL(import.meta.url).pathname]) {
      const text = readFileSync(f, 'utf8')
      expect(text.match(BANNED)?.[0], f).toBeUndefined()
      if (!f.startsWith(FOLDER.pathname)) continue
      expect(text, f).not.toMatch(/PointLight|SpotLight|new AudioContext|Math\.random|Math\.hypot/)
      if (f.endsWith('.ts')) expect(text, f).not.toMatch(/createElement|innerHTML|document\.|addEventListener|\.hud\b/)
    }
  })
})

describe('the ring', () => {
  it('one mesh; nothing drawn at rest; it closes as the move lets go', () => {
    const scene = new THREE.Scene()
    const ring = new ChainRing(scene)
    const c = new CastChain()
    const tell = (ring.mesh.geometry.getAttribute('aTell') as THREE.BufferAttribute).array
    expect([scene.children.length, ring.mesh.visible]).toEqual([1, false])
    c.cast('a')
    const seen: number[] = []
    for (let left = CHAIN.lead - DT; left > 0; left -= DT) {
      c.step(DT, left, false)
      ring.update(DT, 'tide', 1, 2, true, c, false)
      seen.push(tell[0])
    }
    expect(ring.mesh.visible).toBe(true)
    expect(seen.every((v, i) => !i || v < seen[i - 1])).toBe(true)
    expect(tell[1], 'a press is in time').toBeGreaterThan(0.9)
    for (let i = 0; i < 5; i++) ring.burst('flame', i, 0, i % 2 > 0)
    ring.update(DT, 'tide', 1, 2, true, c, true)
    expect([...ring.mesh.instanceMatrix.array].every(Number.isFinite)).toBe(true)
    for (let i = 0; i < 90; i++) ring.update(DT, 'tide', 1, 2, false, c, false)
    expect(ring.mesh.visible).toBe(false)
    ring.dispose()
    expect(scene.children.length).toBe(0)
  })
})

it('leaves under 2,000 bytes a tick behind, a chain after another without a rest', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const casts = new Casts(new ChainRing(new THREE.Scene()), () => null)
  casts.on = true
  // (the runner's place is taken by plain numbers, so that whatever is left behind is ours)
  const marks = [['gather', 6], ['raise', 12]] as const
  const plan = { marks, cancel: 24, rate: 1 }
  const ids = ['splitstone', 'slab-shot', 'stone-kick']
  const state = { id: null as string | null, plan, follow: false, frame: 1, want: null as string | null, frozen: 0, book: Object.fromEntries(ids.map((id) => [id, plan])), cd: { splitstone: 1 } as Record<string, number>, charge: 0, stamina: 60 }
  const runner = { sides: [{ f: { body: { el: 'earth' }, state, shocked: false } }], held: { id: null } } as unknown as MoveRunner
  const me = { x: 3, z: 4, alive: true, stunT: 0 }
  let n = 0
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++, n++) {
      const k = n % 48
      const started = k === 0 ? ids[((n / 48) | 0) % 3] : null
      if (started) {
        state.id = started
        state.frame = 1
        state.charge = 0
        state.stamina = 60
      } else state.frame++
      state.want = k > 44 ? ids[(((n / 48) | 0) + 1) % 3] : null
      me.x = 3 + (n % 200)
      casts.after(runner, me as Actor, true, DT, started)
      casts.draw(DT, false)
    }
  }
  run(6000)
  const kept: number[] = []
  for (let i = 0; i < 11; i++) {
    gc()
    const heap = process.memoryUsage().heapUsed
    run(576)
    kept.push((process.memoryUsage().heapUsed - heap) / 576)
  }
  const bytes = kept.sort((a, b) => a - b)[5]
  console.log(`ov70-elemental-combo-chains: ${bytes.toFixed(0)} bytes a tick (most ${kept[10].toFixed(0)})`)
  expect(casts.made.finishers).toBeGreaterThan(50)
  expect(casts.made.lost).toBe(0)
  expect(kept[10]).toBeLessThan(2000)
})

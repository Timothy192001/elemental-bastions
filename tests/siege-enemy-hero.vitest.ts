// The enemy hero's own body in a base siege (src/features/siege-enemy-hero): what it is told of the fight, that the fight is
// the same with it, the private parts of the game it reads, and what it costs.
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS, toElement, type FactionId } from '../src/bases/core/index.ts'
import { CHAMPION, hurtChampion, makeChampion, type Champion } from '../src/bases/integration/stage3/champion.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { HeroMind } from '../src/features/foe-fight-rhythm/champion-mind.ts'
import { HERO_RHYTHM } from '../src/features/foe-fight-rhythm/rhythm.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin, { enemyHero } from '../src/features/siege-enemy-hero/register.ts'
import { ATTACKS, Acting, HURT, KEEP, NEAR, blowTime, hasBody } from '../src/features/siege-enemy-hero/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { makeCaptainState, type CaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'

const DT = 1 / 60
const silent = { sign() {}, aim() {}, struck() {}, broken() {} }
const free = (): void => {}

/** The enemy hero against a player who stands there, and what their body is told. */
function duel(faction: FactionId, minded = true) {
  const c = makeChampion('defender', 0, 0, 0, 1)
  const hero = { x: 0, z: 5, yaw: Math.PI, up: true }
  const mind = new HeroMind(faction, 900, 3, silent)
  if (minded) c.mind = mind
  const s = makeCaptainState()
  const acting = new Acting()
  const el = toElement(faction)
  const step = (each?: (s: CaptainState, c: Champion) => void): void => {
    if (minded) mind.step(c, hero, DT, free, () => {})
    acting.update(s, c, faction, el, hero, DT)
    each?.(s, c)
  }
  acting.update(s, c, faction, el, hero, DT)
  return { c, s, mind, hero, acting, step, el }
}

describe('what their body is told', () => {
  it('has a body up close only, and does not flicker at the edge', () => {
    for (const tier of ['low', 'medium', 'high'] as const) {
      expect(hasBody(NEAR[tier] - 1, tier, false)).toBe(true)
      expect(hasBody(NEAR[tier] + 1, tier, false)).toBe(false)
      expect(hasBody(NEAR[tier] + 1, tier, true)).toBe(true)
      expect(hasBody(NEAR[tier] + KEEP + 1, tier, true)).toBe(false)
    }
  })

  it('lands each blow of its element in the very moment the siege does', () => {
    for (const el of ['earth', 'water', 'fire', 'air'] as const) for (const { dur, hitAt } of COMBOS[el]) {
      expect(blowTime(0, dur, hitAt)).toBe(0)
      expect(blowTime(CHAMPION.hitAt, dur, hitAt)).toBeCloseTo(hitAt, 6)
      expect(blowTime(0.6, dur, hitAt)).toBeCloseTo(dur, 6)
      let last = -1
      for (let t = 0; t <= 0.7; t += 0.01) {
        const now = blowTime(t, dur, hitAt)
        expect(now).toBeGreaterThanOrEqual(last)
        last = now
      }
    }
  })

  it("strikes with the blows of its element, as many as the faction's attack has", () => {
    for (const faction of FACTION_IDS) {
      const d = duel(faction)
      const attacks: number[][] = []
      let was = -1
      let swing = -1
      for (let i = 0; i < 60 * 30; i++) d.step((s, c) => {
        if (c.swing >= 0 && swing < 0) attacks.push([])
        if (s.comboStep >= 0 && s.comboStep !== was) attacks.at(-1)!.push(s.comboStep)
        if (s.comboStep >= 0) {
          expect(s.comboDur).toBe(COMBOS[d.el][s.comboStep].dur)
          expect(s.foeDist).toBeLessThanOrEqual(3)
        }
        was = s.comboStep
        swing = c.swing
      })
      expect(attacks.length, faction).toBeGreaterThan(3)
      for (const list of ATTACKS[faction]) expect(list.length, faction).toBe(HERO_RHYTHM[faction].next.length + 1)
      // (the last may still be under way)
      attacks.slice(0, -1).forEach((a, i) => expect(a, `${faction} ${i}`).toEqual(ATTACKS[faction][i % ATTACKS[faction].length]))
    }
  })

  it('goes through the whole chain against soldiers', () => {
    const { c, s, step } = duel('flame', false)
    const seen: number[] = []
    for (let k = 0; k < 6; k++) {
      for (c.swing = 0; c.swing < 0.6; c.swing += DT) step()
      seen.push(s.comboStep)
      c.swing = -1
      step()
      expect(s.comboStep).toBe(-1)
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 0])
  })

  it('looks at the player, and guards when it does', () => {
    const { s, mind, hero, step } = duel('stone')
    let up = 0
    for (let i = 0; i < 60 * 12; i++) step((q, c) => {
      expect(q.blocking).toBe(mind.guards && c.swing < 0)
      if (q.blocking) up++
    })
    expect(up).toBeGreaterThan(60)
    hero.x = 40
    step()
    expect(s.blocking).toBe(false)
    expect(s.lookYaw).toBe(0)
  })
})

describe('struck', () => {
  it('flinches on the side the blow came from, and staggers when it is held', () => {
    const { c, s, step } = duel('tide', false)
    c.yaw = 0
    step()
    const at = { front: [0, 3], back: [0, -3], left: [3, 0], right: [-3, 0] } as const
    let n = 0
    for (const [side, [x, z]] of Object.entries(at)) {
      hurtChampion(c, 40, 6, c.x + x, c.z + z)
      step()
      expect(s.hits, side).toBe(++n)
      expect(s.hitSide).toBe(side)
      expect(s.hitWeight).toBeGreaterThan(0)
      c.kx = c.kz = 0
      for (let i = 0; i < 20; i++) step()
    }
    hurtChampion(c, 40, 6, c.x, c.z + 3, 0.45)
    step()
    expect([s.staggers, s.staggered, s.hits]).toEqual([1, true, n])
    expect(s.staggerLen).toBeCloseTo(0.45)
    c.stun = 0
    step()
    expect(s.staggered).toBe(false)
  })

  it('does not twitch under the scratches of a crowd', () => {
    const { c, s, step } = duel('flame', false)
    for (let i = 0; i < 120; i++) {
      hurtChampion(c, c.maxHp * HURT.least * 0.5, 0, c.x, c.z + 1)
      step()
    }
    expect(s.hits + s.guardHits + s.staggers).toBe(0)
  })

  it('takes it on the guard from the front only', () => {
    const { c, s, mind, step } = duel('stone')
    while (!s.blocking) step()
    const from = (k: number): void => void hurtChampion(c, 40, 6, c.x + Math.sin(c.yaw) * k, c.z + Math.cos(c.yaw) * k)
    from(2)
    step()
    expect([s.guardHits, s.hits]).toEqual([1, 0])
    for (let i = 0; i < 20; i++) step()
    expect(mind.guards).toBe(true)
    from(-2)
    step()
    expect([s.guardHits, s.hits]).toEqual([1, 1])
  })

  it('springs back only by itself: a shove is no leap', () => {
    const { c, s, step } = duel('gale', false)
    hurtChampion(c, 40, 30, c.x, c.z + 2)
    step()
    expect(s.dashT).toBe(-1)
    c.kx = c.kz = 0
    step()
    c.kz -= HERO_RHYTHM.gale.back!
    step()
    expect([s.dashT, s.dashBack]).toEqual([0, true])
    for (let i = 0; i < 30; i++) step()
    expect(s.dashT).toBe(-1)
  })

  it('falls, and comes back without the old wounds', () => {
    const { c, s, acting, step } = duel('tide', false)
    hurtChampion(c, 1e5, 4, c.x, c.z + 1)
    step()
    expect(s.alive).toBe(false)
    const n = s.hits + s.staggers
    Object.assign(c, { up: true, hp: c.maxHp * 0.7, deadT: 0 })
    acting.fresh()
    step()
    expect(s.alive).toBe(true)
    expect(s.hits + s.staggers).toBe(n)
  })
})

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })
const siege = (player: 'attacker' | 'defender' = 'attacker'): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g', 'h'].map(men),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})

describe('in a siege', () => {
  it('there is one enemy hero, whichever side the player is on, drawn with a key below 0', () => {
    for (const player of ['attacker', 'defender'] as const) {
      const m = siege(player)
      expect(m.champions).toHaveLength(1)
      expect(m.champions[0].side).not.toBe(player)
      const f = m.figures().filter((q) => q.key <= 0)
      expect(f).toHaveLength(1)
      expect(f[0].side).toBe(m.champions[0].side)
    }
  })

  it('changes nothing in the fight', () => {
    const play = (watched: boolean): string => {
      const m = siege()
      const s = makeCaptainState()
      const a = new Acting()
      m.hero = { x: 0, z: -40, yaw: 0, up: true }
      m.begin()
      m.command({ command: 'attack-wall' })
      for (let t = 0; t < 40; t += 1 / 20) {
        const c = m.champions[0]
        m.hero.x = c.x + 3
        m.hero.z = c.z - 2
        m.step(1 / 20)
        m.events.length = 0
        if (watched) a.update(s, c, 'stone', 'earth', m.hero, 1 / 20)
      }
      return JSON.stringify([m.champions[0], m.own('attacker'), m.own('defender'), m.figures().map((f) => [f.x, f.z])])
    }
    expect(play(true)).toBe(play(false))
  }, 30_000)
})

describe('the plugin', () => {
  afterEach(() => vi.unstubAllGlobals())
  const ctx = () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    return { camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene(), renderer: { domElement: { height: 390 } } } as unknown as FeatureContext
  }

  it('finds the private parts it reads, and gives everything back', () => {
    const proto = Stage3.prototype as unknown as Record<string, unknown>
    const names = ['init', 'ready', 'draw', 'figure', 'dispose']
    const was = names.map((n) => proto[n])
    for (const f of was) expect(f).toBeTypeOf('function')
    // (`cut`, `leader`, `h` and `match` are fields: named in the source as they are here)
    const source = readFileSync('src/bases/integration/stage3/stage3.ts', 'utf8')
    for (const n of ['private cut: SiegeCutscene', 'private leader:', 'private readonly h: Stage3Host', 'this.cut && this.leader && f.key < 0', 'f.deadT - 3.8) * 1.1']) expect(source).toContain(n)
    const off = plugin.mount!(ctx()) as () => void
    names.forEach((n, i) => expect(proto[n], n).not.toBe(was[i]))
    off()
    names.forEach((n, i) => expect(proto[n], n).toBe(was[i]))
  })

  it('leaves everybody to the crowd while there is no body', () => {
    const proto = Stage3.prototype as unknown as { figure(f: object, dt: number): void }
    const own = proto.figure
    const drawn = vi.fn()
    proto.figure = drawn
    const off = plugin.mount!(ctx()) as () => void
    try {
      for (const key of [-1, 4]) proto.figure.call({}, { key }, DT)
      expect(drawn).toHaveBeenCalledTimes(2)
      expect(enemyHero()).toBeNull()
    } finally {
      off()
      proto.figure = own
    }
  })

  it('puts nothing on the page, and uses no name of somebody else', () => {
    const dir = new URL('../src/features/siege-enemy-hero/', import.meta.url)
    for (const f of readdirSync(dir).filter((n) => /\.(ts|md)$/.test(n))) {
      const text = readFileSync(new URL(f, dir), 'utf8')
      expect(text, f).not.toMatch(/createElement|innerHTML|addEventListener/)
      expect(text, f).not.toMatch(new RegExp(['ava' + 'tar', 'ben' + 'der', '\\bben' + 'd'].join('|'), 'i'))
    }
  })
})

describe('on a real skeleton', () => {
  it('guards, strikes and is struck without a boot under the ground, for under 6,000 bytes a tick', () => {
    for (const [faction, name] of [['stone', 'earth'], ['gale', 'air']] as const) {
      const d = duel(faction)
      const h = new TestHero(fighter(name), false)
      h.drive.element = d.el
      Object.assign(d.s, { groundAt: () => 0 })
      const states = new Set<string>()
      let low = Infinity
      const tick = (): void => {
        d.step()
        h.holder.position.set(d.c.x, 0, d.c.z)
        h.holder.rotation.y = d.c.yaw
        h.holder.updateMatrixWorld(true)
        h.drive.follow(h.holder.matrixWorld.elements, DT)
        h.drive.update(DT, d.s)
      }
      for (let i = 0; i < 60 * 12; i++) {
        tick()
        states.add(h.drive.playing ? 'move' : h.drive.body.graph.state)
        h.holder.updateMatrixWorld(true)
        low = Math.min(low, h.at('ball_l').y, h.at('ball_r').y)
        expect(Number.isFinite(h.at('Head').y)).toBe(true)
      }
      expect(states.has('move'), faction).toBe(true)
      expect(states.size, faction).toBeGreaterThan(1)
      expect(low, faction).toBeGreaterThan(-0.04)
      for (let i = 0; i < 12_000; i++) tick()
      const runs: number[] = []
      for (let k = 0; k < 31; k++) {
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 240; i++) tick()
        const b = (process.memoryUsage().heapUsed - from) / 240
        if (b > 0) runs.push(b)
      }
      const mid = runs.sort((a, b) => a - b)[runs.length >> 1]
      console.log(`siege-enemy-hero, ${faction}: ${mid.toFixed(0)} bytes a tick`)
      expect(mid).toBeLessThan(6000)
    }
  }, 60_000)
})

// The siege overhaul's last gap (src/features/astra-siege-overhaul-finish-audit): the garrison outside the wall against the
// attackers' rams. The rules of who is in a ram's way and where a squad stands; whole attacks as the game fights them, with
// the long road, its outposts, the field army and the ram train; the defence, where nobody is sent but a ram is still held
// up; and what of the siege's private parts the plugin reads.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { attack } from '../src/features/astra-siege-overhaul-finish-audit/lab/probe.ts'
import plugin from '../src/features/astra-siege-overhaul-finish-audit/register.ts'
import { SALLY, goesFor, inWay, paceWith, placeAt, tooFar } from '../src/features/astra-siege-overhaul-finish-audit/rules.ts'
import { RamSally, isTrain } from '../src/features/astra-siege-overhaul-finish-audit/sally.ts'
import { RAM } from '../src/features/siege-ram-catapult/rules.ts'
import { SiegeTrain } from '../src/features/siege-ram-catapult/siege.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 20

describe('who is in a ram\'s way', () => {
  it('is measured on the ram train\'s own ram', () => {
    expect(SALLY.radius).toBe(RAM.radius)
  })

  it('stops a ram with enough soldiers in front of it, slows it with fewer', () => {
    expect(paceWith(0)).toBe(1)
    for (let n = 1; n < SALLY.stop; n++) expect(paceWith(n)).toBe(SALLY.slow)
    expect(paceWith(SALLY.stop)).toBe(0)
    expect(paceWith(40)).toBe(0)
  })

  it('counts those in front of it only, whichever way it looks', () => {
    for (const yaw of [0, 0.3, -0.7, Math.PI / 2, 2.5]) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw)
      const at = (ahead: number, across: number) => inWay(10, -80, yaw, 10 + fx * ahead + fz * across, -80 + fz * ahead - fx * across)
      expect(at(SALLY.radius + 0.8, 0), `${yaw} straight ahead`).toBe(true)
      expect(at(SALLY.radius + 0.8, SALLY.radius), `${yaw} at the edge of its front`).toBe(true)
      expect(at(SALLY.radius + 0.8, SALLY.radius + 1.5), `${yaw} beside its path`).toBe(false)
      expect(at(-2, 0), `${yaw} behind it`).toBe(false)
      expect(at(SALLY.radius + SALLY.path + 1, 0), `${yaw} still far ahead`).toBe(false)
    }
  })

  it('puts the first squad across its road, in its way, and the others at its sides', () => {
    const out = { x: 0, z: 0 }
    for (const yaw of [0, 0.32, -0.19]) {
      placeAt(-2, -100, yaw, true, 0, out)
      expect(inWay(-2, -100, yaw, out.x, out.z)).toBe(true)
      for (const slot of [1, 2]) {
        placeAt(-2, -100, yaw, true, slot, out)
        expect(inWay(-2, -100, yaw, out.x, out.z)).toBe(false)
        expect(Math.hypot(out.x + 2, out.z + 100)).toBeLessThan(SALLY.radius + SALLY.beside + 1)
      }
      // at the gate there is no room before it: nobody is sent between the ram and the wall
      placeAt(-2, FACE - RAM.stop, yaw, false, 0, out)
      expect(out.z).toBeLessThan(FACE - 1)
    }
  })

  it('sends squads outside the wall at a ram coming near, not one long past them or far off', () => {
    const z = FACE - 40
    expect(goesFor(0, z, 3, z - 15, true, FACE)).toBe(true)
    expect(goesFor(0, z, 3, z - SALLY.notice - 2, true, FACE)).toBe(false)
    expect(goesFor(0, z, 0, z + SALLY.passed + 3, true, FACE)).toBe(false)
    expect(goesFor(0, FACE - 25, 0, FACE - 4, false, FACE), 'one battering the gate is gone for').toBe(true)
    expect(goesFor(0, FACE - 2, 0, FACE - 6, true, FACE), 'the wall keeps its own').toBe(false)
    expect(tooFar(0, z, 0, z + SALLY.leash + 1)).toBe(true)
    expect(tooFar(0, z, 0, z + 10)).toBe(false)
  })
})

describe('the player\'s attack, as the game fights it', () => {
  // Every pairing would take a minute; three different ones show it (the lab plays them all).
  const pairs = [['flame', 'gale', 11], ['stone', 'tide', 24], ['gale', 'flame', 37]] as const

  it('no longer lets a lone ram reach the gate far ahead of the army', () => {
    for (const [a, d, seed] of pairs) {
      const before = attack(a, d, seed, false)
      const after = attack(a, d, seed, true)
      const s = after.sally!
      expect(s.train, 'the ram train is found among the followers').not.toBeNull()
      expect(s.sent, `${a} ${d}: squads go for the ram`).toBeGreaterThan(0)
      expect(s.held, `${a} ${d}: the ram is held up in the road`).toBeGreaterThan(0)
      expect(before.firstHit, `${a} ${d}: a ram reaches the gate without them`).toBeGreaterThan(0)
      expect(before.frontAtGate, `${a} ${d}: ... far ahead of the army`).toBeGreaterThan(20)
      // with them: later, and the army is up with it (or the ram never got there)
      if (after.firstHit >= 0) {
        expect(after.firstHit, `${a} ${d}: the first blow comes later`).toBeGreaterThan(before.firstHit + 4)
        expect(after.frontAtGate, `${a} ${d}: the army is close behind its ram`).toBeLessThan(before.frontAtGate - 8)
      }
      // and the siege is still to be won: the wall falls in the end
      expect(after.m.opening ?? after.win, `${a} ${d}: the wall still falls`).toBeTruthy()
    }
  }, 120_000)

  it('gives every squad back when the wall is down, to its own orders', () => {
    const r = attack('flame', 'gale', 11, true)
    expect(r.m.stage).not.toBe('outer')
    expect((r.sally!.info().squads as string[]).length).toBe(0)
  }, 60_000)
})

describe('a defence', () => {
  it('sends none of the player\'s guard anywhere, but a ram still cannot roll through soldiers in its way', () => {
    const m = new SiegeMatch({
      seed: 7, attacker: 'stone', defender: 'flame', wallLevel: 2, turretLevel: 2, player: 'defender', trophies: { attack: 700, defend: 700 },
      attackers: ['a', 'b', 'c', 'd'].map((id) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })),
      defenders: ['e', 'f', 'g'].map((id) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })),
      steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    const sally = new RamSally(m)
    const train = new SiegeTrain(m, 'defender')
    sally.link([sally, train])
    expect(sally.sallies).toBe(false)
    expect(sally.train).toBe(train)
    m.begin()
    const tick = () => {
      m.step(DT)
      sally.step(DT)
      train.step(DT)
      sally.settle(DT)
      m.events.length = 0
    }
    let ram = train.engines.find((e) => e.kind === 'ram')
    for (let t = 0; t < 30 && !(ram?.state === 'rolling' && ram.rolled > 30); t += DT) {
      tick()
      ram = train.engines.find((e) => e.kind === 'ram')
    }
    expect(ram?.state).toBe('rolling')
    // a squad of the garrison across its road
    const band = [...m.bands.values()].find((b) => b.q.side === 'defend' && b.q.members.length >= SALLY.stop)!
    const spot = { x: 0, z: 0 }
    const pin = () => {
      placeAt(ram!.x, ram!.z, ram!.yaw, true, 0, spot)
      band.q.members.forEach((s, i) => {
        s.x = spot.x + (i - band.q.members.length / 2) * 0.7 * Math.cos(ram!.yaw)
        s.z = spot.z - (i - band.q.members.length / 2) * 0.7 * Math.sin(ram!.yaw)
      })
    }
    pin()
    tick()
    tick()
    const from = ram!.rolled
    for (let t = 0; t < 2; t += DT) {
      pin()
      tick()
    }
    expect(ram!.rolled - from, 'held in the road').toBeLessThan(0.3)
    expect(sally.held).toBeGreaterThan(1)
    expect(sally.sent, 'nobody of the player\'s is sent').toBe(0)
    // they step aside: it rolls on
    for (const s of band.q.members) s.x += 30
    const was = ram!.rolled
    for (let t = 0; t < 1.5; t += DT) tick()
    expect(ram!.rolled - was).toBeGreaterThan(RAM.speed * 0.8)
  })
})

describe('the plugin in the game', () => {
  afterEach(() => vi.restoreAllMocks())

  it('is a plugin of its folder, with nothing on the page', () => {
    expect(plugin.id).toBe('astra-siege-overhaul-finish-audit')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(plugin.mount).toBeTypeOf('function')
    expect(plugin.update).toBeUndefined()
  })

  it('reads only what the siege\'s stage still has: its followers, made in init, and its announcer', () => {
    const src = readFileSync(new URL('../src/bases/integration/stage3/stage3.ts', import.meta.url), 'utf8')
    expect(src).toMatch(/private followers: Followers\[\]/)
    expect(src).toMatch(/private readonly h: Stage3Host/)
    expect(src).toMatch(/init\(\): void \{[\s\S]*?this\.followers = followersOf\(m\)/)
    expect(src).toMatch(/update\(dt: number\): void \{[\s\S]*?for \(const f of this\.followers\) f\.step\(dt\)/)
    expect(readFileSync(new URL('../src/bases/integration/stage3/types.ts', import.meta.url), 'utf8') + src).toMatch(/announce\(text: string\): void/)
  })

  it('links the train in init, settles after each tick, and gives the stage back as it was', () => {
    const init = vi.spyOn(Stage3.prototype, 'init').mockImplementation(() => {})
    const update = vi.spyOn(Stage3.prototype, 'update').mockImplementation(() => {})
    const ownInit = Stage3.prototype.init
    const ownUpdate = Stage3.prototype.update
    const stop = plugin.mount!({} as FeatureContext) as () => void
    expect(Stage3.prototype.init).not.toBe(ownInit)
    const m = new SiegeMatch({
      seed: 3, attacker: 'flame', defender: 'tide', wallLevel: 1, turretLevel: 1, player: 'attacker', trophies: { attack: 500, defend: 500 },
      attackers: [{ id: 'a', troops: [{ role: 'vanguard', tier: 1, count: 6 }] }], defenders: [{ id: 'd', troops: [{ role: 'vanguard', tier: 1, count: 6 }] }],
    })
    // the stage's own init makes the followers: the plugin's muster is among those `followersOf` asks
    const made = followersOf(m)
    const mine = made.find((f): f is RamSally => f instanceof RamSally)!
    expect(mine).toBeDefined()
    const train = new SiegeTrain(m, 'attacker')
    const said: string[] = []
    const stage = Object.assign(Object.create(Stage3.prototype) as Stage3, { match: m, followers: [...made, train], h: { announce: (t: string) => said.push(t) } })
    Stage3.prototype.init.call(stage)
    expect(init).toHaveBeenCalledTimes(1)
    expect(isTrain(train, m)).toBe(true)
    expect(mine.train, 'the ram train is found').toBe(train)
    mine.say('a word')
    expect(said).toEqual(['a word'])
    const settle = vi.spyOn(mine, 'settle')
    Stage3.prototype.update.call(stage, DT)
    expect(update).toHaveBeenCalledTimes(1)
    expect(settle).toHaveBeenCalledWith(DT)
    stop()
    expect(Stage3.prototype.init).toBe(ownInit)
    expect(Stage3.prototype.update).toBe(ownUpdate)
    expect(followersOf(m).some((f) => f instanceof RamSally), 'no sally once it is taken down').toBe(false)
  })
})

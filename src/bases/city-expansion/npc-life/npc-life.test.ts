// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/npc-life/npc-life.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { newWallet } from '../../economy/wallet/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { MASTERY, newMastery, skillPoints } from '../../progression/mastery/index.ts'
import { BOUNTY, BOUNTY_TASKS, bountiesFor, countEvent, listBounties, localDay, newBounties, normalizeBounties, planClaim, rewardOf, type BountyState } from './bounties.ts'
import { collapse } from './collapse.ts'
import { CityNpcLifeController, NPC_LIFE, claimBountyReward, getActiveBaseBounties, interactWithNpc, payBounty, siteFromLayout, type NpcLifeHost } from './index.ts'
import { SIEGE_TALK_MS, lineFor, namesFor, siegeTalk, type Topic } from './dialogue.ts'
import { ACTS } from './poses.ts'
import { Routine } from './routine.ts'
import { castPeople } from './site.ts'
import { tradeMaterial } from './surfaces.ts'
import { NPC_ROLES, type CityNews } from './types.ts'

let passed = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
  } catch (e) {
    console.error(`FAILED: ${name}`)
    throw e
  }
  passed++
}
const HOUR = 3_600_000
const NOW = new Date(2026, 5, 10, 15).getTime()
const news: CityNews = { baseLevel: 3 }
const DAY = localDay(NOW)

// ---- the day's jobs

test('five jobs a day, one from everybody, one with a Skill Point; the same seed gives the same', () => {
  for (let day = DAY; day < DAY + 60; day++) for (let seed = 1; seed < 5; seed++) {
    const s = bountiesFor(newBounties(), day, seed, news)
    const list = listBounties(s)
    assert.deepEqual([...list.map((b) => b.giver)].sort(), [...NPC_ROLES].sort())
    assert.equal(list.reduce((n, b) => n + b.reward.skillPoints, 0), BOUNTY.skillPointsADay)
    assert.ok(list.every((b) => b.reward.gold > 0 && b.reward.essence > 0 && !b.done && !b.claimed && b.goal >= 1 && b.goal <= 4))
    assert.deepEqual(bountiesFor(newBounties(), day, seed, news), s)
  }
})
test('every job comes up, and yesterday\'s mostly does not come again', () => {
  const seen = new Set<string>()
  let state = newBounties()
  let again = 0
  for (let day = DAY; day < DAY + 100; day++) {
    const next = bountiesFor(state, day, 1, news)
    again += next.bounties.filter((b) => state.bounties.some((o) => o.task === b.task)).length
    next.bounties.forEach((b) => seen.add(b.task))
    state = next
  }
  assert.equal(seen.size, Object.keys(BOUNTY_TASKS).length)
  assert.ok(again < 150, `${again} of 500 the same as the day before`)
})
test('the same day, or a clock set back, gives nothing new', () => {
  const s = bountiesFor(newBounties(), DAY, 1, news)
  assert.equal(bountiesFor(s, DAY, 9, news), s)
  assert.equal(bountiesFor(s, DAY - 3, 1, news), s)
  assert.equal(bountiesFor(s, DAY + 1, 1, news).day, DAY + 1)
})
test('finished walls are not asked for', () => {
  for (let day = DAY; day < DAY + 60; day++) assert.ok(!bountiesFor(newBounties(), day, 1, { baseLevel: 10, wallsMaxed: true }).bounties.some((b) => b.task === 'raise-wall'))
})
test('a day is the calendar day of the device', () => {
  assert.equal(localDay(new Date(2026, 5, 10, 0, 1).getTime()), localDay(new Date(2026, 5, 10, 23, 59).getTime()))
  assert.equal(localDay(new Date(2026, 5, 11, 0, 1).getTime()), DAY + 1)
})
const one = (task: keyof typeof BOUNTY_TASKS, count = 0): BountyState => ({ day: DAY, bounties: [{ task, level: 1, skillPoints: 1, count, seen: [], claimed: false }] })
test('counting: to the goal and no further, different ones only where it says so', () => {
  assert.equal(countEvent(one('trade-two'), 'market-trade', 9).bounties[0].count, 2)
  const s = one('trade-two')
  for (const [event, amount] of [['gear-forged', 1], ['market-trade', 0], ['market-trade', NaN], ['market-trade', -4]] as const) assert.equal(countEvent(s, event, amount), s)
  let m = one('meet-citizens')
  for (const who of ['citizen-1', 'citizen-1', '', 'citizen-2', 'citizen-1']) m = countEvent(m, 'citizen-met', 1, who)
  assert.equal(m.bounties[0].count, 2)
})
test('a job is paid once, when it is done', () => {
  const id = `${DAY}:forge-one`
  assert.deepEqual(planClaim(one('forge-one'), id), { ok: false, error: 'unfinished' })
  assert.deepEqual(planClaim(one('forge-one', 1), `${DAY - 1}:forge-one`), { ok: false, error: 'unknown' })
  const done = planClaim(one('forge-one', 1), id)
  assert.ok(done.ok)
  if (!done.ok) return
  assert.deepEqual(done.reward, { gold: 90, essence: 14, skillPoints: 1 })
  assert.deepEqual(planClaim(done.state, id), { ok: false, error: 'already-claimed' })
})
test('a higher base pays more', () => {
  const at = (level: number): number => rewardOf({ task: 'forge-one', level, skillPoints: 0 }).gold
  for (let l = 2; l <= 10; l++) assert.ok(at(l) > at(l - 1))
  assert.equal(at(99), at(10))
  assert.equal(at(NaN), at(1))
})
test('a damaged save becomes a safe one, a good one stays', () => {
  for (const bad of [null, 3, 'x', [], {}, { day: 'x' }, { day: -4 }, { day: Infinity }]) assert.deepEqual(normalizeBounties(bad), newBounties())
  const s = normalizeBounties({ day: DAY, bounties: [
    null, { task: 'toString' }, { task: 'forge-one', count: 99, skillPoints: 50, level: 400, claimed: 'yes' }, { task: 'raise-one' },
    { task: 'trade-two', count: 0, claimed: true, skillPoints: 1 }, { task: 'meet-citizens', count: 3, seen: ['a', 'a', 7, 'b'] },
  ] })
  assert.deepEqual(s.bounties.map((b) => [b.task, b.count, b.skillPoints, b.level, b.claimed]), [['forge-one', 1, 1, 10, false], ['trade-two', 2, 0, 1, true], ['meet-citizens', 2, 0, 1, false]])
  const good = countEvent(bountiesFor(newBounties(), DAY, 4, news), 'squad-trained')
  assert.deepEqual(normalizeBounties(JSON.parse(JSON.stringify(good))), good)
})
test('pay: gold and essence to the vault\'s brim, a Skill Point as insight up to its limit', () => {
  const reward = { gold: 100, essence: 20, skillPoints: 1 }
  const a = payBounty({ wallet: newWallet({ gold: 50, essence: 5 }), mastery: newMastery() }, reward, 'job')
  assert.deepEqual([a.wallet.gold, a.wallet.essence, a.paid], [150, 25, reward])
  assert.equal(skillPoints(a.mastery) - skillPoints(newMastery()), 1)
  const full = payBounty({ wallet: newWallet({ gold: 950, essence: 200 }), mastery: { ...newMastery(), insight: MASTERY.insight.mostPoints * MASTERY.insight.perPoint } }, reward, 'job', { gold: 1000, essence: 100 })
  assert.deepEqual([full.wallet.gold, full.wallet.essence, full.paid], [1000, 200, { gold: 50, essence: 0, skillPoints: 0 }])
})

// ---- what they say

test('everybody has a whole line for everything, in every faction', () => {
  const topics: Topic[] = ['greeting', 'growth', 'siege', 'offer', 'waiting', 'ready', 'thanks', 'finished']
  const bounty = listBounties(one('trade-two'))[0]
  const said = new Map<string, Set<string>>()
  for (const faction of FACTION_IDS) {
    const all = new Set<string>()
    for (const role of NPC_ROLES) for (const topic of topics) for (const level of [1, 5, 10]) for (const won of [[true], [true, true, true], [false]]) for (let pick = 0; pick < 6; pick++) {
      const line = lineFor({ faction, role, topic, now: NOW, pick, bounty, news: { baseLevel: level, sieges: won.map((w, i) => ({ won: w, at: NOW - (i + 1) * HOUR })) } })
      assert.ok(line.length > 8 && line.length < 170, `${faction} ${role} ${topic}: ${line}`)
      assert.ok(!/[{}]|undefined|NaN|null/.test(line), line)
      if (topic === 'greeting') all.add(line)
    }
    said.set(faction, all)
  }
  for (const a of FACTION_IDS) for (const b of FACTION_IDS) if (a !== b) assert.ok(![...said.get(a)!].every((l) => said.get(b)!.has(l)))
})
test('sieges are talked about while they are news', () => {
  const at = (ago: number, won: boolean): { won: boolean; at: number } => ({ won, at: NOW - ago })
  assert.equal(siegeTalk({ baseLevel: 1 }, NOW), null)
  assert.equal(siegeTalk({ baseLevel: 1, sieges: [at(SIEGE_TALK_MS + 1, true)] }, NOW), null)
  assert.equal(siegeTalk({ baseLevel: 1, sieges: [at(-HOUR, true)] }, NOW), null)
  assert.deepEqual(siegeTalk({ baseLevel: 1, sieges: [at(3 * HOUR, false), at(HOUR, true), at(2 * HOUR, true)] }, NOW), { won: true, wins: 2 })
  assert.deepEqual(siegeTalk({ baseLevel: 1, sieges: [at(HOUR, false), at(2 * HOUR, true)] }, NOW), { won: false, wins: 0 })
})
test('names: all different, the same for the same seed', () => {
  for (const f of FACTION_IDS) {
    assert.equal(new Set(namesFor(f, 3, 16)).size, 16)
    assert.deepEqual(namesFor(f, 3, 16), namesFor(f, 3, 16))
    assert.notEqual(namesFor(f, 3, 16).join(), namesFor(f, 4, 16).join())
  }
})

// ---- their day

test('they live: every station is reached, nobody walks through a wall or keeps standing in another', () => {
  FACTION_IDS.forEach((faction, seed) => {
    const site = siteFromLayout(starterBaseLayout(faction, seed + 1))
    const cast = castPeople(faction, seed + 1, 6, site)
    assert.deepEqual(castPeople(faction, seed + 1, 6, site), cast)
    assert.equal(new Set(cast.map((p) => p.id)).size, 10)
    for (const p of cast) {
      assert.ok(p.stations.length > 0, p.id)
      for (const s of p.stations) assert.ok(site.walkable(s.x, s.z, 0.3), `${faction} ${p.id} stands in a wall`)
    }
    const r = new Routine(cast, site, seed + 1, {})
    const acts = new Set<string>()
    const walked = cast.map(() => 0)
    let close = 0
    for (let i = 0; i < 180 * 20; i++) {
      const was = r.minds.map((m) => [m.x, m.z])
      r.update(1 / 20, null)
      r.minds.forEach((m, k) => {
        const d = Math.hypot(m.x - was[k][0], m.z - was[k][1])
        assert.ok(d < 0.13, `${faction} ${m.person.id} jumps ${d} m`)
        assert.ok([m.x, m.z, m.yaw, m.look, m.speed].every(Number.isFinite))
        assert.ok(site.walkable(m.x, m.z, 0.3), `${faction} ${m.person.id} in a wall`)
        walked[k] += d
        acts.add(m.act)
        for (let o = 0; o < k; o++) if (Math.hypot(r.minds[o].x - m.x, r.minds[o].z - m.z) < 0.45) close++
      })
    }
    for (const act of ['walk', 'hammer', 'ledger', 'lookout', 'talk']) assert.ok(acts.has(act), `${faction}: nobody does ${act}`)
    assert.ok(walked.filter((d) => d > 10).length >= 7, `${faction}: ${walked.map(Math.round)}`)
    assert.ok(close < 400, `${faction}: ${close} close moments`)
  })
})
test('poses: hands stay before or beside the body and nothing jumps', () => {
  for (const [id, act] of Object.entries(ACTS)) {
    let was: readonly number[] | null = null
    for (let t = 0; t <= act.seconds + 1e-6; t += 1 / 60) {
      const p = act.pose(Math.min(t, act.seconds))
      const now = [...p.l.at, ...p.r.at, ...p.waist, ...p.chest, ...p.head, ...p.hips]
      assert.ok(now.every(Number.isFinite), id)
      for (const h of [p.l, p.r]) {
        assert.ok(h.at[1] > 0.7 && h.at[1] < 1.75, `${id}: a hand at ${h.at}`)
        assert.ok(Math.hypot(h.at[0] - 0.2, h.at[1] - 1.42, h.at[2]) < 0.72, `${id}: out of reach ${h.at}`)
      }
      if (was) now.forEach((v, i) => assert.ok(Math.abs(v - was![i]) < 0.12, `${id} jumps at ${t}`))
      was = now
    }
    if (act.loop) {
      const [a, b] = [act.pose(0), act.pose(act.seconds)]
      a.r.at.forEach((v, i) => assert.ok(Math.abs(v - b.r.at[i]) < 0.02, `${id} does not close`))
    }
  }
})

// ---- what they are made of

test('thinning keeps a closed skin closed, across its texture seam, and an open edge in place', () => {
  // a tube: rings of 48 with a seam (the first corner twice, at u 0 and u 1), open above and below
  const around = 48
  const rows = 40
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  for (let y = 0; y <= rows; y++) for (let a = 0; a <= around; a++) {
    const t = ((a % around) / around) * Math.PI * 2
    const r = 0.2 + 0.03 * Math.sin(y / 5)
    positions.push(Math.sin(t) * r, y / rows, Math.cos(t) * r)
    normals.push(Math.sin(t), 0, Math.cos(t))
    uvs.push(a / around, y / rows)
    if (y < rows && a < around) {
      const o = y * (around + 1) + a
      index.push(o, o + 1, o + around + 1, o + 1, o + around + 2, o + around + 1)
    }
  }
  const n = positions.length / 3
  const mesh = { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), index, shell: new Uint8Array(n), bone: new Uint16Array(n) }
  const [near, far] = collapse(mesh, [900, 300])
  for (const [tri, most] of [[near, 900], [far, 300]] as const) {
    assert.ok(tri.length / 3 <= most && tri.length / 3 > most * 0.8, `${tri.length / 3} of ${most}`)
    const key = (i: number): string => [0, 1, 2].map((k) => Math.round(mesh.positions[i * 3 + k] * 1e4)).join()
    const edges = new Map<string, number>()
    let area = 0
    for (let t = 0; t < tri.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const e = [key(tri[t + k]), key(tri[t + ((k + 1) % 3)])].sort().join(' ')
        edges.set(e, (edges.get(e) ?? 0) + 1)
      }
      const u = [0, 1, 2].map((k) => mesh.uvs[tri[t + k] * 2])
      assert.ok(Math.max(...u) - Math.min(...u) < 0.5, 'a triangle runs back over the whole picture')
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => mesh.positions[tri[t + k] * 3 + j]))
      const [p, q] = [b.map((v, j) => v - a[j]), c.map((v, j) => v - a[j])]
      area += Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / 2
    }
    for (const [e, count] of edges) {
      const rim = e.split(' ').every((c) => c.split(',')[1] === '0') || e.split(' ').every((c) => c.split(',')[1] === '10000')
      assert.equal(count, rim ? 1 : 2, `a hole at ${e}`)
    }
    assert.ok(Math.abs(area - 1.27) < 0.12, `${area}`)
  }
})
test('the tools\' surfaces: the same for the same faction, painted, not flat', () => {
  const [a, b, c] = [tradeMaterial('flame'), tradeMaterial('flame'), tradeMaterial('tide')]
  const data = (t: typeof a): Uint8Array => (t.material.map!.image as unknown as { data: Uint8Array }).data
  assert.ok(data(a).every((v, i) => v === data(b)[i]))
  assert.ok(data(a).some((v, i) => v !== data(c)[i]))
  assert.ok(a.material.normalMap && a.material.roughnessMap && a.material.metalnessMap)
  for (const t of [a, b, c]) t.dispose()
})

// ---- the controller

function city(o: { faction?: (typeof FACTION_IDS)[number]; broken?: boolean; position?: { x: number; y: number; z: number }; yaw?: number; baseLevel?: number } = {}) {
  const kept = { bounties: null as BountyState | null, gold: 0, essence: 0, points: 0, now: NOW, broken: o.broken ?? false }
  const host: NpcLifeHost = {
    read: () => ({ news: { baseLevel: o.baseLevel ?? 1 }, bounties: kept.bounties && JSON.parse(JSON.stringify(kept.bounties)) }),
    commit(next, reward) {
      if (kept.broken) return false
      kept.bounties = next
      kept.gold += reward?.gold ?? 0
      kept.essence += reward?.essence ?? 0
      kept.points += reward?.skillPoints ?? 0
      return true
    },
    now: () => kept.now,
  }
  const talks: (string | null)[] = []
  const heard: string[] = []
  const life = new CityNpcLifeController({ faction: o.faction ?? 'stone', seed: 2, host, bodiless: true, parent: null, position: o.position, yaw: o.yaw, onTalk: (t) => talks.push(t && t.id), onGreet: (_, line) => heard.push(line) })
  return { life, kept, talks, heard }
}
const finish = (life: CityNpcLifeController): void => {
  for (const e of ['squad-trained', 'dummy-struck', 'market-trade', 'gear-forged', 'wall-upgraded', 'building-upgraded'] as const) life.record(e, 3)
  for (let i = 0; i < 4; i++) {
    life.record('citizen-met', 1, `c${i}`)
    life.record('district-seen', 1, `d${i}`)
    life.record('wall-post-seen', 1, `p${i}`)
  }
}
test('a day in the city: five jobs, done, paid once, five new ones tomorrow', () => {
  const { life, kept } = city()
  const today = getActiveBaseBounties(life)
  assert.equal(today.length, 5)
  assert.deepEqual(claimBountyReward(life, today[0].id), { ok: false, error: 'unfinished' })
  finish(life)
  for (const b of today) {
    const r = claimBountyReward(life, b.id)
    assert.ok(r.ok && r.line.length > 5)
    assert.deepEqual(claimBountyReward(life, b.id), { ok: false, error: 'already-claimed' })
  }
  assert.equal(kept.gold, today.reduce((n, b) => n + b.reward.gold, 0))
  assert.equal(kept.essence, today.reduce((n, b) => n + b.reward.essence, 0))
  assert.equal(kept.points, 1)
  kept.now += 24 * HOUR
  assert.ok(life.getActiveBaseBounties().every((b) => !b.claimed && b.progress === 0))
  assert.deepEqual(claimBountyReward(life, today[0].id), { ok: false, error: 'unknown' })
})
test('another faction\'s city has the same jobs, not five more', () => {
  const a = city()
  finish(a.life)
  claimBountyReward(a.life, a.life.getActiveBaseBounties()[0].id)
  const b = city({ faction: 'tide' })
  b.kept.bounties = a.kept.bounties
  assert.deepEqual(b.life.getActiveBaseBounties(), a.life.getActiveBaseBounties())
})
test('what cannot be stored is not paid, and not lost before the city closes', () => {
  const { life, kept } = city({ broken: true })
  finish(life)
  const id = life.getActiveBaseBounties()[0].id
  assert.deepEqual(life.claimBountyReward(id), { ok: false, error: 'not-stored' })
  assert.equal(kept.gold, 0)
  kept.broken = false
  assert.ok(life.claimBountyReward(id).ok)
})
test('walking up: a prompt, a greeting, a talk that ends when you go', () => {
  for (const place of [undefined, { position: { x: 300, y: 5, z: -40 }, yaw: 1.1 }]) {
    const { life, talks, heard } = city(place)
    life.update(0.05, null)
    const smith = life.interactions.find((i) => i.zoneId === 'npc:blacksmith')!
    assert.ok(smith.enabled)
    if (place) assert.ok(Math.hypot(smith.x - 300, smith.z + 40) < 60, 'the prompt stands where the city does')
    const beside = { x: smith.x + 0.9, z: smith.z + 0.9 }
    for (let i = 0; i < 100; i++) life.update(0.05, beside)
    assert.ok(heard.length > 0, 'nobody says hello')
    const talk = interactWithNpc(life, smith.zoneId)
    assert.ok(talk && talk.role === 'blacksmith' && talk.lines.length === 2 && talk.bounty?.giver === 'blacksmith')
    assert.equal(life.talking?.id, 'blacksmith')
    for (let i = 0; i < 60; i++) life.update(0.05)
    assert.equal(life.talking?.id, 'blacksmith')
    const inHim = { x: smith.x + 0.1, z: smith.z }
    life.keepApart(inHim)
    const d = Math.hypot(inHim.x - smith.x, inHim.z - smith.z)
    assert.ok(Math.abs(d - NPC_LIFE.apart) < 1e-6 || Math.abs(d - 0.1) < 1e-6)
    life.update(0.05, { x: smith.x + 9, z: smith.z })
    assert.equal(life.talking, null)
    assert.deepEqual(talks, ['blacksmith', null])
    assert.equal(interactWithNpc(life, 'nobody'), null)
  }
})
test('meeting citizens counts by itself', () => {
  const { life, kept } = city()
  kept.bounties = one('meet-citizens')
  for (const id of ['citizen-1', 'citizen-2', 'citizen-2', 'citizen-3']) life.interactWithNpc(id)
  assert.ok(life.getActiveBaseBounties()[0].done)
})
test('two cities of a seed are one and the same, and closing twice is fine', () => {
  const [a, b] = [city(), city()]
  for (let i = 0; i < 200; i++) for (const c of [a, b]) c.life.update(0.05, null)
  assert.deepEqual(a.life.npcs, b.life.npcs)
  assert.deepEqual(a.life.interactions, b.life.interactions)
  a.life.interactWithNpc('market')
  a.life.dispose()
  a.life.dispose()
  assert.equal(a.talks[a.talks.length - 1], null)
  assert.equal(a.life.interactWithNpc('market'), null)
  a.life.update(0.05, null)
  a.life.record('market-trade')
})

console.log(`npc-life: ${passed} tests passed`)

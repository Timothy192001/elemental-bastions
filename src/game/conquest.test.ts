import assert from 'node:assert/strict'
import { CONQUEST_POSTS, pickPost, spawnPost, startOwners, startTickets, teamCount } from './conquest.ts'
import { BASE_POS, ORDER } from './elements.ts'
import { HAZARDS, LAGOON, heightAt, ridgeColliders, slopeAt } from './terrain.ts'
import { POSTS, Posts } from './posts.ts'
import { normalizeSetup, teamsFor } from './modes.ts'

// five posts: a doorstep per bastion between it and the centre, plus the centre
assert.equal(CONQUEST_POSTS.length, 5)
for (const p of CONQUEST_POSTS) {
  if (p.home) {
    const b = BASE_POS[p.home]
    const toBase = Math.hypot(p.x - b.x, p.z - b.z)
    assert.ok(toBase > 30 && toBase < 75, `${p.id} sits outside its base, on its doorstep (${toBase.toFixed(1)} m)`)
    for (const o of ORDER) if (o !== p.home) assert.ok(Math.hypot(p.x - BASE_POS[o].x, p.z - BASE_POS[o].z) > toBase + 20)
  }
  // standable ground: not in the lagoon, a lava / ice pool or a ridge, not on a steep slope
  assert.ok(Math.hypot(p.x - LAGOON.x, p.z - LAGOON.z) > LAGOON.r + p.radius, `${p.id} clear of the lagoon`)
  for (const h of HAZARDS) assert.ok(Math.hypot(p.x - h.x, p.z - h.z) > h.r + p.radius, `${p.id} clear of hazards`)
  for (const c of ridgeColliders()) assert.ok(Math.hypot(p.x - c.x, p.z - c.z) > c.r + 1.5, `${p.id} clear of ridges`)
  assert.ok(slopeAt(p.x, p.z) < 0.5, `${p.id} on gentle ground`)
  assert.ok(Number.isFinite(heightAt(p.x, p.z)))
}

// owners and tickets for each team setup
for (const teams of ['ffa', 'duo', 'solo'] as const) {
  const t = teamsFor(normalizeSetup({ mode: 'conquest', teams }, 'fire'), 'fire')
  const n = teamCount(t)
  assert.equal(n, teams === 'ffa' ? 4 : 2)
  const owners = startOwners(t)
  for (const [i, p] of CONQUEST_POSTS.entries()) assert.equal(owners[i], p.home ? t[p.home] : -1)
  const tk = startTickets(t)
  assert.equal(tk.reduce((a, b) => a + b, 0), 4 * POSTS.ticketsPerBastion)
  if (teams === 'solo') assert.deepEqual(tk, [60, 180])
}

// bots: go for the nearest post their team does not hold; a threatened own post first; defenders hold home
{
  const t = teamsFor(normalizeSetup({ mode: 'conquest', teams: 'ffa' }, 'earth'), 'earth')
  const posts = new Posts(CONQUEST_POSTS, startOwners(t), startTickets(t))
  const me = t.earth
  const home = CONQUEST_POSTS.find((p) => p.home === 'earth')!
  const pick = pickPost(posts.views, me, home.x, home.z, false, home.id)!
  assert.equal(pick.id, 'centre', 'from the doorstep, the neutral centre is the nearest prize')
  assert.equal(pickPost(posts.views, me, 0, 0, true, home.id)!.id, home.id)
  const raid = pickPost(posts.views, me, home.x, home.z, false, home.id, true)!
  assert.ok(raid.id.startsWith('door-') && raid.id !== home.id, 'a raider goes for an enemy doorstep')
  posts.views[0].contested = true // someone is on the Earth doorstep
  assert.equal(pickPost(posts.views, me, -45, -45, false, null)!.id, home.id, 'halfway home: back to defend it')
  // team holds everything: nothing to take
  for (const v of posts.views) {
    v.owner = me
    v.progress = 1
    v.contested = false
  }
  assert.equal(pickPost(posts.views, me, 0, 0, false, null), null)
  // respawn at the held post nearest where you fell; none held: null (home)
  assert.equal(spawnPost(posts.views, me, 5, 5)!.id, 'centre')
  assert.equal(spawnPost(posts.views, t.fire, 0, 0), null)
}

console.log('conquest tests passed')

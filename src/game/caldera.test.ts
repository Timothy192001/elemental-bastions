import assert from 'node:assert/strict'
import { LAKE_MIST_TIME, lakeMist, CALDERA, SIDES, bowlHeight as bowlAt, calderaBases, calderaHeight, edgeColliders, gateToShoreSlope, lakeGround, notchCut as notchAt, rimRise as rimAt, tooDeep, lakeWay, inOpenLake, crossesLake } from './caldera.ts'
import { KAGAMI_CALDERA, type Bowl } from './map-defs.ts'

const B = KAGAMI_CALDERA.terrain.bowl as Bowl
const L = KAGAMI_CALDERA.lake!
const bowlHeight = (r: number, a: number) => bowlAt(B, r, a)
const rimRise = (a: number) => rimAt(B, a)
const notchCut = (a: number, r: number) => notchAt(B, a, r)

// heights at the centre, the waterline, the shore, the terraces and the rim (look plan Step 85 / 86)
{
  const { lake, shore, city, rim, fieldLimit, worldHalf } = CALDERA
  assert.equal(bowlHeight(0, 0), lake.floor)
  assert.ok(Math.abs(bowlHeight(lake.r, 0) - lake.surface) < 1e-9, 'lake edge at the waterline')
  assert.ok(Math.abs(bowlHeight(shore.r, 0)) < 1e-9, 'shore at 0')
  for (let r = 0; r < rim.to; r += 2) assert.ok(bowlHeight(r + 2, 0) >= bowlHeight(r, 0) - 1e-9, `bowl rises outward at ${r}`)
  for (const b of Object.values(calderaBases())) {
    assert.equal(calderaHeight(b.x, b.z), city.height)
    assert.equal(calderaHeight(b.x * (1 - (city.plateau - 1) / city.dist), b.z * (1 - (city.plateau - 1) / city.dist)), city.height, 'terrace flat to its edge')
  }
  // the rim: highest at the north, the notch lowest at the west
  assert.ok(rimRise(0) > rimRise(Math.PI), 'north rim higher than south')
  assert.ok(bowlHeight(rim.to, Math.PI / 2) < bowlHeight(rim.to, 0) - 20, 'west notch cut down')
  assert.equal(notchCut(0, 230), 0)
  // the guide's rules (docs/adding-a-map.md) and the caldera's own
  const bases = Object.values(calderaBases())
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(bases[i].x - bases[j].x, bases[i].z - bases[j].z) >= 106)
  assert.ok(city.dist + 44 + 4 <= fieldLimit, 'wall plus 4 m inside the field')
  assert.ok(fieldLimit + 10 <= worldHalf)
  assert.ok(city.plateau >= 52)
  assert.ok(city.dist - city.plateau - city.ramp > shore.r, 'each terrace ramp ends outside the shore ring')
  assert.ok(fieldLimit < rim.from, 'play ends at the rim foot')
  for (const s of Object.keys(SIDES) as (keyof typeof SIDES)[]) assert.ok(gateToShoreSlope(s) <= CALDERA.maxPathSlope, `${s} gate to shore`)
  // the lake (Step 86): the island and causeways are dry and walkable, the open lake is too deep to wade
  assert.ok(calderaHeight(0, 0) >= L.islandTop - 1e-9, 'island top')
  for (const b of Object.values(calderaBases())) {
    const d = Math.hypot(b.x, b.z)
    for (let r = L.island; r <= CALDERA.shore.r; r += 1) {
      const h = calderaHeight((b.x / d) * r, (b.z / d) * r)
      assert.ok(!tooDeep(L, h), `causeway walkable at ${r} m`)
    }
  }
  assert.ok(tooDeep(L, calderaHeight(20, 20)), 'open lake too deep')
  assert.ok(!tooDeep(L, bowlHeight(41.5, 0)), 'the lake edge can be waded')
  assert.equal(lakeGround(L, calderaBases(), 150, 0, 3), 3, 'far from the lake nothing changes')
  // the round edge: colliders all round, just outside the field, none inside it
  const edge = edgeColliders(CALDERA.fieldLimit)
  assert.ok(edge.length > 150)
  for (const c of edge) assert.ok(Math.hypot(c.x, c.z) - c.r >= CALDERA.fieldLimit - 1e-6)
  for (let i = 0; i < edge.length; i++) {
    const n = edge[(i + 1) % edge.length]
    assert.ok(Math.hypot(edge[i].x - n.x, edge[i].z - n.z) < edge[i].r * 2, 'no gap a fighter fits through')
  }
  // the morning mist thins over the first minutes and never quite goes (Step 87.4)
  assert.equal(lakeMist(0), 1)
  assert.ok(lakeMist(120) < 1 && lakeMist(120) > LAKE_MIST_TIME.floor)
  assert.ok(Math.abs(lakeMist(LAKE_MIST_TIME.time) - LAKE_MIST_TIME.floor) < 1e-9)
  assert.equal(lakeMist(9999), lakeMist(LAKE_MIST_TIME.time))
  // Step 90: the hot pools stay off the roads (each city to the centre, and round the ring), out of the lake and the field edge
  {
    const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
      return Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t))
    }
    const bs = Object.values(calderaBases())
    const roads: [number, number, number, number][] = bs.map((b) => [b.x, b.z, 0, 0])
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) roads.push([bs[i].x, bs[i].z, bs[j].x, bs[j].z])
    for (const h of KAGAMI_CALDERA.hazards) {
      for (const r of roads) assert.ok(segDist(h.x, h.z, ...r) > h.r + 6, `pool at ${h.x}, ${h.z} off the roads`)
      assert.ok(Math.hypot(h.x, h.z) > CALDERA.shore.r + h.r + 4 && Math.hypot(h.x, h.z) < CALDERA.fieldLimit - h.r - 6)
    }
  }
  // Step 91: the Thousand Steps: flat bands, each a vaultable step above the last, clear of the city walls
  {
    const { useMap } = await import('./maps.ts')
    const { heightAt } = await import('./terrain.ts')
    const { stepAt } = await import('./caldera.ts')
    useMap('kagami-caldera')
    for (const t of KAGAMI_CALDERA.steps!) {
      const at = (r: number) => heightAt(Math.sin(t.angle) * r, Math.cos(t.angle) * r)
      const n = Math.floor((t.r1 - t.r0) / t.band)
      for (let b = 1; b < n; b++) {
        const lo = at(t.r0 + b * t.band - 1)
        const hi = at(t.r0 + b * t.band + 1)
        assert.ok(hi - lo > 0.8 && hi - lo < 2.4, `step ${b}: ${(hi - lo).toFixed(2)} m`)
        assert.ok(Math.abs(at(t.r0 + b * t.band + 2) - at(t.r0 + b * t.band + 4)) < 0.25, 'band floor flat')
      }
      for (const b of Object.values(calderaBases())) {
        for (let r = t.r0; r <= t.r1; r += 4) {
          for (const da of [-t.half, t.half]) {
            const x = Math.sin(t.angle + da) * r
            const z = Math.cos(t.angle + da) * r
            assert.ok(Math.hypot(x - b.x, z - b.z) > 44 + 6, 'terraces clear of the city walls')
          }
        }
      }
      assert.equal(stepAt(t, 0, 0), null)
    }
    useMap('bastions')
  }
  console.log('caldera tests passed')
}

// Step 95: bots never walk into the open lake; they reach the shrine by a causeway, the far shore round it,
// and leave the island the same way (a 1 m walker from 24 angles)
{
  const bases = calderaBases()
  assert.ok(inOpenLake(L, bases, 25, 25), 'between causeways is open water')
  assert.ok(!inOpenLake(L, bases, bases.air.x / 7, bases.air.z / 7 + 0) || Math.hypot(bases.air.x / 7, bases.air.z / 7) < L.island, 'a causeway is not')
  assert.ok(crossesLake(L, bases, 30, 60, 0, 0) || !inOpenLake(L, bases, 15, 30))
  const walk = (sx: number, sz: number, tx: number, tz: number) => {
    let x = sx
    let z = sz
    for (let i = 0; i < 900; i++) {
      if (Math.hypot(tx - x, tz - z) < 1.5) return i
      const w = lakeWay(L, bases, x, z, tx, tz)
      const d = Math.hypot(w.x - x, w.z - z) || 1
      x += ((w.x - x) / d) * Math.min(1, d)
      z += ((w.z - z) / d) * Math.min(1, d)
      assert.ok(!inOpenLake(L, bases, x, z), `walked into the lake at ${x.toFixed(1)},${z.toFixed(1)} from ${sx.toFixed(0)},${sz.toFixed(0)}`)
    }
    return -1
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + 0.07
    const sx = Math.sin(a) * 75
    const sz = Math.cos(a) * 75
    assert.ok(walk(sx, sz, 2, 2) >= 0, `shore ${i} reaches the shrine`)
    assert.ok(walk(-sx, -sz, sx, sz) >= 0, `shore ${i} reaches the far shore`)
    assert.ok(walk(Math.sin(a) * 5, Math.cos(a) * 5, sx, sz) >= 0, `island ${i} reaches the shore`)
  }
}

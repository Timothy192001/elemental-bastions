import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout } from '../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { CLOTHS, CLOTH_IDS, CUT_DEPTH, hemAt } from './cloths.ts'
import { fillShape } from './paintBanner.ts'
import { LEGIBLE } from './crestGenerator.ts'
import { planDots } from './bannerSpots.ts'
import { LOOP, stepClock } from './bannerClothAnim.ts'
import {
  ALL_HUNG, ARRANGEMENTS, BANNER_STORE_KEY, BORDERS, CHARGES, CUTS, DYES, FIELDS, PANELS, SITES, SYMBOLS, SYMBOL_IDS,
  contrast, createCityBanners, decodeCrest, defaultCrest, encodeCrest, flagFeet, generateBannerTexture, generateCrest, isHung, isLegible,
  loadBanner, normalizeCrest, normalizeHanging, paintBanner, planBannerSpots, saveBanner, setHung, swayAt, symbolsOf, type CrestDesign,
} from './index.ts'

// ---------- symbols ----------
for (const f of FACTION_IDS) assert.equal(symbolsOf(f).length, 4, `${f} has four symbols`)
assert.equal(new Set(SYMBOL_IDS.map((id) => SYMBOLS[id].name)).size, SYMBOL_IDS.length)
for (const s of Object.values(SYMBOLS)) {
  let reach = 0
  for (const p of s.pieces) {
    assert.ok(p.outline.length >= 3 && p.outline.every(([x, y]) => Number.isFinite(x + y)), s.name)
    for (const [x, y] of p.outline) reach = Math.max(reach, Math.abs(x), Math.abs(y))
  }
  assert.ok(reach > 0.8 && reach <= 1.06, `${s.name} fills its square: ${reach}`)
  assert.ok(new Set(s.pieces.map((p) => p.tone)).size === 2, `${s.name} uses both colours`)
}

// ---------- designs ----------
const seen = new Set<string>()
for (const f of FACTION_IDS) {
  assert.ok(isLegible(defaultCrest(f)), `${f}'s own banner reads`)
  assert.deepEqual(normalizeCrest(null, f), defaultCrest(f))
  for (let seed = 0; seed < 250; seed++) {
    const d = generateCrest(f, seed)
    assert.deepEqual(d, generateCrest(f, seed))
    assert.ok(isLegible(d), `${f} ${seed} reads`)
    assert.equal(SYMBOLS[d.symbol].faction, f)
    assert.deepEqual(normalizeCrest(JSON.parse(JSON.stringify(d))), d)
    const code = encodeCrest(d)
    assert.deepEqual(decodeCrest(` ${code.toLowerCase()} `), d)
    seen.add(code)
  }
}
assert.ok(seen.size > 980, `nearly every seed is its own banner: ${seen.size}`)
assert.ok(contrast(0, 2) > 10 && contrast(3, 3) === 1 && LEGIBLE > 1)
const code = encodeCrest(defaultCrest('tide'))
// one wrong letter anywhere is caught
for (let i = 6; i < code.length; i++) {
  const wrong = code.slice(0, i) + (code[i] === '1' ? '2' : '1') + code.slice(i + 1)
  assert.equal(decodeCrest(wrong), null, wrong)
}
for (const bad of ['', 'EBBC1-', 'EBBC1-ZZZZZZZZZZZZZZZ', `${code}0`, 'EBW1-000000000000000']) assert.equal(decodeCrest(bad), null)
const odd = normalizeCrest({ faction: 'flame', symbol: 'constructor', colors: { field: 99, second: 1.5, charge: '3', trim: -1, accent: 4 } })
assert.deepEqual(odd, { ...defaultCrest('flame'), colors: { ...defaultCrest('flame').colors, accent: 4 } })

// ---------- cloths and painting ----------
for (const cut of CUTS) {
  for (const id of CLOTH_IDS) {
    for (let s = 0; s <= 1; s += 0.01) {
      const h = hemAt(cut, id, s)
      assert.ok(h <= 1 && h >= 1 - CUT_DEPTH[id] - 1e-9, `${cut} ${id}`)
    }
    // the crest never runs into the cut
    const c = CLOTHS[id]
    if (id !== 'flag') assert.ok(c.crestY + c.crest * 1.16 < c.height * (1 - CUT_DEPTH[id]))
    else assert.ok(c.width * 0.42 + c.crest * 1.16 < c.width * (1 - CUT_DEPTH[id]))
  }
}
{
  // a square with a hole, on half pixels
  const m = new Float32Array(100)
  fillShape(m, 10, 10, [[[1, 1], [9.5, 1], [9.5, 9], [1, 9]], [[4, 4], [6, 4], [6, 6], [4, 6]]])
  assert.equal(m[1 * 10 + 1], 1)
  assert.equal(m[5 * 10 + 5], 0)
  assert.equal(m[5 * 10 + 9], 0.5)
  assert.equal(m[0], 0)
  assert.ok(Math.abs(m.reduce((a, b) => a + b, 0) - 64) < 1e-4)
}
const base = defaultCrest('stone')
const paint = (d: CrestDesign): string => {
  const p = paintBanner(d, 'drape', 20)
  assert.ok(p.relief.every((v) => v >= 0 && v <= 1.2), 'relief')
  let h = 0
  for (const v of p.color) h = (Math.imul(h, 31) + v) | 0
  return String(h)
}
assert.equal(paint(base), paint(base))
for (const [key, list] of [['pattern', FIELDS], ['arrangement', ARRANGEMENTS], ['panel', PANELS], ['border', BORDERS], ['cut', CUTS], ['symbol', SYMBOL_IDS], ['charge', Object.keys(CHARGES)]] as const) {
  assert.equal(new Set(list.map((v) => paint({ ...base, [key]: v } as CrestDesign))).size, list.length, `every ${key} looks different`)
}
{
  const plain = paintBanner({ ...base, pattern: 'plain', border: 'none', cut: 'straight' }, 'drape', 40)
  const { height: H, crestY } = CLOTHS.drape
  assert.equal(plain.width, 80)
  assert.equal(plain.height, Math.round(H * 40))
  const at = (x: number, y: number): number[] => [...plain.color.slice((Math.round(y * 40) * 80 + Math.round(x * 40)) * 4, (Math.round(y * 40) * 80 + Math.round(x * 40)) * 4 + 4)]
  const near = (c: number[], dye: number): boolean => [16, 8, 0].every((s, i) => Math.abs(c[i] - ((DYES[dye].hex >> s) & 255)) < 45)
  assert.ok(near(at(0.2, 0.3), base.colors.field) && at(0.2, 0.3)[3] === 255)
  assert.ok(near(at(1.12, crestY + 0.06), base.colors.charge), 'the keystone is in the middle of the crest')
  const tails = paintBanner({ ...base, cut: 'swallowtail' }, 'drape', 40)
  assert.equal(tails.color[((tails.height - 2) * 80 + 40) * 4 + 3], 0, 'see-through in the notch')
}
{
  const t = generateBannerTexture(base, { cloth: 'flag', pixelsPerMetre: 40 })
  assert.equal(t.map.colorSpace, THREE.SRGBColorSpace)
  const data = t.map.image.data as Uint8Array
  const p = paintBanner(base, 'flag', 40)
  assert.equal(data[(p.height - 1) * p.width * 4 + 40], p.color[40], 'the top row is the last one')
  const was = t.map.version
  t.repaint(generateCrest('tide', 4))
  assert.ok(t.map.version > was && t.normalMap.version > was)
  t.dispose()
}

// ---------- the wind ----------
let moved = 0
for (const id of CLOTH_IDS) {
  for (const wind of [0, 0.5, 1, 2]) {
    for (let time = 0; time < LOOP; time += 1.7) {
      for (let u = 0; u <= 1; u += 0.25) {
        for (let d = 0; d <= 1; d += 0.25) {
          const s = { u, d, time, wind, phase: u * 7 + time, along: 12 }
          const p = swayAt(id, s)
          if (id === 'flag') {
            if (u === 0) assert.ok(Math.hypot(p.x, p.y, p.z) < 1e-9, 'held by the pole')
            assert.ok(Math.abs(p.z) < 0.75 && p.x <= 0 && p.x > -0.7 && p.y > -1.1, JSON.stringify(p))
          } else {
            if (d === 0) assert.ok(Math.hypot(p.x, p.y, p.z) < 1e-9, 'held by the bar')
            assert.ok(p.z >= -1e-9, 'never through the wall behind it')
            assert.ok(p.z < 1.6, `stays by the wall: ${p.z}`)
            if (wind === 1) moved = Math.max(moved, p.z)
          }
          if (wind === 0) assert.ok(Math.abs(p.z - swayAt(id, { ...s, time: time + 3 }).z) < 1e-12, 'still air, still cloth')
          // the loop has no seam
          const q = swayAt(id, { ...s, time: time + LOOP })
          assert.ok(Math.abs(p.z - q.z) + Math.abs(p.y - q.y) < 1e-6)
        }
      }
    }
  }
}
assert.ok(moved > 0.25 && moved < 0.85, `a breeze is easy to see and no more: ${moved}`)
assert.equal(stepClock(5, -1), 5)
assert.equal(stepClock(5, 9), 5.1)
assert.ok(stepClock(LOOP - 0.01, 0.05) < 0.1)

// ---------- where they hang ----------
for (const faction of FACTION_IDS) {
  const city = buildCityPerimeter(perimeterFromLayout(starterBaseLayout(faction, 1), { textureSize: 64, detail: 'lite' }))
  const spots = planBannerSpots(city)
  assert.equal(new Set(spots.map((s) => s.id)).size, spots.length)
  for (const site of SITES) assert.ok(spots.some((s) => s.site === site), `${faction} ${site}`)
  for (const s of spots) {
    const c = CLOTHS[s.cloth]
    if (s.cloth === 'flag') continue
    const [ox, oz] = [Math.sin(s.yaw), Math.cos(s.yaw)]
    const low = s.y - c.height * s.scale
    assert.ok(low > (s.site === 'yard' ? 1.4 : 1.1), `${s.id} clears the ground: ${low}`)
    // its middle hangs free, with stone close behind
    const holds = (d: number, y: number): boolean => city.colliders.some((b) => b.solid && !['stair', 'buttress'].includes(b.kind) && s.x + ox * d > b.min.x && s.x + ox * d < b.max.x && s.z + oz * d > b.min.z && s.z + oz * d < b.max.z && y > b.min.y && y < b.max.y)
    // (a bastion is round, its collider square, so its banner is inside the box's corner)
    if (!s.id.startsWith('bastion')) assert.ok(!holds(0.05, s.y - 1), `${s.id} is not in the stone`)
    assert.ok(holds(-0.8, s.y - 1), `${s.id} has a wall behind it`)
    // nor across a stair or a buttress
    for (const side of [-1, 0, 1]) {
      const [x, z] = [s.x + (oz * side * c.width * s.scale) / 2 + ox * 0.1, s.z - (ox * side * c.width * s.scale) / 2 + oz * 0.1]
      const hit = city.colliders.find((b) => ['stair', 'buttress'].includes(b.kind) && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z)
      assert.ok(!hit, `${s.id} hangs clear of ${hit?.id}`)
    }
  }

  // the picker's plan: every banner under one dot, and no two dots on top of each other
  const dots = planDots(spots)
  assert.equal(dots.reduce((n, d) => n + d.ids.length, 0), spots.length)
  for (const [i, a] of dots.entries()) {
    assert.ok(a.x >= 0 && a.x <= 1 && a.y >= 0 && a.y <= 1)
    for (const b of dots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.12, `${a.id} ${b.id}`)
  }
  assert.ok(dots.find((d) => d.id === 'gate')!.y === 1 && Math.abs(dots.find((d) => d.id === 'gate')!.x - 0.5) < 0.01)

  const banners = createCityBanners({ perimeter: city, design: generateCrest(faction, 2), quality: 'low' })
  const cloths = (): number => banners.group.children.filter((o) => !o.name.endsWith('fittings')).reduce((n, o) => n + (o as THREE.InstancedMesh).count, 0)
  assert.equal(cloths(), spots.length)
  assert.equal(banners.group.children.length, 6)
  const towers = spots.filter((s) => s.site === 'tower').map((s) => s.id)
  banners.setHanging(setHung(ALL_HUNG, towers, false))
  assert.equal(cloths(), spots.length - towers.length)
  assert.ok(!isHung(banners.hanging, towers[0]))
  banners.setHanging(setHung(ALL_HUNG, spots.map((s) => s.id), false))
  assert.ok(banners.group.children.every((o) => !o.visible))
  banners.setHanging(ALL_HUNG)
  assert.equal(cloths(), spots.length)
  banners.setDesign(defaultCrest(faction))
  assert.equal(banners.design, defaultCrest(faction))
  for (let i = 0; i < 5; i++) banners.update(1 / 60, 9)
  banners.dispose()
  banners.dispose()
  banners.update(1)
  assert.equal(flagFeet(spots).length, spots.filter((s) => s.cloth === 'flag').length)
  city.dispose()
}
{
  // walls of another size
  const city = buildCityPerimeter({ faction: 'gale', width: 130, depth: 96, height: 9, watchtowers: 2, textureSize: 64, detail: 'lite' })
  assert.ok(planBannerSpots(city).length > 40)
  assert.deepEqual(planBannerSpots({ modules: [], colliders: [] }), [])
  city.dispose()
}
disposeFortressMaterials()

assert.deepEqual(setHung(setHung(ALL_HUNG, ['b', 'a'], false), ['b'], true), { down: ['a'] })
assert.deepEqual(normalizeHanging({ down: ['x', 4, 'x', null] }), { down: ['x'] })
assert.deepEqual(normalizeHanging('no'), ALL_HUNG)

// ---------- the save ----------
const kept = new Map<string, string>()
const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
assert.deepEqual(loadBanner('gale', 'home', store), { design: defaultCrest('gale'), hanging: ALL_HUNG })
const mine = { design: generateCrest('gale', 7), hanging: { down: ['gate/flag'] } }
assert.ok(saveBanner('gale', mine, 'home', store))
assert.ok(saveBanner('tide', { design: defaultCrest('tide'), hanging: ALL_HUNG }, 'second', store))
assert.deepEqual(loadBanner('gale', 'home', store), mine)
assert.deepEqual(loadBanner('gale', 'constructor', store).design, defaultCrest('gale'))
for (const junk of ['{', '[]', 'null', '{"cities":[1]}', '{"cities":{"home":7}}']) {
  kept.set(BANNER_STORE_KEY, junk)
  assert.deepEqual(loadBanner('gale', 'home', store).design, defaultCrest('gale'), junk)
}
assert.equal(saveBanner('gale', mine, 'home', { ...store, setItem: () => { throw new Error('full') } }), false)

console.log('banner-crest-plus tests passed')

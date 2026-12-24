// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/photo-mode/photo-mode.test.ts
// The filters, the camera's idea of the city, the button's place, and what the plugin wraps. In the running game: lab/check.cjs.
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { ceilingOf } from '../../bases/city-expansion/base-photo-tour/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseWalker, noInput, type BaseCollider } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { LOOKS, developPixels, lookFilter, lookOf, lookSheet, nextLook, type LookId } from './looks.ts'
import { SITE, behind, blocksOf, photoSite } from './site.ts'
import { GAP, freeSpot, meets, type Box } from './spot.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)

// ---- the filters
{
  assert.deepEqual(LOOKS.map((l) => l.label), ['None', 'Flame', 'Tide', 'Stone', 'Gale'])
  assert.deepEqual(LOOKS.slice(1).map((l) => l.id).sort(), [...FACTION_IDS].sort())
  let at: LookId = 'none'
  const round = LOOKS.map(() => (at = nextLook(at)))
  assert.equal(at, 'none', 'round and back')
  assert.equal(new Set(round).size, LOOKS.length, 'and past every one')

  // a picture of one colour, developed; the pixel in the middle and the one in the corner
  const develop = (id: LookId, rgb: readonly number[]): { mid: number[]; corner: number[]; px: Uint8ClampedArray } => {
    const n = 21
    const px = new Uint8ClampedArray(n * n * 4)
    for (let i = 0; i < px.length; i += 4) px.set([...rgb, 255], i)
    developPixels(px, n, n, lookOf(id))
    const mid = ((n * n - 1) / 2) * 4
    return { mid: [...px.slice(mid, mid + 3)], corner: [...px.slice(0, 3)], px }
  }
  const natural = develop('none', [12, 130, 250])
  assert.deepEqual([natural.mid, natural.corner], [[12, 130, 250], [12, 130, 250]], 'None leaves it alone')
  assert.equal(lookFilter(lookOf('none')), '')
  assert.equal(lookSheet(lookOf('none')), 'none')

  for (const id of FACTION_IDS) {
    const l = lookOf(id)
    const { mid, corner, px } = develop(id, [128, 128, 128])
    assert.ok(corner.every((v, i) => v < mid[i]), `${id}: the corners are darker`)
    for (let i = 3; i < px.length; i += 4) assert.equal(px[i], 255, 'nothing gets see-through')
    // no detail is lost: what was brighter stays brighter, from near black to near white
    let last = -1
    for (const v of [6, 60, 128, 196, 240]) {
      const sum = develop(id, [v, v, v]).mid.reduce((a, b) => a + b, 0)
      assert.ok(sum > last, `${id}: ${v} is brighter than what came before`)
      last = sum
    }
    for (const f of ['brightness', 'contrast', 'saturate', 'sepia']) assert.ok(lookFilter(l).includes(`${f}(`), `${id}: ${f}`)
    assert.ok(lookSheet(l).includes(`rgba(${l.tint.join(',')})`))
  }
  const warm = (id: LookId): number => { const [r, , b] = develop(id, [128, 128, 128]).mid; return r - b }
  assert.ok(warm('flame') > 20 && warm('tide') < -10 && warm('stone') > 0 && warm('gale') > 0, 'warm, cold, earthy, light')
  assert.ok(warm('flame') > warm('stone') && warm('flame') > warm('gale'))
  // the sums are CSS's own: saturate(0) and sepia(1) of pure red
  const one = (part: object): number[] => {
    const px = new Uint8ClampedArray([255, 0, 0, 255])
    developPixels(px, 1, 1, { ...lookOf('none'), id: 'flame', ...part })
    return [...px.slice(0, 3)]
  }
  for (const v of one({ saturate: 0 })) near(v, 54, 1, 'saturate(0)')
  one({ sepia: 1 }).forEach((v, i) => near(v, [100, 89, 69][i], 1, 'sepia(1)'))
}

// ---- where the camera may go
{
  const solids: BaseCollider[] = [
    { kind: 'box', minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
    { kind: 'box', minX: 20, maxX: 21, minZ: 0, maxZ: 6 },
    { kind: 'poly', points: [[30, 0], [36, 0], [36, 6]], height: 4 },
    { kind: 'box', minX: -30, maxX: -20, minZ: 0, maxZ: 6, height: Infinity },
  ]
  assert.deepEqual(blocksOf(solids).map((b) => b.top), [SITE.house, SITE.low, 4, SITE.house])
  const site = photoSite({ faction: 'tide', name: 'A city', radius: SITE.city, blocks: blocksOf(solids) })
  const top = ceilingOf(site, 0.4)
  assert.equal(top(0, 0, 1), SITE.house, 'over the house')
  assert.equal(top(10, 10, 1), 0, 'free on the street')
  assert.ok(site.radius > 40, 'the walls are in reach')

  // behind the hero, whichever way they look
  for (const yaw of [0, 1, 2.5, -2]) {
    const v = behind({ x: 3, y: 7, z: -4, yaw })
    const back = (v.from[0] - 3) * Math.sin(yaw) + (v.from[2] + 4) * Math.cos(yaw)
    near(back, -5.2, 1e-6, 'metres behind')
    assert.ok(v.from[1] > 9 && v.to[1] < v.from[1], 'over the shoulder, looking down a little')
  }
  for (const f of FACTION_IDS) assert.ok(starterBaseLayout(f, 1).walls.outer.maxX < SITE.city)
}

// ---- the button's place, by the page as it was measured (Flame's outpost, a new player's hint up)
{
  const size = { w: 90, h: 44 }
  const box = (x: number, y: number, right: number, bottom: number): Box => ({ x, y, w: right - x, h: bottom - y })
  const wide = { stations: box(10, 72, 117, 116), page: box(0, 0, 844, 390), taken: [box(10, 72, 117, 116), box(10, 116, 119, 160), box(242, 66, 602, 128), box(102, 134, 618, 210), box(690, 124, 734, 168), box(738, 72, 834, 168), box(12, 12, 832, 56)] }
  const upright = { stations: box(10, 324, 117, 368), page: box(0, 0, 390, 844), taken: [box(10, 324, 117, 368), box(10, 302, 119, 346), box(10, 116, 380, 178), box(10, 184, 380, 310), box(236, 376, 280, 420), box(284, 324, 380, 420), box(6, 6, 384, 106)] }
  for (const p of [wide, upright]) {
    const at = freeSpot(size, [p.stations], p.taken, p.page, null)!
    assert.ok(at, 'there is room')
    for (const t of p.taken) assert.ok(!meets(at, t), JSON.stringify([at, t]))
    assert.deepEqual(freeSpot(size, [p.stations], p.taken, p.page, at), at, 'and it stays there')
  }
  // something comes up where it stands: the next place; everything full: none
  const s = wide.stations
  const first = freeSpot(size, [s], [s], wide.page, null)!
  assert.deepEqual([first.x, first.y], [s.x + s.w + GAP, s.y])
  assert.equal(freeSpot(size, [s], [s, first], wide.page, first)!.y, s.y + s.h + GAP)
  assert.equal(freeSpot(size, [s], [wide.page], wide.page, first), null)
}

// ---- the plugin: what it wraps, and that all of it comes off again
{
  const heard: string[] = []
  Object.assign(globalThis, { addEventListener: (t: string) => heard.push(`+${t}`), removeEventListener: (t: string) => heard.push(`-${t}`) })
  const { default: plugin, photoInfo } = await import('./register.ts')
  assert.equal(plugin.id, 'photo-mode')
  const proto = BaseWalker.prototype
  const { update, setColliders } = proto
  const off = plugin.mount!({ mode: 'city' } as FeatureContext)!
  assert.notEqual(proto.update, update)
  const w = new BaseWalker({ colliders: [], points: [], onPrompt() {}, onInteract() {} })
  w.setColliders([{ kind: 'box', minX: 5, maxX: 6, minZ: 5, maxZ: 6 }])
  for (let i = 0; i < 30; i++) w.update(1 / 30, { ...noInput(), moveY: 1 })
  assert.ok(Math.hypot(w.state.x, w.state.z) > 1, 'the walk goes on as ever while no picture is taken')
  assert.equal(photoInfo(), null)
  off()
  assert.equal(proto.update, update)
  assert.equal(proto.setColliders, setColliders)
  assert.deepEqual(heard, ['+keydown', '-keydown'])
}

console.log('photo-mode: ok')

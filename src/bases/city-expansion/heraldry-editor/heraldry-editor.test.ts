// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/heraldry-editor/heraldry-editor.test.ts
import assert from 'node:assert/strict'
import { Group, InstancedMesh, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type BufferGeometry } from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { fillPolys } from './paint.ts'
import {
  BORDER_IDS, CLEAR, CUT_IDS, DIVISION_IDS, DYES, FACTION_HERALDRY, FRAME_IDS, HERALDRY_KEY, HERALDRY_KINDS, HeraldryEditor, HeraldryPainter, KIND, MOTIFS, MOTIF_IDS,
  applyHeraldry, colorGap, createHeraldryProps, createHeraldryUI, decodeHeraldry, defaultHeraldry, describeHeraldry, districtHeraldry, divisionPolys, encodeHeraldry,
  framePolys, generateBannerTexture, heraldryGeometry, isMetal, legibilityNote, loadHeraldry, normalizeHeraldry, outlineOf, sameHeraldry, saveHeraldry, svgPath,
  type HeraldryDesign, type HeraldryPixels, type HeraldryStorage,
} from './index.ts'

const memory = (): HeraldryStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v) } }
}
const dye = (name: string): number => DYES.find((d) => d.name === name)!.color

// ---------- designs from a faction and a seed ----------
for (const faction of FACTION_IDS) {
  const seen = new Set<string>()
  for (let seed = 0; seed < 60; seed++) {
    const d = defaultHeraldry(faction, seed)
    assert.deepEqual(d, defaultHeraldry(faction, seed), 'the same seed gives the same design')
    assert.equal(MOTIFS[d.motif].faction, faction, 'a faction starts with one of its own emblems')
    assert.equal(legibilityNote(d), '', `${faction} ${seed}: the emblem can be seen`)
    assert.deepEqual(normalizeHeraldry(JSON.parse(JSON.stringify(d)), faction), d)
    seen.add(JSON.stringify({ ...d, seed: 0 }))
    for (let i = 1; i < 6; i++) {
      const v = districtHeraldry(d, i)
      assert.deepEqual(v, districtHeraldry(d, i))
      assert.deepEqual([v.motif, v.emblem, v.trim, v.frame], [d.motif, d.emblem, d.trim, d.frame], 'districts keep the emblem')
      assert.deepEqual(new Set([v.field, v.second]), new Set([d.field, d.second]))
      assert.equal(legibilityNote(v), '', `${faction} ${seed} district ${i}`)
    }
    assert.deepEqual(districtHeraldry(d, 0), d)
  }
  assert.ok(seen.size > 35, `${faction}: ${seen.size} different designs in 60`)
  assert.equal(MOTIF_IDS.filter((m) => MOTIFS[m].faction === faction).length, 4)
  assert.ok(FACTION_HERALDRY[faction].schemes.every((s) => colorGap(s[0], s[2]) >= CLEAR && colorGap(s[0], s[3]) >= 20), `${faction}: emblem and trim stand out`)
}
assert.match(describeHeraldry({ ...defaultHeraldry('tide', 1), motif: 'shell', field: dye('Deep Sea'), emblem: 0x123456, trim: dye('Gold') }), /^Tide heraldry: Tidal Shell in #123456 on Deep Sea, Gold trim\.$/)
assert.ok(isMetal(dye('Gold')) && !isMetal(dye('Ochre')))
assert.match(legibilityNote({ ...defaultHeraldry('stone', 1), emblem: 0x102030, field: 0x112131 }), /hard to see on this cloth/)

// ---------- broken saves and codes ----------
for (const raw of [null, 7, 'x', [], {}, { field: -1, second: 1.5, emblem: 'red', trim: 0x1000000, motif: 'toString', cut: '__proto__', scale: Number.NaN, wear: Infinity, seed: -4 }]) {
  assert.deepEqual(normalizeHeraldry(raw, 'gale', 9), defaultHeraldry('gale', 9))
}
assert.equal(normalizeHeraldry({ scale: 9, wear: -3 }, 'flame').scale, 1.15)
assert.equal(normalizeHeraldry({ scale: 9, wear: -3 }, 'flame').wear, 0)
for (const faction of FACTION_IDS) {
  for (const seed of [0, 1, 77, 4294967295]) {
    const d: HeraldryDesign = { ...defaultHeraldry(faction, seed), scale: 0.85, wear: 0.4, field: 0x00000a }
    const code = encodeHeraldry(d)
    assert.match(code, /^EBH1-[0-9A-Z-]+$/)
    assert.deepEqual(decodeHeraldry(` ${code.toLowerCase()} `), d)
    // one mistyped character is noticed
    for (let i = 5; i < code.length; i++) {
      const typo = code.slice(0, i) + (code[i] === '7' ? '8' : '7') + code.slice(i + 1)
      assert.ok(decodeHeraldry(typo) === null, `${typo} from ${code}`)
    }
  }
}
for (const bad of ['', 'EBH1-', 'EBW1-000000', 'EBH1-zzzzzz-000000000000-000000000000-2s00-1-00']) assert.equal(decodeHeraldry(bad), null)

// ---------- storage ----------
{
  const store = memory()
  const d = { ...defaultHeraldry('tide', 3), field: 0x112233 }
  assert.equal(loadHeraldry('home', 'tide', store), null)
  assert.ok(saveHeraldry('home', d, store) && saveHeraldry('__proto__', { ...d, wear: 1 }, store))
  assert.deepEqual(loadHeraldry('home', 'tide', store), d)
  assert.equal(loadHeraldry('__proto__', 'tide', store)?.wear, 1)
  assert.equal(loadHeraldry('toString', 'tide', store), null)
  assert.equal(loadHeraldry('home', 'flame', store), null, 'another faction does not take over the old banner')
  store.setItem(HERALDRY_KEY, '{broken')
  assert.equal(loadHeraldry('home', 'tide', store), null)
  assert.ok(saveHeraldry('home', d, store))
  assert.equal(saveHeraldry('home', d, { getItem: () => null, setItem: () => { throw new Error('full') } }), false)
}

// ---------- shapes ----------
const finite = (polys: readonly (readonly (readonly [number, number])[])[]): boolean => polys.every((p) => p.length > 2 && p.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))
for (const id of MOTIF_IDS) {
  const m = MOTIFS[id]
  assert.ok(finite(m.main) && finite(m.accent) && m.main.length && m.accent.length, id)
  const all = [...m.main, ...m.accent].flat()
  const reach = Math.max(...all.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))))
  assert.ok(reach > 0.85 && reach < 1.15, `${id} fills its place: ${reach}`)
}
for (const kind of HERALDRY_KINDS) {
  const k = KIND[kind]
  for (const id of DIVISION_IDS) assert.ok(finite(divisionPolys(id, k.w, k.h, k.cx, k.cy)), id)
  for (const cut of CUT_IDS) {
    for (const faction of FACTION_IDS) {
      const o = outlineOf(kind, cut, faction)
      assert.ok(finite([o]) && o.every(([x, y]) => x >= 0 && x <= k.w && y >= 0 && y <= k.h), `${kind} ${cut} ${faction}`)
      assert.ok(o.every((p, i) => Math.hypot(p[0] - o[(i + 1) % o.length][0], p[1] - o[(i + 1) % o.length][1]) > 1e-6), 'no point twice')
    }
  }
}
assert.ok(FRAME_IDS.every((f) => finite(framePolys(f).polys)))
assert.equal(svgPath([[[0, 1], [2, 3], [4, 5]]], true), 'M0 -1L2 -3L4 -5Z')

// ---------- filling ----------
{
  const out = new Float32Array(100)
  fillPolys([[[1, 1], [5, 1], [5, 5], [1, 5]], [[2, 2], [4, 2], [4, 4], [2, 4]]], 1, 1, 10, 10, out)
  const sum = out.reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(sum - 12) < 0.01, `a square less its hole: ${sum}`)
  assert.equal(out[11], 1)
  assert.equal(out[22], 0)
  fillPolys([[[0.5, 0], [3, 0], [3, 2], [0.5, 2]]], 1, 1, 10, 10, out)
  assert.ok(Math.abs(out[0] - 0.5) < 0.01, 'half covered')
  fillPolys([[[-20, -20], [30, -20], [30, 30], [-20, 30]]], 1, 1, 10, 10, out)
  assert.ok(out.every((v) => v === 1), 'cut off at the edges')
}

// ---------- painting ----------
const at = (p: HeraldryPixels, kind: 'banner' | 'flag' | 'shield', x: number, y: number, from: 'color' | 'normal' | 'orm' = 'color'): number[] => {
  const s = p.width / KIND[kind].w
  const i = ((p.height - 1 - Math.min(p.height - 1, Math.floor(y * s))) * p.width + Math.floor(x * s)) * 4
  return [...p[from].slice(i, i + 4)]
}
/** The mean colour round a place, so single threads do not matter. */
const mean = (p: HeraldryPixels, kind: 'banner' | 'flag' | 'shield', x: number, y: number): number => {
  const sum = [0, 0, 0]
  for (let i = 0; i < 64; i++) at(p, kind, x + ((i % 8) - 4) / p.width, y + ((i >> 3) - 4) / p.width).slice(0, 3).forEach((v, k) => { sum[k] += v / 64 })
  return (Math.round(sum[0]) << 16) | (Math.round(sum[1]) << 8) | Math.round(sum[2])
}
{
  const d: HeraldryDesign = {
    ...defaultHeraldry('stone', 2), field: dye('Crimson'), second: dye('Deep Sea'), emblem: dye('Cloud'), trim: dye('Gold'),
    division: 'halves', motif: 'cairn', frame: 'none', border: 'plain', cut: 'swallowtail', scale: 1, wear: 0,
  }
  const t = generateBannerTexture(d, { width: 192 })
  const p = t.pixels
  assert.deepEqual([p.width, p.height, p.color.length], [192, 384, 192 * 384 * 4])
  const near = (x: number, y: number, name: string): void => {
    const got = mean(p, 'banner', x, y)
    const best = [...DYES].sort((a, b) => colorGap(a.color, got) - colorGap(b.color, got))[0].name
    assert.equal(best, name, `at ${x}, ${y}: #${got.toString(16)}`)
  }
  near(0.25, 0.3, 'Crimson')
  near(0.25, 1.4, 'Deep Sea')
  near(0.5, KIND.banner.cy + 0.68 * KIND.banner.r, 'Cloud')
  assert.ok(colorGap(mean(p, 'banner', 0.035, 1), dye('Gold')) < 25)
  // cut out: the notch is see-through, the tails are not, and row 0 is the hem
  assert.equal(at(p, 'banner', 0.5, 1.9)[3], 0)
  assert.equal(at(p, 'banner', 0.06, 1.9)[3], 255)
  assert.equal(at(p, 'banner', 0.5, 0.02)[3], 255)
  // gold thread is part metal, cloth is not
  assert.ok(at(p, 'banner', 0.035, 1, 'orm')[2] > 100)
  assert.equal(at(p, 'banner', 0.25, 0.3, 'orm')[2], 0)
  // painting again changes the same pictures, and the same design paints the same
  const first = p.color.slice()
  const version = t.map.version
  t.update({ ...d, field: dye('Teal') })
  near(0.25, 0.3, 'Teal')
  assert.ok(t.map.version > version && t.map.image.data === p.color)
  t.update(d)
  assert.deepEqual(p.color, first)
  let gone = 0
  for (const m of [t.map, t.normalMap, t.ormMap]) m.addEventListener('dispose', () => { gone++ })
  t.dispose()
  assert.equal(gone, 3)

  // weathering takes the colour down
  const worn = generateBannerTexture({ ...d, wear: 1 }, { width: 192 }).pixels
  assert.ok(colorGap(mean(worn, 'banner', 0.25, 1.4), dye('Deep Sea')) > colorGap(mean(p, 'banner', 0.25, 1.4), dye('Deep Sea')) + 5)
}
// every choice paints, on every kind: unit normals, nothing see-through but cloth
for (const kind of HERALDRY_KINDS) {
  const painter = new HeraldryPainter(kind, 64)
  const n = Math.max(MOTIF_IDS.length, DIVISION_IDS.length)
  for (let i = 0; i < n; i++) {
    const pick = <T>(a: readonly T[]): T => a[i % a.length]
    const p = painter.paint({ ...defaultHeraldry(pick(FACTION_IDS), i), motif: pick(MOTIF_IDS), division: pick(DIVISION_IDS), border: pick(BORDER_IDS), cut: pick(CUT_IDS), frame: pick(FRAME_IDS), wear: (i % 5) / 4 })
    let clear = 0
    for (let k = 0; k < p.color.length; k += 4) {
      if (p.color[k + 3] < 128) clear++
      const len = Math.hypot(p.normal[k] - 127.5, p.normal[k + 1] - 127.5, p.normal[k + 2] - 127.5)
      if (Math.abs(len - 127.5) > 2 || p.normal[k + 2] < 128) throw new Error(`${kind} ${i}: normal ${len}`)
    }
    const share = clear / (p.width * p.height)
    assert.ok(kind === 'shield' ? share === 0 : share < 0.25, `${kind} ${i}: ${share} cut away`)
  }
}

// ---------- the editor ----------
{
  const storage = memory()
  const e = new HeraldryEditor({ faction: 'flame', seed: 5, quality: 'low', storage, worker: false })
  assert.deepEqual(e.design, defaultHeraldry('flame', 5))
  assert.ok(!e.settled && !e.dirty && !e.canUndo)
  e.update(0.016)
  assert.ok(!e.settled, 'one picture an update')
  e.update(0.016)
  e.update(0.016)
  assert.ok(e.settled)

  const heard: number[] = []
  const off = e.onChange((d) => heard.push(d.field))
  const version = e.skin.banner.map!.version
  e.set({ field: 0x010203 })
  e.set({ field: 0x010203 })
  assert.deepEqual(heard, [0x010203], 'no change, no call')
  assert.ok(e.dirty && !e.settled)
  e.flush()
  assert.ok(e.settled && e.skin.banner.map!.version > version, 'the live material shows it')
  // a dragged slider is one step back
  for (const wear of [0.3, 0.5, 0.7]) e.set({ wear }, 'wear')
  assert.equal(e.design.wear, 0.7)
  e.undo()
  assert.deepEqual([e.design.wear, e.design.field], [0.25, 0x010203])
  e.redo()
  assert.equal(e.design.wear, 0.7)
  e.undo()
  e.undo()
  assert.ok(!e.canUndo && !e.dirty)
  e.undo()
  assert.deepEqual(e.design, defaultHeraldry('flame', 5))
  e.set({ faction: 'tide', motif: 'shell' })
  assert.deepEqual([e.design.faction, e.design.motif], ['flame', 'shell'], 'a city keeps its faction')
  assert.ok(!e.canRedo)
  for (let i = 0; i < 60; i++) e.set({ field: i })
  let steps = 0
  while (e.canUndo) { e.undo(); steps++ }
  assert.equal(steps, 40)

  // districts follow
  const d1 = e.createDistrict(1)
  e.set({ motif: 'anvil', emblem: dye('Linen'), field: dye('Oxblood'), second: dye('Pine') })
  assert.equal(d1.worn.motif, 'anvil')
  assert.deepEqual(d1.worn, districtHeraldry(e.design, 1))
  d1.dispose()
  e.set({ motif: 'ember' })
  assert.equal(d1.design.motif, 'anvil')

  assert.ok(e.save() && !e.dirty)
  assert.ok(sameHeraldry(new HeraldryEditor({ faction: 'flame', storage, worker: false }).design, e.design), 'back after a reload')
  assert.deepEqual(new HeraldryEditor({ faction: 'flame', city: 'fort', seed: 2, storage, worker: false }).design, defaultHeraldry('flame', 2))
  e.shuffle(8)
  assert.deepEqual(e.design, defaultHeraldry('flame', 8))
  e.revert()
  assert.ok(!e.dirty)

  // a second set of materials over the same pictures
  const second = e.createSkin()
  assert.ok(second.banner !== e.skin.banner && second.banner.map!.image.data === e.skin.banner.map!.image.data)
  second.dispose()
  off()
  let gone = 0
  const count = (): void => { gone++ }
  for (const m of [e.skin.banner, e.skin.flag, e.skin.shield, e.skin.wood, e.skin.metal, e.skin.shadow.banner, e.skin.shadow.flag]) m.addEventListener('dispose', count)
  e.skin.banner.map!.addEventListener('dispose', count)
  e.dispose()
  e.dispose()
  e.update(0.1)
  e.set({ field: 1 })
  assert.equal(gone, 8, 'all given back, once')
}

// ---------- the things that wear it ----------
{
  const triangles = (g: BufferGeometry): number => (g.index ? g.index.count : g.attributes.position.count) / 3
  for (const faction of FACTION_IDS) {
    for (const kind of HERALDRY_KINDS) {
      const g = heraldryGeometry(kind, faction)
      const total = triangles(g.paint) + triangles(g.wood) + triangles(g.metal)
      assert.ok(total < 3200, `${faction} ${kind}: ${total} triangles`)
      for (const part of Object.values(g)) {
        const pos = part.attributes.position
        const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
        for (let i = 0; i < pos.count; i++) assert.ok(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)))
        if (part !== g.paint) continue
        // the painted side faces +z
        for (let i = 0; i < part.index!.count; i += 3) {
          a.fromBufferAttribute(pos, part.index!.getX(i))
          b.fromBufferAttribute(pos, part.index!.getX(i + 1)).sub(a)
          c.fromBufferAttribute(pos, part.index!.getX(i + 2)).sub(a)
          assert.ok(b.cross(c).z > 0, `${faction} ${kind} triangle ${i / 3}`)
        }
      }
      // a banner hangs in front of its wall, a shield lies on it
      g.metal.computeBoundingBox()
      if (kind === 'banner') assert.ok(g.metal.boundingBox!.min.z >= -0.1901)
      if (kind === 'shield') assert.ok(g.metal.boundingBox!.min.z >= 0)
      Object.values(g).forEach((p) => p.dispose())
    }
  }

  const e = new HeraldryEditor({ faction: 'gale', quality: 'low', storage: memory(), worker: false })
  const props = createHeraldryProps(e, Array.from({ length: 90 }, (_, i) => ({ kind: HERALDRY_KINDS[i % 3], x: i, y: 2, z: -i, yaw: i, scale: 1.5 })))
  assert.equal(props.group.children.length, 9, 'ninety pieces, nine draw calls')
  assert.ok(props.group.children.every((m) => m instanceof InstancedMesh && m.count === 30))
  const cloth = props.group.children.find((m) => m.name === 'heraldry-flag-paint') as InstancedMesh
  assert.ok(cloth.material === e.skin.flag && cloth.customDepthMaterial === e.skin.shadow.flag)
  props.place([{ kind: 'shield', x: 0, y: 1, z: 0 }])
  assert.equal(props.group.children.length, 3)
  const scene = new Group().add(props.group)
  props.dispose()
  props.dispose()
  assert.equal(scene.children.length, 0)

  // another module's own cloth
  const old = new MeshStandardMaterial()
  const mine = new Mesh(new PlaneGeometry(), old)
  mine.userData.heraldry = 'banner'
  const other = new Mesh(new PlaneGeometry(), old)
  const undress = applyHeraldry(new Group().add(mine, other), e)
  assert.ok((mine.material as MeshStandardMaterial).map === e.skin.banner.map && other.material === old)
  undress()
  assert.equal(mine.material, old)
  e.dispose()
}
assert.equal(typeof createHeraldryUI, 'function')

console.log('heraldry-editor: all tests passed')

// What a siege's trebuchets throw (src/features/siege-hurled-shots): that the shot is drawn where the fight has it, that it breaks
// only where it struck, that the pieces come to lie on the ground and go, that neither fight notices, that everything is given
// back, and what a picture leaves behind.
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACTION_IDS, makeRng, type FactionId } from '../src/bases/core/index.ts'
import { EngineLooks } from '../src/features/siege-ram-catapult/looks.ts'
import { SHOTS, ShotField, TREBUCHET, makeEngine, shotAt, type Shot } from '../src/features/siege-ram-catapult/rules.ts'
import { HurledShots } from '../src/features/siege-hurled-shots/looks.ts'
import { overEngines, type Looks } from '../src/features/siege-hurled-shots/register.ts'
import { EACH, HURLED, LOOKS, P, Pieces, sunk } from '../src/features/siege-hurled-shots/rules.ts'
import { pieceShape, shotShape } from '../src/features/siege-hurled-shots/shapes.ts'

// (rockMaterial asks the page for its pictures; the shapes and places do without)
vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())

const hill = (x: number, z: number): number => Math.sin(x * 0.3) * 0.4 + z * 0.02
const shot = (over: Partial<Shot> = {}): Shot => ({ state: 'air', x: 5, y: 0, z: -40, r: 3.3, fromX: 0, fromY: 6, fromZ: 0, told: 2, t: 0.4, tick: 0, ...over })
const made: { dispose(): void }[] = []
const keep = <T extends { dispose(): void }>(o: T): T => (made.push(o), o)
afterEach(() => made.splice(0).forEach((o) => o.dispose()))
const meshOf = (o: THREE.Object3D, name: string): THREE.InstancedMesh => o.getObjectByName(name) as THREE.InstancedMesh

describe('siege hurled shots', () => {
  it('has a shape for each faction: whole numbers, no triangle without area, as wide as it says', () => {
    for (const f of FACTION_IDS) for (const g of [shotShape(f, HURLED.detail), pieceShape(f, HURLED.chip)]) {
      for (const [name, a] of Object.entries(g.attributes)) expect([...(a.array as Float32Array)].every(Number.isFinite), `${f} ${name}`).toBe(true)
      const pos = g.getAttribute('position')
      const nor = g.getAttribute('normal')
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3()
      let sum = 0
      let most = 0
      let away = 0
      for (let i = 0; i < pos.count; i += 3) {
        a.fromBufferAttribute(pos, i)
        b.fromBufferAttribute(pos, i + 1).sub(a)
        c.fromBufferAttribute(pos, i + 2).sub(a)
        expect(b.cross(c).length()).toBeGreaterThan(1e-7)
        n.fromBufferAttribute(nor, i)
        expect(n.length()).toBeCloseTo(1, 4)
        if (n.dot(b) <= 0) away++
        sum += a.length()
        most = Math.max(most, a.length())
      }
      expect(away).toBe(0)
      expect(sum / (pos.count / 3)).toBeGreaterThan(0.85)
      expect(sum / (pos.count / 3)).toBeLessThan(1.15)
      expect(most).toBeLessThan(1.7)
      expect(pos.count / 3).toBeLessThan(1800)
      g.dispose()
    }
  })

  it('is drawn where the fight has the shot, all the way, and turns without a jump', () => {
    for (const f of FACTION_IDS) {
      const h = keep(new HurledShots(new THREE.Group(), f, hill))
      const mesh = meshOf(h.group, 'siege-hurled')
      const s = shot({ t: 0 })
      const m = new THREE.Matrix4(), at = { x: 0, y: 0, z: 0 }, p = new THREE.Vector3(), q = new THREE.Quaternion(), k = new THREE.Vector3(), last = new THREE.Quaternion()
      let turned = 0
      for (let i = 0; s.t < TREBUCHET.flight - 0.02; i++) {
        s.t += 1 / 60
        h.update(1 / 60, [], [s])
        expect(mesh.count).toBe(1)
        mesh.getMatrixAt(0, m)
        m.decompose(p, q, k)
        shotAt(s, at)
        expect(p.distanceTo(at as THREE.Vector3)).toBeLessThan(1e-4)
        expect(k.x).toBeCloseTo(HURLED.size, 4)
        if (i) {
          const step = q.angleTo(last)
          expect(step).toBeLessThan((LOOKS[f].spin * Math.PI * 2) / 60 + 1e-3)
          turned += step
        }
        last.copy(q)
      }
      expect(turned / (Math.PI * 2)).toBeCloseTo(LOOKS[f].spin * (TREBUCHET.flight - 0.03), 0)
      expect(h.pieces.count).toBe(0)
    }
  })

  it('breaks where it struck, and not when it is called off in the air', () => {
    for (const [t, state, breaks] of [[TREBUCHET.flight - 0.01, 'idle', true], [TREBUCHET.flight - 0.01, 'burning', true], [1.1, 'idle', false]] as const) {
      const h = keep(new HurledShots(new THREE.Group(), 'flame', hill))
      const s = shot({ t })
      h.update(1 / 60, [], [s])
      Object.assign(s, { state, t: 0 })
      h.update(1 / 60, [], [s])
      h.update(1 / 60, [], [s])
      expect(h.struck).toBe(breaks ? 1 : 0)
      expect(h.pieces.count).toBe(breaks ? LOOKS.flame.pieces : 0)
      expect(meshOf(h.group, 'siege-hurled').count).toBe(0)
    }
  })

  it('lets the pieces fly, come to lie on the ground, and go', () => {
    for (const f of FACTION_IDS) for (const walk of [false, true]) {
      const pieces = new Pieces()
      const y = walk ? 6 : hill(3, 4)
      pieces.shatter(f, 3, y, 4, 0, 1, walk, LOOKS[f].pieces, hill, makeRng(5))
      const { d } = pieces
      let high = 0
      let far = 0
      for (let t = 0; t < HURLED.lie - 0.1; t += 1 / 60) {
        pieces.step(1 / 60)
        for (let i = 0; i < pieces.count; i++) high = Math.max(high, d[i * EACH + P.y] - y)
      }
      expect(pieces.count).toBe(LOOKS[f].pieces)
      expect(high).toBeGreaterThan(0.6)
      expect(high).toBeLessThan(4)
      for (let i = 0; i < pieces.count; i++) {
        const o = i * EACH
        expect(d[o + P.spin], `${f} piece ${i} lies`).toBe(0)
        expect(d[o + P.y] - d[o + P.floor]).toBeCloseTo(d[o + P.size] * 0.4, 6)
        if (walk) expect(d[o + P.floor]).toBe(6)
        // (its ground is asked for where it first comes down: past that it only rolls a little)
        else expect(Math.abs(d[o + P.floor] - hill(d[o + P.x], d[o + P.z]))).toBeLessThan(0.35)
        far = Math.max(far, Math.hypot(d[o + P.x] - 3, d[o + P.z] - 4))
      }
      expect(far).toBeLessThan(walk ? 3.6 : 9)
      for (let t = 0; t < HURLED.sink + 0.3; t += 1 / 60) pieces.step(1 / 60)
      expect(pieces.count).toBe(0)
    }
    expect([sunk(0), sunk(HURLED.lie), sunk(HURLED.lie + HURLED.sink + 0.01)]).toEqual([0, 0, 1])
  })

  it('draws the pieces where they are, turned and not sheared', () => {
    const h = keep(new HurledShots(new THREE.Group(), 'tide', hill))
    h.pieces.shatter('tide', 2, 1, 3, 1, 0, false, 13, hill, makeRng(4))
    for (let i = 0; i < 20; i++) h.update(1 / 60, [], [])
    const bits = meshOf(h.group, 'siege-hurled-pieces')
    expect(bits.count).toBe(13)
    const m = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
    for (let i = 0; i < 13; i++) {
      const o = i * EACH
      const { d } = h.pieces
      bits.getMatrixAt(i, m)
      expect(m.elements[12]).toBeCloseTo(d[o + P.x], 4)
      expect(m.elements[13]).toBeCloseTo(d[o + P.y], 4)
      expect(m.elements[14]).toBeCloseTo(d[o + P.z], 4)
      m.extractBasis(x, y, z)
      for (const v of [x.dot(y), y.dot(z), z.dot(x)]) expect(v).toBeCloseTo(0, 5)
      expect(y.length()).toBeCloseTo(d[o + P.size] * 0.85, 5)
      expect(m.determinant()).toBeGreaterThan(0)
    }
  })

  it('never holds more pieces than it has room for: the oldest go first', () => {
    const pieces = new Pieces()
    const rand = makeRng(2)
    for (let i = 0; i < 12; i++) {
      pieces.shatter('tide', i, 0, 0, 1, 0, false, 13, () => 0, rand)
      pieces.step(0.05)
    }
    expect(pieces.count).toBe(HURLED.most)
    for (let i = 1; i < pieces.count; i++) expect(pieces.d[i * EACH + P.age]).toBeLessThanOrEqual(pieces.d[(i - 1) * EACH + P.age])
  })

  it('takes the place of the old balls, leaves the marks, and changes nothing of a throw', () => {
    const play = (f: FactionId, dressed: boolean) => {
      const over = dressed ? overEngines(EngineLooks.prototype as unknown as Looks) : null
      const said: string[] = []
      const looks = new EngineLooks(f, 'tide', hill)
      const inside = looks as unknown as Looks & { shot: THREE.InstancedMesh; ring: THREE.InstancedMesh; fill: THREE.InstancedMesh }
      const field = new ShotField(f, {
        aim: (_e, out) => (Object.assign(out, { x: 4, y: 0, z: 30 }), true),
        ground: hill,
        release: () => said.push('release'), land: () => said.push('land'), burn: () => said.push('burn'),
      })
      const e = makeEngine(0, 'trebuchet', [{ x: 0, z: 0 }], 0)
      const marks: string[] = []
      let balls = 0
      let mine = 0
      for (let i = 0; i < 60 * 20; i++) {
        field.work(e, 1 / 60)
        field.step(1 / 60)
        looks.update(1 / 60, [e], field)
        balls = Math.max(balls, inside.shot.count)
        mine = Math.max(mine, meshOf(inside.group, 'siege-hurled')?.count ?? 0)
        marks.push([...inside.ring.instanceMatrix.array.slice(0, 16), ...inside.fill.instanceMatrix.array.slice(0, 16), inside.ring.count].join())
        said.push(JSON.stringify([field.list[0], e]))
      }
      const struck = over?.of(looks)?.struck ?? 0
      looks.dispose()
      if (over) {
        expect(meshOf(inside.group, 'siege-hurled')).toBeUndefined()
        expect(over.of(looks)).toBeUndefined()
      }
      over?.undo()
      return { said: said.join(), marks: marks.join(';'), balls, mine, struck, lands: said.filter((w) => w === 'land').length }
    }
    for (const f of ['flame', 'stone'] as const) {
      const old = play(f, false)
      const now = play(f, true)
      expect(old.lands).toBeGreaterThan(1)
      expect(now.said).toBe(old.said)
      expect(now.marks).toBe(old.marks)
      expect([old.balls, old.mine, now.balls, now.mine]).toEqual([1, 0, 0, 1])
      expect(now.struck).toBe(old.lands)
    }
  })

  it('gives everything back, and leaves the old shots where it fails', () => {
    const proto = EngineLooks.prototype as unknown as Looks
    const was = [proto.engine, proto.mark, proto.update, proto.dispose]
    const over = overEngines(proto)
    expect(proto.engine).not.toBe(was[0])
    over.undo()
    expect([proto.engine, proto.mark, proto.update, proto.dispose]).toEqual(was)
    expect(() => overEngines({} as never)).toThrow()

    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const again = overEngines(proto)
    const looks = new EngineLooks('stone', 'tide', hill)
    const field = new ShotField('stone', { aim: () => false, ground: hill, release() {}, land() {}, burn() {} })
    looks.update(1 / 60, [], field)
    vi.spyOn(again.of(looks)!, 'update').mockImplementation(() => { throw new Error('no') })
    Object.assign(field.list[0], shot({ r: SHOTS.stone.r }))
    looks.update(1 / 60, [], field)
    looks.update(1 / 60, [], field)
    expect((looks as unknown as { shot: THREE.InstancedMesh }).shot.count).toBe(1)
    expect(quiet).toHaveBeenCalledTimes(1)
    looks.dispose()
    again.undo()
    quiet.mockRestore()
  })

  it('leaves next to nothing behind a picture', () => {
    const gc = (globalThis as { gc?: () => void }).gc
    const h = keep(new HurledShots(new THREE.Group(), 'stone', hill))
    const list = Array.from({ length: 8 }, (_, i) => shot({ x: i * 9 }))
    const e = makeEngine(0, 'trebuchet', [{ x: 0, z: 0 }], 0)
    e.shot = shot({ state: 'told' })
    const engines = [e]
    const rand = makeRng(1)
    const picture = (): void => {
      for (const s of list) s.t = s.t > 1.8 ? 0.2 : s.t + 1 / 60
      if (h.pieces.count < 30) h.pieces.shatter('stone', 0, 0, 0, 0, 1, false, 10, hill, rand)
      h.update(1 / 60, engines, list)
    }
    let best = Infinity
    for (let round = 0; round < 8; round++) {
      for (let i = 0; i < 300; i++) picture()
      gc?.()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) picture()
      const bytes = (process.memoryUsage().heapUsed - from) / 400
      if (bytes >= 0) best = Math.min(best, bytes)
    }
    console.info(`siege-hurled-shots: ${Math.round(best)} bytes a picture with 8 shots, one in the sling and 30 pieces`)
    expect(best).toBeLessThan(1500)
  })
})

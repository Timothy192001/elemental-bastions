// The marks on a siege's ground (src/features/siege-strike-marks): that the line lies where the shot strikes, that the ground has
// given way just as it lands, that neither fight notices, that everything is given back, and what a picture leaves behind.
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { EngineLooks } from '../src/features/siege-ram-catapult/looks.ts'
import { SHOTS, ShotField, TREBUCHET, WARNING, makeEngine, type Shot } from '../src/features/siege-ram-catapult/rules.ts'
import { GroundMarks } from '../src/features/siege-strike-marks/marks.ts'
import { overEngines, overWorld, type Looks, type World } from '../src/features/siege-strike-marks/register.ts'
import { KINDS, MARK, PLACE, isNew, shotLook, type Look } from '../src/features/siege-strike-marks/rules.ts'
import { PlaceMarks, ShotMarks } from '../src/features/siege-strike-marks/shots.ts'

const hill = (x: number, z: number): number => Math.sin(x * 0.3) * 0.4 + z * 0.02
const shot = (over: Partial<Shot> = {}): Shot => ({ state: 'told', x: 5, y: 0, z: -40, r: 3.3, fromX: 0, fromY: 0, fromZ: 0, told: 0.01, t: 0, tick: 0, ...over })
const look = (): Look => ({ near: 0, there: 0, dark: 0, hot: 0 })
const made: { dispose(): void }[] = []
const keep = <T extends { dispose(): void }>(o: T): T => (made.push(o), o)
afterEach(() => made.splice(0).forEach((o) => o.dispose()))
const slotOf = (m: GroundMarks, i: number): THREE.Vector4 => (m as unknown as { state: THREE.Vector4[] }).state[i]

describe('siege strike marks', () => {
  it('fills as the blow comes near, and is full as it lands', () => {
    const l = look()
    let was = -1
    for (let t = 0.02; t < WARNING; t += 0.02) {
      const flown = t - TREBUCHET.tell - TREBUCHET.swing
      shotLook(shot({ told: t, t: Math.max(0, flown), state: flown > 0 ? 'air' : 'told' }), 'stone', 0, false, l)
      expect(l.near).toBeGreaterThan(was)
      expect(l.hot).toBe(0)
      // no shadow before there is anything to throw one
      expect(l.dark > 0).toBe(flown > 0)
      was = l.near
    }
    expect(was).toBeGreaterThan(0.99)
    expect(l.dark).toBeGreaterThan(0.97)
    expect(l.there).toBe(1)
  })

  it('stays for as long as the ground burns, and says when it is another shot', () => {
    const l = look()
    for (let t = 0; t < SHOTS.flame.burns; t += 0.1) {
      shotLook(shot({ state: 'burning', told: WARNING + t, t }), 'flame', 0, false, l)
      expect([l.near, l.there]).toEqual([1, 1])
      expect(l.hot).toBeGreaterThanOrEqual(0.35)
    }
    expect(isNew(shot(), { state: 'idle', told: 9 })).toBe(true)
    expect(isNew(shot({ told: 1 }), { state: 'told', told: 0.9 })).toBe(false)
    expect(isNew(shot({ told: 0.1 }), { state: 'burning', told: 5 })).toBe(true)
    expect(isNew(shot({ state: 'idle' }), { state: 'told', told: 1 })).toBe(false)
  })

  it('lies on the ground as it is, a little past the reach that hurts, facing up', () => {
    for (const f of KINDS) {
      const m = keep(new ShotMarks(new THREE.Group(), f, hill))
      m.update(1 / 60, [shot({ r: SHOTS[f].r })], false)
      const g = m.marks.mesh.geometry
      const pos = g.getAttribute('position')
      let far = 0
      for (let i = 0; i < 1 + MARK.rings * MARK.spokes; i++) {
        expect(pos.getY(i)).toBeCloseTo(hill(pos.getX(i), pos.getZ(i)) + MARK.lift, 4)
        far = Math.max(far, Math.hypot(pos.getX(i) - 5, pos.getZ(i) + 40))
      }
      expect(far).toBeCloseTo(SHOTS[f].r * MARK.over, 3)
      // (the line itself is drawn at this radius)
      expect(g.getAttribute('aMarkI').getZ(0)).toBeCloseTo(SHOTS[f].r, 5)
      expect(g.getAttribute('aMarkI').getX(0)).toBe(KINDS.indexOf(f))
      const at = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, g.index!.getX(k))
      for (let k = 0; k < g.drawRange.count; k += 3) expect(at(k + 1).sub(at(k)).cross(at(k + 2).sub(at(k))).y).toBeGreaterThan(0)
    }
  })

  it('is flat on the walk of a wall', () => {
    const m = keep(new ShotMarks(new THREE.Group(), 'gale', hill))
    m.update(1 / 60, [shot({ y: 6 })], false)
    const pos = m.marks.mesh.geometry.getAttribute('position')
    for (let i = 0; i < 30; i++) expect(pos.getY(i)).toBeCloseTo(6 + hill(5, -40) + MARK.lift, 4)
  })

  it('goes once its ground is safe, soon, and leaves no broken ground if nothing was thrown', () => {
    for (const struck of [true, false]) {
      const m = keep(new ShotMarks(new THREE.Group(), 'stone', hill))
      const s = shot({ told: 1 })
      m.update(1 / 60, [s], false)
      if (struck) Object.assign(s, { state: 'air', told: WARNING - 0.01, t: TREBUCHET.flight - 0.01 })
      m.update(1 / 60, [s], false)
      s.state = 'idle'
      m.update(1 / 60, [s], false)
      const now = slotOf(m.marks, 0)
      expect(now.y).toBeGreaterThan(0.9)
      expect(now.w > 0).toBe(struck)
      expect(now.x > 0.95).toBe(struck)
      for (let t = 0; t < MARK.go + 0.05; t += 1 / 60) m.update(1 / 60, [s], false)
      expect(m.marks.shown).toBe(0)
      // (nothing is drawn, and the program is still made: three.js lets a count below 0 go)
      expect(m.marks.mesh.geometry.drawRange.count).toBe(-1)
    }
  })

  it('shows what is taken of a place, and that it is fought over', () => {
    const m = keep(new PlaceMarks(new THREE.Group(), 'stone', 'flame', hill))
    m.begin(1 / 60, false)
    m.show(2, { x: 0, z: 30, progress: 0.4, contested: true })
    m.end()
    const s = slotOf(m.marks, 2)
    expect([s.x, s.y, s.z]).toEqual([0.4, 1, 1])
    expect(m.marks.mesh.geometry.getAttribute('aMarkI').getX(2 * (1 + MARK.rings * MARK.spokes))).toBe(PLACE)
    m.begin(1 / 60, false)
    m.end()
    expect(m.marks.shown).toBe(0)
  })

  it('moves slower with Reduce motion, and fills just the same', () => {
    const run = (calm: boolean): [number, number] => {
      const m = keep(new ShotMarks(new THREE.Group(), 'gale', hill))
      const s = shot({ told: 1.2 })
      for (let i = 0; i < 60; i++) m.update(1 / 60, [s], calm)
      return [m.marks.time.value, slotOf(m.marks, 0).x]
    }
    const [fast, near] = run(false)
    const [slow, still] = run(true)
    expect(slow).toBeCloseTo(fast * MARK.calm, 5)
    expect(still).toBe(near)
  })

  it('takes the place of the engines\' bands, and changes nothing of a throw', () => {
    const play = (dressed: boolean): { said: string; bands: number; marks: number } => {
      const off = dressed ? overEngines(EngineLooks.prototype as unknown as Looks) : () => undefined
      const said: string[] = []
      let bands = 0
      let marks = 0
      const looks = new EngineLooks('flame', 'tide', hill)
      const inside = looks as unknown as Looks
      const field = new ShotField('flame', {
        aim: (_e, out) => (Object.assign(out, { x: 4, y: 0, z: 30 }), true),
        ground: hill,
        release: () => said.push('release'), land: () => said.push('land'), burn: () => said.push('burn'),
      })
      const e = makeEngine(0, 'trebuchet', [{ x: 0, z: 0 }], 0)
      for (let i = 0; i < 60 * 20; i++) {
        field.work(e, 1 / 60)
        field.step(1 / 60)
        looks.update(1 / 60, [e], field)
        bands = Math.max(bands, +inside.ring.visible + +inside.fill.visible)
        const mesh = inside.group.getObjectByName('siege-strike-marks') as THREE.Mesh | undefined
        marks = Math.max(marks, mesh?.geometry.drawRange.count ?? 0)
        said.push(JSON.stringify(field.list[0]))
      }
      looks.dispose()
      if (dressed) expect(inside.group.getObjectByName('siege-strike-marks')).toBeUndefined()
      off()
      expect([inside.ring.visible, inside.fill.visible]).toEqual([true, true])
      return { said: said.join(), bands, marks }
    }
    const old = play(false)
    const mine = play(true)
    expect(old.said).toContain('burn')
    expect(mine.said).toBe(old.said)
    expect([old.bands, old.marks]).toEqual([2, 0])
    expect(mine.bands).toBe(0)
    expect(mine.marks).toBeGreaterThan(0)
  })

  it('lays itself over the siege\'s own rings, gives them back, and leaves them if it fails', () => {
    const real = SiegeWorld.prototype as unknown as World
    const { zones, dispose } = real
    const undo = overWorld(real)
    expect(real.zones).not.toBe(zones)
    undo()
    expect([real.zones, real.dispose]).toEqual([zones, dispose])

    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const world = (ground: () => number) => {
      const rings = [{ id: 'plaza', fill: { visible: false, position: { x: 1, z: 2 } } }]
      const proto = { zones(this: World) { for (const r of this.rings) r.fill.visible = true }, dispose: vi.fn() }
      const off = overWorld(proto as unknown as World)
      const zone = { progress: 0.5, contested: false }
      const w = Object.assign(Object.create(proto), { rings, time: 0, root: new THREE.Group(), d: { surfaceAt: ground }, match: { o: { defender: 'tide', attacker: 'gale' }, inner: { zones: Array.from({ length: 5 }, () => zone) } } }) as World
      return { w, rings, off, proto }
    }
    const good = world(() => 0)
    good.w.zones()
    expect(good.rings[0].fill.visible).toBe(false)
    expect(good.w.root.children.length).toBe(1)
    good.w.dispose()
    expect(good.w.root.children.length).toBe(0)
    good.off()
    const bad = world(() => { throw new Error('no ground') })
    bad.w.zones()
    bad.w.zones()
    expect(bad.rings[0].fill.visible).toBe(true)
    expect(bad.w.root.children.length).toBe(0)
    expect(quiet).toHaveBeenCalledTimes(1)
    bad.off()
    quiet.mockRestore()
    expect(() => overWorld({} as never)).toThrow()
  })

  it('leaves next to nothing behind a picture', () => {
    const gc = (globalThis as { gc?: () => void }).gc
    const shots = keep(new ShotMarks(new THREE.Group(), 'flame', hill))
    const places = keep(new PlaceMarks(new THREE.Group(), 'stone', 'flame', hill))
    const list = Array.from({ length: MARK.slots }, (_, i) => shot({ x: i * 9 }))
    const place = { x: 0, z: 0, progress: 0.3, contested: false }
    const picture = (): void => {
      for (const s of list) s.told = s.told > 3 ? 0.5 + s.told - 3 + 2.4 : s.told + 1e-4
      shots.update(1 / 60, list, false)
      places.begin(1 / 60, false)
      places.show(0, place)
      places.end()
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
    console.info(`siege-strike-marks: ${Math.round(best)} bytes a picture with ${MARK.slots} shots and a place`)
    expect(best).toBeLessThan(1500)
  })
})

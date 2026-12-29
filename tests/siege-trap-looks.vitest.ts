// The traps of a base siege as they are drawn (src/features/siege-trap-looks): that what is seen is as wide as what hurts,
// that the siege itself never notices, that a trap's place is given back, and what a picture leaves for the collector.
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { TRAPS, TRAP_KINDS, makeTrapField, showTraps, stepTraps, trapLook, type Trap, type TrapKind, type TrapLook } from '../src/bases/siege/defense/traps/index.ts'
import { TrapLooks } from '../src/features/siege-trap-looks/looks.ts'
import { overWorld } from '../src/features/siege-trap-looks/register.ts'
import { LOOK, PIECES, RISEN, due, layPieces, riseAt } from '../src/features/siege-trap-looks/rules.ts'

// (no files in node: the scanned stone stays blank)
vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())

const trap = (kind: TrapKind, id = 1, x = 0, z = 0): Trap => ({ id, kind, x, z, phase: 'armed', t: 0, hits: 0 })
const hill = (x: number, z: number): number => Math.sin(x * 0.3) * 0.4 + z * 0.02
const made: TrapLooks[] = []
function looks(calm = false): { l: TrapLooks; scene: THREE.Scene; cards: string[] } {
  const scene = new THREE.Scene()
  const cards: string[] = []
  const note = (what: string) => () => void cards.push(what)
  const pool = { count: (n: number) => Math.floor(n), smoke: note('smoke'), flame: note('flame'), burning: note('burning'), coil: note('coil'), gust: note('gust') }
  const l = new TrapLooks({ scene, ground: hill, cards: () => pool as never, calm: () => calm })
  made.push(l)
  return { l, scene, cards }
}
afterEach(() => made.splice(0).forEach((l) => l.dispose()))

const out: TrapLook = { open: 0, glow: 0, opacity: 0, radius: 0 }
function picture(l: TrapLooks, traps: Trap[], dt = 1 / 60, mine = false): void {
  l.begin(dt)
  for (const t of traps) if (trapLook(t, out).opacity > 0) l.draw(t, out, mine)
  l.end()
}
const mesh = (scene: THREE.Scene, name: string): THREE.InstancedMesh => scene.getObjectByName(name) as THREE.InstancedMesh

describe('siege trap looks', () => {
  it('stands every stone within the reach that hurts, the same ones each time', () => {
    for (const kind of TRAP_KINDS) {
      const a = layPieces(kind, 42)
      expect(a).toEqual(layPieces(kind, 42))
      expect(a.length).toBeLessThanOrEqual(PIECES)
      for (const p of a) {
        expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(TRAPS[kind].radius * 1.1 + 1e-9)
        expect(p.high).toBeGreaterThan(0)
        expect(p.late).toBeLessThanOrEqual(LOOK.late)
      }
    }
    expect(layPieces('stone-spikes', 1)).not.toEqual(layPieces('stone-spikes', 2))
    expect(layPieces('wind-mine', 1)).toEqual([])
  })

  it('brings a stone up without a jump, a little too far, and leaves it standing', () => {
    expect(riseAt(0, 0.05)).toBe(0)
    let most = 0
    let step = 0
    for (let t = 0; t < 1; t += 1 / 240) {
      most = Math.max(most, riseAt(t, 0.05))
      step = Math.max(step, Math.abs(riseAt(t + 1 / 240, 0.05) - riseAt(t, 0.05)))
    }
    expect(most).toBeCloseTo(1 + LOOK.past, 2)
    expect(step).toBeLessThan(0.07)
    expect(riseAt(RISEN, LOOK.late)).toBe(1)
    expect([due(0.9), due(1), due(3.7)]).toEqual([0, 1, 3])
  })

  it('lies on the ground as it is, as wide as the trap reaches', () => {
    const { l, scene } = looks()
    const t = trap('frost-snare', 3, 12, -40)
    picture(l, [t])
    const g = (scene.getObjectByName('siege-trap-ground') as THREE.Mesh).geometry
    const pos = g.getAttribute('position')
    let far = 0
    for (let i = 0; i < 1 + LOOK.rings * LOOK.spokes; i++) {
      expect(pos.getY(i)).toBeCloseTo(hill(pos.getX(i), pos.getZ(i)) + LOOK.lift, 4)
      far = Math.max(far, Math.hypot(pos.getX(i) - 12, pos.getZ(i) + 40))
    }
    expect(far).toBeCloseTo(TRAPS['frost-snare'].radius * LOOK.over, 3)
    expect(g.drawRange.count).toBe(LOOK.spokes * 3 + (LOOK.rings - 1) * LOOK.spokes * 6)
    // each triangle faces up
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, g.index!.getX(k))
    for (let k = 0; k < g.drawRange.count; k += 3) expect(at(k + 1).sub(at(k)).cross(at(k + 2).sub(at(k))).y).toBeGreaterThan(0)
  })

  it('goes off once, shows its stones, and is gone when the siege no longer has it', () => {
    const { l, scene, cards } = looks()
    const spikes = trap('stone-spikes', 1)
    const ice = trap('frost-snare', 2, 9, 0)
    picture(l, [spikes, ice])
    expect(l.info()).toEqual({ traps: 2, rocks: 0, shards: 0, bursts: 0 })
    expect(cards).toEqual([])
    for (const t of [spikes, ice]) t.phase = 'spent'
    for (let i = 0; i < 40; i++) {
      for (const t of [spikes, ice]) t.t += 1 / 60
      picture(l, [spikes, ice])
    }
    expect(l.info()).toEqual({ traps: 2, rocks: layPieces('stone-spikes', 1).length, shards: layPieces('frost-snare', 1).length, bursts: 2 })
    expect(cards).toContain('smoke')
    for (const t of [spikes, ice]) t.t = 60
    picture(l, [spikes, ice])
    expect(l.info()).toMatchObject({ traps: 0, rocks: 0, shards: 0 })
    expect(mesh(scene, 'siege-trap-rock').count).toBe(0)
    // (nothing is drawn, and the program is still made: three.js lets a count below 0 go)
    expect((scene.getObjectByName('siege-trap-ground') as THREE.Mesh).geometry.drawRange.count).toBe(-1)
  })

  it('burns while the pit is open, less with Reduce motion, and stops when it has cooled', () => {
    const flames = (calm: boolean): number => {
      const { l, cards } = looks(calm)
      const pit = trap('lava-pit')
      pit.phase = 'active'
      for (let i = 0; i < 120; i++) {
        pit.t += 1 / 60
        picture(l, [pit])
      }
      const n = cards.filter((c) => c === 'burning').length
      pit.phase = 'spent'
      pit.t = 2.4
      cards.length = 0
      for (let i = 0; i < 30; i++) picture(l, [pit])
      expect(cards).toEqual([])
      return n
    }
    const full = flames(false)
    expect(full).toBeGreaterThan(25)
    expect(flames(true)).toBeLessThan(full * 0.6)
  })

  it('takes everything out of the scene again', () => {
    const { l, scene } = looks()
    picture(l, [trap('lava-pit')])
    expect(scene.children.length).toBe(3)
    l.dispose()
    expect(scene.children.length).toBe(0)
  })

  it('has room for as many as the siege draws, and drops the rest quietly', () => {
    const { l } = looks()
    picture(l, Array.from({ length: LOOK.slots + 3 }, (_, i) => trap(TRAP_KINDS[i % 4], i, i * 8, 0)))
    expect(l.info().traps).toBe(LOOK.slots)
  })

  it('lays itself over the siege\'s own drawing, which is as it was without it', () => {
    const proto = SiegeWorld.prototype as unknown as Parameters<typeof overWorld>[0]
    const { showTraps: show, trap: one } = proto
    expect(typeof show).toBe('function')
    expect(typeof one).toBe('function')
    const off = overWorld(proto)
    expect(proto.trap).not.toBe(one)
    off()
    expect(proto.showTraps).toBe(show)
    expect(proto.trap).toBe(one)
    // (a siege nobody dressed gets the old drawing through it)
    const old = { showTraps: vi.fn(), trap: vi.fn() }
    const back = overWorld(old as never)
    const world = Object.assign(Object.create(old), { match: {}, time: 0 })
    world.showTraps()
    world.trap(trap('lava-pit'), out, true)
    back()
    expect(old.showTraps).toHaveBeenCalledTimes(1)
    expect(old.trap).toHaveBeenCalledTimes(1)
    expect(() => overWorld({} as never)).toThrow()
  })

  it('changes nothing of a trap', () => {
    const run = (draw: boolean): string => {
      const field = makeTrapField(3)
      TRAP_KINDS.forEach((k, i) => field.traps.push(trap(k, i, i * 10, 0)))
      const men = TRAP_KINDS.map((_, i) => ({ id: i, x: i * 10 + 6, z: 0, radius: 0.4, hp: 100 }))
      const { l } = looks()
      const said: string[] = []
      for (let i = 0; i < 900; i++) {
        for (const m of men) m.x -= 0.02
        for (const e of stepTraps(field, men, () => true, 1 / 60)) said.push(`${i} ${e.type}`)
        if (!draw) continue
        l.begin(1 / 60)
        showTraps(field, [], { draw: (t, look) => l.draw(t, look, false) })
        l.end()
      }
      return said.join() + JSON.stringify(field.traps)
    }
    expect(run(true)).toBe(run(false))
  })

  it('leaves next to nothing behind a picture', () => {
    const gc = (globalThis as { gc?: () => void }).gc
    const { l } = looks()
    const traps = Array.from({ length: LOOK.slots }, (_, i) => trap(TRAP_KINDS[i % 4], i, i * 8, 0))
    for (const t of traps) t.phase = t.kind === 'lava-pit' ? 'active' : 'spent'
    const best = { bytes: Infinity }
    for (let round = 0; round < 8; round++) {
      for (let i = 0; i < 200; i++) picture(l, traps)
      gc?.()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) picture(l, traps)
      const bytes = (process.memoryUsage().heapUsed - from) / 400
      if (bytes >= 0) best.bytes = Math.min(best.bytes, bytes)
    }
    console.info(`siege-trap-looks: ${Math.round(best.bytes)} bytes a picture with ${LOOK.slots} traps gone off`)
    expect(best.bytes).toBeLessThan(1500)
  })
})

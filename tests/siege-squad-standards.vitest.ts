// The squads' standards (src/features/siege-squad-standards): how they fly, what is painted on them, and that they take the
// pennants' place without touching who carries one or what it says.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { WIND } from '../src/game/wind.ts'
import { CELL, CLOTH, PICTURE, SIGNS, cut, paintRow } from '../src/features/siege-squad-standards/paint.ts'
import { settle, type Dyer } from '../src/features/siege-squad-standards/register.ts'
import { FLY, Flight } from '../src/features/siege-squad-standards/rules.ts'
import { TACTICS } from '../src/features/squad-formations/formations.ts'
import { PENNANT, Pennants } from '../src/features/squad-formations/pennants.ts'

const DT = 1 / 60
const at = (...men: [x: number, z: number, yaw: number, size?: number][]): Float32Array => {
  const out = new Float32Array(men.length * 16)
  men.forEach(([x, z, yaw, size = 1], i) => new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(size, size, size)).setPosition(x, 0, z).toArray(out, i * 16))
  return out
}
/** Which way in the world the i-th cloth flies. */
const way = (o: Float32Array, i: number, yaw: number): [number, number] => {
  const a = Math.atan2(o[i * 4], o[i * 4 + 1]) + yaw
  return [Math.sin(a), Math.cos(a)]
}

describe('how a standard flies', () => {
  it('goes with the wind while its bearer stands, whichever way they look and however small it is drawn', () => {
    const o = new Float32Array(12)
    const f = new Flight(3)
    for (let t = 0; t < 2; t += DT) f.fly(at([0, 0, 0], [0, 40, 2, 0.01], [30, 0, -1.2]), 3, t, o)
    ;[0, 2, -1.2].forEach((yaw, i) => {
      const [x, z] = way(o, i, yaw)
      expect(x * WIND.dirX + z * WIND.dirZ).toBeGreaterThan(0.999)
      expect(o[i * 4 + 2]).toBeGreaterThanOrEqual(FLY.least)
      expect(o[i * 4 + 2]).toBeLessThan(0.95)
    })
  })

  it('streams behind whoever runs, and comes round without a jump', () => {
    const o = new Float32Array(4)
    const f = new Flight(1)
    let z = 0
    let last: [number, number] | null = null
    let most = 0
    for (let t = 0; t < 4; t += DT) {
      // runs up the field, and back again after two seconds
      const v = t < 2 ? 5.5 : -5.5
      z += v * DT
      const yaw = v > 0 ? 0 : Math.PI
      f.fly(at([0, z, yaw]), 1, t, o)
      const now = way(o, 0, yaw)
      if (last) most = Math.max(most, Math.acos(Math.min(1, now[0] * last[0] + now[1] * last[1])))
      if (Math.abs(t - 1.9) < DT || t > 3.9) expect(now[1] * Math.sign(v), `at ${t}`).toBeLessThan(-0.6)
      last = now
    }
    expect((most * 180) / Math.PI).toBeLessThan(12)
  })

  it('stays with its bearer when another one falls, and holds still while the clock does', () => {
    const f = new Flight(3)
    const o = new Float32Array(12)
    f.fly(at([0, 0, 0], [10, 0, 0], [20, 0, 0]), 3, 1, o)
    const third = o[11]
    f.fly(at([0, 0, 0], [20, 0.05, 0]), 2, 1 + DT, o)
    expect(o[7]).toBe(third)
    const was = [...o.slice(0, 8)]
    f.fly(at([0, 0, 0], [20, 0.05, 0]), 2, 1 + DT, o)
    was.forEach((v, i) => expect(o[i]).toBeCloseTo(v, 6))
  })
})

describe('the cloth', () => {
  const p = new Uint8Array(PICTURE[0] * PICTURE[1] * 4)
  for (const f of FACTION_IDS) paintRow(p, f)
  const cell = (row: number, col: number): Uint8Array => {
    const out = new Uint8Array(CELL.w * CELL.h * 4)
    for (let j = 0; j < CELL.h; j++) {
      const from = ((row * CELL.h + j) * PICTURE[0] + col * CELL.w) * 4
      out.set(p.subarray(from, from + CELL.w * 4), j * CELL.w * 4)
    }
    return out
  }

  it('has a column for each sign the pennants know', () => {
    expect(SIGNS).toBe(TACTICS.length + 1)
    expect(CLOTH).toEqual([...PENNANT.cloth])
  })

  it('has each faction’s own cut, and a sign that differs from every other', () => {
    FACTION_IDS.forEach((f, row) => {
      let there = 0
      let meant = 0
      const c = cell(row, 0)
      for (let j = 0; j < CELL.h; j++) for (let i = 0; i < CELL.w; i++) {
        if (c[(j * CELL.w + i) * 4 + 3] > 127) there++
        if (cut(f, (i - CELL.edge) / (CELL.w - 8), (j - CELL.edge) / (CELL.h - 8) - 0.5)) meant++
      }
      expect(there / meant, f).toBeGreaterThan(0.94)
      expect(there / meant, f).toBeLessThan(1.06)
      for (let a = 0; a < SIGNS; a++) for (let b = 0; b < a; b++) {
        const [x, y] = [cell(row, a), cell(row, b)]
        let off = 0
        for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 120) off++
        expect(off, `${f}: signs ${a} and ${b}`).toBeGreaterThan(700)
      }
    })
  })
})

describe('in the pennants’ place', () => {
  let on: Dyer | null = null
  afterEach(() => {
    on?.undo()
    on = null
    vi.restoreAllMocks()
  })
  const raise = (p: Pennants, time: number): void => {
    p.begin()
    p.add(1, 0, 2, 0.4, 'stone', 'wedge')
    p.add(9, 0, 2, 0.4, 'gale', null)
    p.end(time)
  }

  it('changes neither who carries one, where, nor what it says', () => {
    const plain = new Pennants()
    raise(plain, 1)
    on = settle()
    const p = new Pennants()
    raise(p, 1)
    expect(p.mesh.count).toBe(2)
    expect([...p.mesh.instanceMatrix.array.slice(0, 32)]).toEqual([...plain.mesh.instanceMatrix.array.slice(0, 32)])
    expect([...p.mesh.geometry.getAttribute('aLook').array.slice(0, 4)]).toEqual([...plain.mesh.geometry.getAttribute('aLook').array.slice(0, 4)])
    expect(p.mesh.name).toBe('squad-pennants')
    expect(p.mesh.material.name).toBe('siege-squad-standard')
    expect(plain.mesh.material.name).toBe('squad-pennants')
  })

  it('is as big as the pennant was, and has no broken points', () => {
    on = settle()
    const p = new Pennants()
    raise(p, 1)
    const g = p.mesh.geometry
    for (const name of ['position', 'normal', 'uv', 'color', 'aPart']) expect(g.getAttribute(name).array.every(Number.isFinite), name).toBe(true)
    g.computeBoundingBox()
    expect(g.boundingBox!.max.y).toBeGreaterThan(PENNANT.pole)
    expect(g.boundingBox!.max.y).toBeLessThan(PENNANT.pole + 0.4)
    expect(g.getAttribute('position').count / 3).toBeLessThan(260)
  })

  it('finds every line of three’s shaders it writes over', () => {
    on = settle()
    const p = new Pennants()
    raise(p, 1)
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
    const s = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> }
    p.mesh.material.onBeforeCompile(s as never, null as never)
    expect(s.vertexShader).toContain('vec3 transformed = ebssAt;')
    expect(s.vertexShader).toContain('ebssCloth(uv)')
    for (const w of ['uniform sampler2D uCloth', 'ebssDye.a', 'mix(roughness, 0.34', 'vPart.y * 0.85']) expect(s.fragmentShader).toContain(w)
    expect(Object.keys(s.uniforms).sort()).toEqual(['uCloth', 'uTime'])
  })

  it('is there before a siege’s first picture', () => {
    const { init } = Stage3.prototype
    const scene = new THREE.Scene()
    const p = new Pennants()
    Stage3.prototype.init = function () { scene.add(p.mesh) }
    try {
      on = settle()
      const s = Object.create(Stage3.prototype) as Stage3
      Object.assign(s, { h: { scene }, match: { o: { attacker: 'tide', defender: 'flame' } } })
      s.init()
      expect(p.mesh.material.name).toBe('siege-squad-standard')
      on.undo()
      on = null
    } finally {
      Stage3.prototype.init = init
    }
  })

  it('leaves next to no garbage in a frame', () => {
    const bytes = (): number => {
      const p = new Pennants()
      let t = 0
      const frame = (): void => {
        t += DT
        p.begin()
        for (let i = 0; i < 17; i++) p.add(i * 3, 0, t * 3, 0.1, i & 1 ? 'stone' : 'flame', 'wall')
        p.end(t)
      }
      for (let n = 0; n < 3000; n++) frame()
      const runs: number[] = []
      for (let r = 0; r < 31; r++) {
        const h = process.memoryUsage().heapUsed
        for (let n = 0; n < 100; n++) frame()
        const left = (process.memoryUsage().heapUsed - h) / 100
        if (left >= 0) runs.push(left)
      }
      return runs.sort((a, b) => a - b)[runs.length >> 1]
    }
    const without = bytes()
    on = settle()
    const now = bytes()
    console.log(`17 standards: ${now.toFixed(0)} bytes a frame, ${without.toFixed(0)} for the pennants before`)
    expect(now - without).toBeLessThan(400)
  }, 30_000)

  it('frees what it made and gives all back', () => {
    const own = [Pennants.prototype.end, Pennants.prototype.dispose, Stage3.prototype.init]
    on = settle()
    const gone = new Pennants()
    raise(gone, 1)
    const freed = vi.fn()
    gone.mesh.geometry.addEventListener('dispose', freed)
    gone.mesh.material.addEventListener('dispose', freed)
    gone.dispose()
    expect(freed).toHaveBeenCalledTimes(2)
    expect(on.of(gone.mesh as never)).toBeUndefined()
    const stays = new Pennants()
    const was = [stays.mesh.geometry, stays.mesh.material]
    raise(stays, 1)
    on.undo()
    on = null
    expect([stays.mesh.geometry, stays.mesh.material]).toEqual(was)
    expect([Pennants.prototype.end, Pennants.prototype.dispose, Stage3.prototype.init]).toEqual(own)
    raise(stays, 2)
    expect(stays.mesh.material.name).toBe('squad-pennants')
  })
})

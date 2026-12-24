// Tide: the Glacial Spire & Conduit. A cluster of ancient ice on a stone drum in a round basin; a silver channel winds
// down it to a ring on eight arches, and falls from there into the pool.
import { arcade, around, bend, block, crystal, disc, edgeFade, lathe, noise3, ribbon, shade, sweep, type P3 } from './geo.ts'
import { at, type Builder, type Place } from './builder.ts'
import * as THREE from 'three'

const TAU = Math.PI * 2
const on = (a: number, r: number, y: number): P3 => [Math.sin(a) * r, y, Math.cos(a) * r]

export function buildTide(b: Builder): void {
  const full = b.level === 5
  const { rnd } = b

  // The basin: three steps, a curb with a silver lip, the pool.
  b.add('ashlar', lathe([[18.9, 0], [18.9, 0.3], [18.2, 0.32], [18.2, 0.62], [17.6, 0.64]], { sides: 64, crease: 0.3 }))
  b.add('ashlar', shade(lathe([[17.6, 0.6], [17.4, 0.8], [17.4, 1.75], [17.65, 1.85], [17.65, 2.15], [17.5, 2.25], [16.5, 2.25], [16.4, 2.15], [16.4, 0.4]], { sides: 64, crease: 0.4 }), (x, y, z) => (Math.hypot(x, z) < 16.5 && y < 1.6 ? 0.45 : 1)))
  b.add('metal', lathe([[17.62, 2.24], [17.62, 2.34], [17.42, 2.36], [17.4, 2.24]], { sides: 64, crease: 0.4 }))
  b.many('ashlar', block(1.5, 1.05, 0.22, 0.09), around(48, (a): Place => {
    const [x, , z] = on(a, 17.42, 0)
    return { x, y: 1.28, z, ry: a }
  }), { fine: true, tone: 0.18, noShadow: true })
  // The pool foams where the falls land and round every pier.
  const falls = around(8, (a) => a, TAU / 16)
  const pool = new THREE.RingGeometry(8, 16.45, 96, 14).rotateX(-Math.PI / 2).translate(0, 1.7, 0).toNonIndexed()
  const p = pool.getAttribute('position')
  const foam = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z)
    const near = Math.min(...falls.map((a) => Math.hypot(x - Math.sin(a) * 15.2, z - Math.cos(a) * 15.2)))
    const pier = Math.min(...around(8, (a) => Math.hypot(x - Math.sin(a) * 13.1, z - Math.cos(a) * 13.1)))
    const k = Math.max(1 - near / 3.1, 0.6 - Math.max(0, pier - 1.4) / 1.1, 0.6 - (r - 9.2) / 0.9, 0.55 - (16.4 - r) / 0.7, 0)
    foam[i * 3] = Math.min(1, k)
  }
  pool.setAttribute('color', new THREE.BufferAttribute(foam, 3))
  b.add('pool', pool)
  b.add('wall', disc(16.5, 0.4, 0, 48))

  // The drum the ice grows from.
  b.add('wall', lathe([[9.7, 0.4], [9.3, 1.4], [8.9, 6.2]], { sides: 48 }))
  b.add('ashlar', lathe([[8.9, 6.1], [9.35, 6.3], [9.35, 6.75], [9.7, 7.1], [9.7, 7.6], [9.4, 7.75], [6, 8.1]], { sides: 48, crease: 0.35 }))
  b.many('ashlar', block(0.55, 0.42, 0.5, 0.06), around(56, (a): Place => {
    const [x, , z] = on(a, 9.35, 0)
    return { x, y: 6.86, z, ry: a }
  }), { fine: true, tone: 0.15, noShadow: true })
  // Carved light: a tall reed of water between two pilasters, eight times round.
  const pil = around(16, (a, i): Place => {
    const [x, , z] = on(a + (i % 2 ? -0.09 : 0.09), 9.15, 0)
    return { x, y: 3.7, z, ry: a + (i % 2 ? -0.09 : 0.09) }
  })
  b.many('ashlar', block(0.5, 5.2, 0.55, 0.1), pil, { tone: 0.1 })
  for (const a of around(8, (v) => v, TAU / 16)) for (let k = 0; k < 5; k++) {
    const [x, , z] = on(a, 9.2 - k * 0.055, 0)
    b.add('glow', block(0.16 + 0.12 * (k % 2), 0.62, 0.1, 0.03), { x, y: 2.5 + k * 0.82, z, ry: a }, { fine: true })
  }

  // The ice.
  const H = full ? 87 : 67
  b.add('glass', crystal(6.4, H, rnd, 14), { y: 5, ry: rnd() * TAU })
  const lean = rnd() * TAU
  const sisters: readonly [number, number, number, number][] = [
    [3.4, 4.1, H * 0.68, 0.04], [3.9, 3.5, H * 0.5, 0.06], [4.4, 3.2, H * 0.36, 0.085],
  ]
  sisters.forEach(([r, w, h, tip], i) => {
    const a = lean + (i * TAU) / 3 + b.span(-0.3, 0.3)
    const [x, , z] = on(a, r, 0)
    b.add('glass', crystal(w, h, rnd, 10), { x, y: 5, z, rx: tip, ry: a })
  })
  // A crown of leaning shards at the drum's edge: the big ones each cut anew, the small ones repeated.
  const crown = 11
  for (let i = 0; i < crown; i++) {
    const a = (i / crown) * TAU + b.span(-0.14, 0.14)
    const [x, , z] = on(a, b.span(5.6, 7), 0)
    b.add('glass', crystal(b.span(1.1, 1.9), b.span(9, 18.5), rnd, 6), { x, y: 6, z, rx: b.span(0.12, 0.3), ry: a })
  }
  const shard = (h: number): Place => {
    const a = rnd() * TAU
    const [x, , z] = on(a, b.span(7.4, 8.9), 0)
    return { x, y: 7.2, z, rx: b.span(0.25, 0.85), rz: b.span(-0.3, 0.3), ry: a, s: h }
  }
  for (let k = 0; k < 2; k++) b.many('glass', crystal(0.42, 3.4, rnd, 3), Array.from({ length: b.pick(26, 16) }, () => shard(b.span(0.45, 1.25))), { noShadow: true })
  // Fallen pieces in the pool.
  b.many('glass', crystal(0.7, 1.6, rnd, 2), Array.from({ length: 14 }, (): Place => {
    const a = rnd() * TAU
    const [x, , z] = on(a, b.span(10.4, 12), 0)
    return { x, y: 1.35, z, rx: b.span(0.8, 1.6), ry: rnd() * TAU, s: b.span(0.5, 1.1) }
  }), { fine: true, noShadow: true })

  // The conduit's ring on eight arches.
  const R0 = 11.7, R1 = 14.4
  b.add('wall', shade(arcade(R0 + 0.35, R1 - 0.35, 8, 0.4, 15, 22.6, 24.4, { pier: 0.2, steps: b.pick(14, 8) }), (_x, y) => (y < 3 ? 0.55 + 0.15 * y : 1)))
  b.many('ashlar', shade(block(2.6, 2.6, 3, 0.22), () => 0.85), around(8, (a): Place => ({ x: Math.sin(a) * 13.05, y: 1.5, z: Math.cos(a) * 13.05, ry: a })), { tone: 0.1 })
  b.many('ashlar', block(2.5, 0.7, 2.75, 0.16), around(8, (a): Place => ({ x: Math.sin(a) * 13.05, y: 15, z: Math.cos(a) * 13.05, ry: a })), { tone: 0.1 })
  b.many('metal', block(0.5, 9.6, 0.34, 0.12), around(8, (a): Place => ({ x: Math.sin(a) * 14.12, y: 8.6, z: Math.cos(a) * 14.12, ry: a })), { fine: true })
  b.add('ashlar', lathe([
    [R1 - 0.5, 24.2], [R1, 24.7], [R1, 25.2], [R1 + 0.3, 25.5], [R1 + 0.3, 26.9], [R1 + 0.1, 27.1], [R1 - 0.3, 27.1], [R1 - 0.4, 26.9], [R1 - 0.4, 25.9],
    [R0 + 0.4, 25.9], [R0 + 0.4, 26.9], [R0 + 0.3, 27.1], [R0 - 0.1, 27.1], [R0 - 0.3, 26.9], [R0 - 0.3, 25.5], [R0, 25.2], [R0, 24.7], [R0 + 0.5, 24.2],
  ], { sides: 64, crease: 0.4 }))
  b.add('metal', lathe([[R1 + 0.32, 26], [R1 + 0.42, 26.05], [R1 + 0.42, 26.35], [R1 + 0.32, 26.4]], { sides: 64, crease: 0.4 }), undefined, { noShadow: true })
  const channel = disc(R1 - 0.35, 26.6, R0 + 0.35, 72)
  shade(channel, () => 0.22)
  b.add('pool', channel)
  // Silver spouts, and the falls.
  for (const a of falls) {
    const [x, , z] = on(a, R1 + 0.55, 0)
    b.add('metal', shade(block(2.5, 0.22, 1.5, 0.06), () => 0.95), { x, y: 26.05, z, ry: a })
    for (const s of [-1, 1]) b.add('metal', block(0.2, 0.75, 1.5, 0.06), { x: x + Math.cos(a) * 1.2 * s, y: 26.35, z: z - Math.sin(a) * 1.2 * s, ry: a })
    const rows = Array.from({ length: 15 }, (_, i) => {
      const t = i / 14
      const y = 26.32 - 24.7 * t * t - 0.05 * t
      return { p: on(a, R1 + 0.2 + 1.35 * Math.min(1, t * 1.6) - 0.6 * t * t, y), side: [Math.cos(a), 0, -Math.sin(a)] as const, half: 1.05 + 0.35 * t }
    })
    b.add('fall', edgeFade(ribbon(rows, 6), 1.42))
  }
  // Icicles under the ring's lip.
  b.many('glass', shade(crystal(0.13, 1.5, rnd, 2), () => 0.6), Array.from({ length: b.pick(110, 50) }, (): Place => {
    const a = rnd() * TAU
    const [x, , z] = on(a, R1 + b.span(0.02, 0.26), 0)
    return { x, y: 25.55, z, rx: Math.PI, ry: rnd() * TAU, s: [1, b.span(0.35, 1.5), 1] }
  }), { fine: true, noShadow: true })

  // The winding channel, from the upper collar down into the ring.
  const top = full ? 62 : 50
  const turns = full ? 2.75 : 2
  const start = rnd() * TAU
  const way = (t: number): P3 => {
    const y = top - (top - 27.4) * t
    const r = 8.7 + 4.35 * Math.pow(t, 2.6)
    return on(start + turns * TAU * t, r, y)
  }
  const n = b.pick(110, 64)
  const line = Array.from({ length: 40 }, (_, i) => way(i / 39))
  const rail = (side: number, up: number): P3[] => line.map((q) => {
    const r = Math.hypot(q[0], q[2])
    return [q[0] * (1 + side / r), q[1] + up, q[2] * (1 + side / r)] as const
  })
  b.add('metal', sweep(line, () => 0.16, { steps: n, sides: 4, wide: 6.6 }))
  for (const s of [-0.98, 0.98]) b.add('metal', sweep(rail(s, 0.42), () => 0.16, { steps: n, sides: 4, wide: 0.7 }))
  b.add('stream', edgeFade(ribbon(Array.from({ length: n + 1 }, (_, i) => {
    const q = way(i / n)
    const r = Math.hypot(q[0], q[2])
    return { p: [q[0], q[1] + 0.38, q[2]] as const, side: [q[0] / r, 0, q[2] / r] as const, half: 0.86 }
  }), 4), 1.5))
  // What holds it: collars round the ice with arms out to the channel, and stays between.
  const collar = (y: number, r: number): void => {
    b.add('metal', lathe([[r, y - 0.5], [r + 0.22, y - 0.42], [r + 0.22, y - 0.12], [r + 0.4, y], [r + 0.22, y + 0.12], [r + 0.22, y + 0.42], [r, y + 0.5], [r - 0.2, y + 0.4], [r - 0.2, y - 0.4], [r, y - 0.5]], { sides: 48, crease: 0.4 }))
    b.many('trim', block(0.34, 0.34, 0.3, 0.1), around(24, (a): Place => {
      const [x, , z] = on(a, r + 0.42, 0)
      return { x, y, z, ry: a, rz: Math.PI / 4 }
    }), { fine: true, noShadow: true })
    for (const a of around(6, (v) => v, start)) b.add('metal', sweep([on(a, r - 0.1, y), on(a, r * 0.6, y - 1.1), on(a, 3, y - 3.6)], (t) => 0.2 + 0.12 * t, { steps: 8, sides: 6 }))
  }
  collar(top + 0.6, 8.9)
  collar((top + 27) / 2 + 2, 7.7)
  const stays: THREE.Matrix4[] = []
  for (let i = 1; i < turns * 10; i++) {
    const t = i / (turns * 10)
    const q = way(t)
    const r = Math.hypot(q[0], q[2])
    const inner: P3 = [q[0] * (5 / r), q[1] - 2.2 - (r - 8) * 0.7, q[2] * (5 / r)]
    const len = Math.hypot(q[0] - inner[0], q[1] - inner[1], q[2] - inner[2])
    stays.push(new THREE.Matrix4().compose(
      new THREE.Vector3((q[0] + inner[0]) / 2, (q[1] + inner[1]) / 2 - 0.1, (q[2] + inner[2]) / 2),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(q[0] - inner[0], q[1] - inner[1], q[2] - inner[2]).normalize()),
      new THREE.Vector3(1, len, 1)))
  }
  b.many('metal', block(0.24, 1, 0.24, 0.05), stays, { fine: true })
  // The spring: water welling from the ice at the collar.
  b.add('stream', edgeFade(ribbon(Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    const q = way(0)
    const a = Math.atan2(q[0], q[2])
    return { p: on(a, 3.3 + 5.4 * t * t, top + 11 - 10.6 * Math.pow(t, 0.8)), side: [Math.cos(a), 0, -Math.sin(a)] as const, half: 0.45 + 0.35 * t }
  }), 4), 0.95))

  if (full) {
    // The halo: a silver ring of tide marks, and shards that never came down.
    const y = 76
    const ring = b.moving([
      ['metal', lathe([[9.1, -0.22], [9.6, -0.16], [9.6, 0.16], [9.1, 0.22], [8.95, 0], [9.1, -0.22]], { sides: 72, crease: 0.4 })],
      ...around(24, (a, i) => ['glow', block(i % 3 ? 0.7 : 0.24, 0.1, i % 3 ? 0.16 : 0.42, 0.03).applyMatrix4(at({ x: Math.sin(a) * 9.35, y: 0.2, z: Math.cos(a) * 9.35, ry: a }))] as const),
      ...around(12, (a) => ['trim', block(0.5, 1.5, 0.3, 0.12).applyMatrix4(at({ x: Math.sin(a) * 9.62, y: 0, z: Math.cos(a) * 9.62, ry: a }))] as const),
    ], { y })
    const shards = b.moving(around(11, (a) => ['glass', crystal(b.span(0.4, 0.75), b.span(2.6, 5.2), rnd, 4).applyMatrix4(at({ x: Math.sin(a) * b.span(7.6, 9.4), y: b.span(-4.5, 6), z: Math.cos(a) * b.span(7.6, 9.4), rx: b.span(-0.25, 0.25), rz: b.span(-0.25, 0.25), ry: rnd() * TAU }))] as const), { y: y + 1 })
    b.movers.push((t) => {
      ring.rotation.set(0.07 * Math.sin(t * 0.23), t * 0.11, 0.07 * Math.cos(t * 0.23), 'XZY')
      ring.position.y = y + 0.5 * Math.sin(t * 0.4)
      shards.rotation.y = -t * 0.05
      shards.position.y = y + 1 + 0.9 * Math.sin(t * 0.31 + 1)
    })
  }

  // Blue fires on the curb, spray, and the snow it makes of the air.
  const lamps = around(8, (a) => on(a, 17, 2.3))
  b.many('metal', lathe([[0.16, 0], [0.42, 0.06], [0.2, 0.2], [0.14, 0.7], [0.5, 1.05], [0.62, 1.3], [0.55, 1.32], [0.4, 1.15], [0.0, 1.1]], { sides: 14 }), lamps.map(([x, y, z]) => ({ x, y, z })), {})
  b.puffs({ count: 72, spots: lamps.map(([x, y, z]) => [x, y + 1.2, z, 0.28] as const), y: 0, rise: 1.3, life: 0.9, size: [0.34, 0.12], stretch: 1.6, colors: [0x7fd8ff, 0x2a9cff, 0x0b3bb0], bright: 1.5, alpha: 0.6, own: true, look: 1 }, { fine: true })
  for (const [x, y, z] of lamps) b.light(x, y + 1.6, z, 0x7fdcff, 9)
  b.light(0, 30, 0, 0x7fdcff, 40)
  b.puffs({ count: 90, spots: falls.map((a) => [...on(a, 15.2, 1.9), 1.1] as const), y: 0, rise: 3.4, life: 3.2, size: [0.8, 2.6], out: 1, wander: 0.6, colors: [0xffffff, 0xdcecf4, 0xc2d8e4], alpha: 0.3, look: 0, drift: 1.5 })
  b.puffs({ count: 46, ring: [9, 17], y: 27, tall: 2, rise: 2.5, life: 7, size: [1.6, 4], turn: 0.05, colors: [0xffffff, 0xe2eff6, 0xcadde8], alpha: 0.12, look: 0, drift: 3 })
  b.puffs({ count: 240, ring: [3, 19], y: full ? 78 : 60, tall: 26, rise: -52, life: 17, size: [0.09, 0.08], wander: 2.5, turn: 0.14, colors: [0xffffff, 0xf2f9ff, 0xe4f1ff], bright: 1.2, alpha: 0.85, look: 2, drift: 7 }, { fine: true })

  // Drifts of snow against the lowest step.
  for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU
    const g = new THREE.SphereGeometry(1, 14, 8, 0, TAU, 0, Math.PI / 2)
    bend(g, (v) => { v.multiplyScalar(1 + 0.25 * noise3(v.x * 1.5 + i, v.y, v.z * 1.5)) })
    b.add('ashlar', shadeSnow(g), { x: Math.sin(a) * 18.1, z: Math.cos(a) * 18.1, ry: a, s: [b.span(1.6, 3), b.span(0.3, 0.6), 0.75] }, { fine: true, noShadow: true })
  }

  b.round(0, 0, 18.9, 2.3, 24)
}

function shadeSnow(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.toNonIndexed()
  const n = out.getAttribute('position').count
  out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1.15), 3))
  return out
}

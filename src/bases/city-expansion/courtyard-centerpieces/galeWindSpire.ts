// Gale: The Turning Reed. A drum of pale limestone, a tapering cage of cedar over it, and round that two crowns of cloth
// sails that turn against each other; breaths of wind climb the spire and take leaves with them.
import * as THREE from 'three'
import type { BuildContext } from './build.ts'
import { breezes, motes, type Breath, type Mote } from './effects.ts'
import { Kit, around, bar, beam, block, lathe, paving, put, sail, sector, tint } from './kit.ts'
import { cedar, cloth, glow, metal, stone } from './materials.ts'

const TAU = Math.PI * 2
const LIME = 0xe2dccb

export function buildGaleWindSpire(c: BuildContext): void {
  const { root, palette: p, rnd } = c
  const mats = {
    lime: stone(p, { color: 0xfffaf0, sat: 0.14, rough: 0.86, top: 0x8f9470, topK: 0.22, grime: 0.6, bump: 1 }),
    cedar: cedar(p),
    brass: metal(p, { color: 0xd0a24e, rough: 0.27, tarnish: 0x5b6a50, tarnishK: 0.25 }),
    cloth: cloth(p, 0.05),
    lamp: glow(p, 0xffc46a, 1.5, 0.2),
  }
  type Mats = keyof typeof mats
  const kit = new Kit<Mats>()
  const plain = c.quality === 'low'
  const seg = c.pick(32, 40, 56)

  paving(kit, 'lime', rnd, 4.15, 6.6, 3, 1.05, 0xd2cdbf)
  // a ring of cedar boards let into the floor, a brass needle for each of the eight winds
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const g = new THREE.CylinderGeometry(0.001, i % 2 ? 0.13 : 0.2, i % 2 ? 0.8 : 1.25, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.08).rotateX(Math.PI / 2)
    const at = around(5.35, a, 0.066)
    kit.add('brass', g, put(at.x, at.y, at.z, a))
  }

  // --- three round steps, then the drum with its eight arches ---
  for (const [r0, r1, y, h, n] of [[2.6, 4.2, 0, 0.3, 20], [2.4, 3.75, 0.3, 0.28, 18], [0, 3.3, 0.58, 0.26, 14]] as const) {
    for (let i = 0; i < n; i++) {
      const g = sector(r0, r1, (i / n) * TAU + 0.003, ((i + 1) / n) * TAU - 0.003, h, 0.035, 2)
      kit.add('lime', tint(g, new THREE.Color(LIME).multiplyScalar(0.84 + rnd() * 0.2), 0.35, 0, h), put(0, y, 0))
    }
  }
  const DRUM = 0.84
  kit.add('lime', tint(lathe([[2.12, 0], [2.12, 3.1]], seg), 0xc9c2b0, 0.25, 0, 1.5), put(0, DRUM, 0))
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU
    // columns, with their feet and heads
    const at = around(2.62, a, DRUM)
    kit.add('lime', tint(lathe([
      [0.34, 0], [0.34, 0.12], [0.28, 0.18], [0.3, 0.25], [0.235, 0.33], [0.22, 1.2], [0.195, 2.02], [0.24, 2.06], [0.24, 2.12], [0.2, 2.16], [0.31, 2.34], [0.36, 2.38], [0.36, 2.5], [0, 2.5],
    ], c.pick(10, 12, 16)), LIME, 0.3, 0, 0.8), put(at.x, at.y, at.z))
    // the arch from this column to the next: voussoirs
    const b = (i / 8) * TAU
    const mid = around(2.5, b, DRUM + 2.42)
    const [R, n] = [0.78, 7]
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n - 0.5) * Math.PI
      const g = block(0.36 + (k === 3 ? 0.03 : 0), 0.34 + (k === 3 ? 0.12 : 0), 0.62 + (k === 3 ? 0.08 : 0), 0.03)
      kit.add('lime', tint(g, new THREE.Color(LIME).multiplyScalar(0.88 + rnd() * 0.16)), put(mid.x, mid.y, mid.z, b).multiply(put(Math.sin(t) * R, Math.cos(t) * R * 0.86, 0, 0, 0, -t)))
    }
    // in each arch a niche with a lamp behind a brass reed
    const lamp = around(2.16, b, DRUM + 1.35)
    kit.add('lamp', tint(new THREE.CapsuleGeometry(0.1, 0.55, 4, 8).scale(1, 1, 0.6), 0xffffff), put(lamp.x, lamp.y, lamp.z, b))
    for (const s of [-1, 0, 1]) {
      const reed = around(2.32, b + s * 0.075, DRUM + 0.55)
      kit.add('brass', bar([reed, reed.clone().setY(DRUM + 2.05 + (s ? 0 : 0.18))], 0.022, 1, 5))
    }
    kit.add('brass', lathe([[0.32, 0], [0.34, 0.03], [0.32, 0.06]], 12).scale(1, 1, 0.45), put(around(2.27, b).x, DRUM + 0.52, around(2.27, b).z, b))
  }
  // the cornice and the ledge the cage stands on
  kit.add('lime', tint(lathe([
    [2.3, 3.14], [2.98, 3.2], [2.98, 3.5], [3.06, 3.56], [3.06, 3.66], [3.28, 3.82], [3.36, 3.86], [3.36, 4.0], [3.3, 4.05], [2.4, 4.1], [2.4, 4.42], [2.32, 4.5], [0, 4.52],
  ], seg), LIME), put(0, DRUM - 0.2, 0))
  for (let i = 0; i < 32; i++) {
    const at = around(3.1, (i / 32) * TAU, DRUM + 3.5)
    kit.add('lime', tint(block(0.2, 0.17, 0.26, 0.025), LIME), put(at.x, at.y, at.z, (i / 32) * TAU))
  }

  // --- the cage: eight cedar posts leaning in, braced crosswise, brass collars ---
  const BASE = DRUM + 4.3
  const TOP = 14.4
  const cage = (y: number): number => 2.02 - 1.6 * Math.pow((y - BASE) / (TOP - BASE), 0.8)
  const floors = [BASE, 6.7, 8.5, 10.35, 12.3, TOP]
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU
    const next = a + TAU / 8
    for (let k = 0; k < floors.length - 1; k++) {
      const [y0, y1] = [floors[k], floors[k + 1]]
      const tone = new THREE.Color(0xffffff).multiplyScalar(0.82 + rnd() * 0.3)
      kit.add('cedar', tint(beam(around(cage(y0), a, y0 - 0.03), around(cage(y1), a, y1 + 0.03), 0.19 - k * 0.018, plain), tone))
      if ((i + k) % 2 === 0 || k < 1) kit.add('cedar', tint(beam(around(cage(y0) - 0.03, a, y0 + 0.08), around(cage(y1) - 0.03, next, y1 - 0.08), 0.075, plain), tone))
      else kit.add('cedar', tint(beam(around(cage(y0) - 0.03, next, y0 + 0.08), around(cage(y1) - 0.03, a, y1 - 0.08), 0.075, plain), tone))
      if (k) kit.add('cedar', tint(beam(around(cage(y0) + 0.02, a, y0), around(cage(y0) + 0.02, next, y0), 0.13, plain), tone))
    }
    const shoe = around(cage(BASE), a, BASE)
    kit.add('brass', block(0.3, 0.24, 0.3, 0.03), put(shoe.x, shoe.y + 0.1, shoe.z, a))
  }
  // the mast through its middle, turned, and the bearings the sails run on
  kit.add('cedar', tint(lathe([[0.2, BASE], [0.2, 9], [0.16, TOP], [0.12, 15.5], [0, 15.55]], 12), 0xd8c2a8))
  for (const [y, r] of [[7.35, 1.72], [11.35, 1.0]] as const) {
    kit.add('brass', lathe([[r - 0.02, -0.11], [r + 0.1, -0.08], [r + 0.1, 0.08], [r - 0.02, 0.11]], seg), put(0, y, 0))
    for (let i = 0; i < 8; i++) kit.add('cedar', beam(around(0.15, ((i + 0.5) / 8) * TAU, y), around(r, ((i + 0.5) / 8) * TAU, y), 0.09, plain))
  }
  // the crown: a cap of brass leaves, a lamp, a ringed ball
  kit.add('brass', lathe([[0.62, TOP - 0.05], [0.68, TOP + 0.04], [0.5, TOP + 0.16], [0.26, TOP + 0.44], [0.17, TOP + 0.9], [0.2, TOP + 0.95], [0.12, TOP + 1.05]], 20))
  kit.add('lamp', tint(new THREE.SphereGeometry(0.2, 14, 10), 0xffffff), put(0, 15.75, 0))
  kit.add('brass', bar([new THREE.Vector3(0, 15.9, 0), new THREE.Vector3(0, 17.4, 0)], 0.045, 1, 6, 0.2))

  // long pennants from the ledge, tied down to brass posts out on the steps
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * TAU
    const [low, high] = [around(3.9, a, 0.3), around(3.32, a, DRUM + 3.72)]
    kit.add('brass', bar([low.clone().setY(0.28), low.clone().setY(1.1)], 0.045, 1, 6))
    kit.add('brass', new THREE.SphereGeometry(0.08, 10, 8), put(low.x, 1.12, low.z))
    kit.add('cedar', bar([low.clone().setY(1.08), high], 0.012, 6, 4))
    const n = 5
    for (let k = 0; k < n; k++) {
      const t = 0.14 + (k / n) * 0.8
      const top = low.clone().setY(1.08).lerp(high, t + 0.07)
      const end = low.clone().setY(1.08).lerp(high, t - 0.07)
      const out = top.clone().lerp(end, 0.5).add(around(0.08, a)).add(new THREE.Vector3(Math.cos(a) * 0.7, -0.12, -Math.sin(a) * 0.7))
      kit.add('cloth', tint(sail(top, end, out, 0.08, 4), [0xf4efe2, 0xd9a441, 0x6f93ad][k % 3]))
    }
  }
  kit.build(root, mats, c.shadows, ['lamp'])

  // --- the two crowns of sails ---
  const crown = (name: string, y: number, hub: number, n: number, out: number, tall: number, way: 1 | -1, colors: readonly number[]): THREE.Group => {
    const g = new THREE.Group()
    g.name = name
    g.position.y = y
    const k = new Kit<Mats>()
    k.add('brass', lathe([[hub, -0.09], [hub + 0.13, -0.09], [hub + 0.17, 0], [hub + 0.13, 0.09], [hub, 0.09]], seg))
    k.add('cedar', tint(new THREE.TorusGeometry(hub + 0.1, 0.06, 6, seg).rotateX(Math.PI / 2), 0xffffff), put(0, tall, 0))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      const lead = a + way * 0.62
      // the spar out and up, a yard at its foot, the sail between them, stays to the ring above
      const [foot, tip] = [around(hub + 0.1, a, 0), around(out, a, tall * 0.62)]
      const [head, clew] = [around(hub + 0.1, a, tall), around(out * 0.86, lead, 0.12)]
      k.add('cedar', tint(bar([foot, foot.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, -0.12, 0)), tip], 0.075, 8, 7, 0.5), 0xffffff))
      k.add('cedar', tint(bar([foot, clew], 0.05, 1, 6, 0.6), 0xe8d8c4))
      k.add('cedar', tint(bar([foot, head], 0.045, 1, 6), 0xe8d8c4))
      k.add('cedar', tint(bar([head, tip], 0.013, 1, 4), 0xcdb893))
      k.add('cedar', tint(bar([tip, clew], 0.013, 1, 4), 0xcdb893))
      for (const e of [tip, clew]) k.add('brass', new THREE.SphereGeometry(0.075, 8, 6), put(e.x, e.y, e.z))
      const cuts = c.pick(6, 8, 11)
      const tone = colors[i % colors.length]
      const near = (v: THREE.Vector3): THREE.Vector3 => v.clone().lerp(clew, 0.03)
      k.add('cloth', tint(sail(near(foot).add(new THREE.Vector3(0, 0.12, 0)), near(tip), clew, way * out * 0.13, cuts), tone))
      // a smaller one set above it, between the head and the spar
      k.add('cloth', tint(sail(head.clone().lerp(tip, 0.04), tip.clone().lerp(head, 0.05), foot.clone().lerp(tip, 0.3).add(around(0.2, lead)), way * -out * 0.06, Math.max(4, cuts - 3)), 0xf6f1e4))
    }
    k.build(g, mats, c.shadows)
    root.add(g)
    return g
  }
  const low = crown('sails-low', 7.35, 1.84, 6, 5.1, 2.5, 1, [0xf3ecdc, 0xd7a03c])
  const high = crown('sails-high', 11.35, 1.12, 5, 3.3, 1.9, -1, [0xf3ecdc, 0x7fa3bb])
  // the vane over it all: three rings, one in the other
  const vane = new THREE.Group()
  vane.name = 'vane'
  vane.position.y = 16.55
  const rings = new Kit<Mats>()
  for (const [r, x, z] of [[0.62, 0, 0.35], [0.5, 1.2, 0], [0.38, 0.5, 1.1]] as const) rings.add('brass', new THREE.TorusGeometry(r, 0.024, 6, c.pick(24, 32, 44)), put(0, 0, 0, 0, x, z))
  rings.build(vane, mats, c.shadows)
  root.add(vane)

  c.onMove((t) => {
    // they breathe with the wind: never a dead, even turning
    low.rotation.y = -(t * 0.34 + 0.22 * Math.sin(t * 0.37))
    high.rotation.y = t * 0.55 + 0.25 * Math.sin(t * 0.29 + 1)
    vane.rotation.set(0.25 * Math.sin(t * 0.6), t * 0.9, 0.2 * Math.cos(t * 0.5))
  })

  // --- the wind ---
  const list: Breath[] = Array.from({ length: c.pick(5, 7, 9) }, (_, i) => ({
    a: (i * TAU) / 4.236, r0: 4.6 + (i % 3) * 0.5, r1: 1.7 + (i % 2) * 1.5, y0: 0.7 + (i % 3) * 0.7, y1: 14 + (i % 4) * 1.3, turns: 1.15 + (i % 3) * 0.3, w: 0.42 + (i % 3) * 0.17,
  }))
  root.add(breezes(p, list, c.pick(48, 72, 96)))
  const leaves: Mote[] = Array.from({ length: c.pick(34, 64, 110) }, () => ({
    x: 0, y: 0.3 + rnd() * 2, z: 0, vx: 0.55 + rnd() * 0.5, vy: 0.9 + rnd() * 1.1, vz: 4 + rnd() * 2.2, size: 0.075 + rnd() * 0.06, life: 7 + rnd() * 6,
  }))
  root.add(motes(p, 'leaf', rnd, leaves, 7, 20))
  c.lamp(0, 2.3, 0, 6, 0xffcf87, 0.8)
  c.lights.push({ x: 0, y: 2.2, z: 2.6, color: 0xffdf9e, radius: 6 }, { x: 0, y: 15.8, z: 0, color: 0xffe9b8, radius: 8 })
}

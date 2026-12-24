// The six buildings. Each is put together from storeys, roofs and fittings; its front looks along +Z and its
// middle stands on the ground at the origin.
import type { PrefabId } from './spec.ts'
import {
  awning, banner, barrel, bench, between, chimney, crate, hangingSign, lantern, mix, planter, railing,
  sack, stoneLantern, table, urn,
} from './fittings.ts'
import { dormer, finial, pentRoof, roof, skirtRoof } from './roofs.ts'
import { balconyAt, band, entrance, order, plinth, roofOver, solid, storey, usualBays, type Bay, type Works } from './storeys.ts'

/** Wares and stores left beside a wall: a crate or two, a barrel, a sack. `x` runs `dir` along the ground. */
function stores(s: Works, x: number, z: number, dir: number): void {
  const { r } = s
  const a = between(r, 0.62, 0.76)
  crate(s, x, 0, z, a, between(r, -0.2, 0.2))
  if (r() < 0.7) crate(s, x + dir * 0.05, a, z, a * 0.72, between(r, -0.5, 0.5))
  barrel(s, x + dir * 0.85, 0, z + 0.05, between(r, 0.95, 1.08))
  if (r() < 0.6) sack(s, x + dir * 1.45, 0, z + 0.12, 0.27)
  solid(s, x + dir * 0.4, z, 1.9, 0.9, 0.9)
}

function merchantHouse(s: Works): void {
  const { k, flip, spec, r } = s
  const w = 7.8 + between(r, -0.2, 0.3)
  const d = 8.8
  const top = 0.55
  const h = 3.35
  plinth(s, 0, 0, w, d, top)
  const front = order(s, spec.variant === 2 ? ['wide', 'door', 'shop'] : ['shop', 'door', 'shop'])
  const mid = storey(s, 0, 0, top, { w, d, h, wall: 'plaster', front, ground: true, back: ['cross', 'door', 'cross'], joists: true, windows: { sill: 'stone' } })
  const doorX = mid[1]
  entrance(s, doorX, d / 2, d / 2 + 0.62, top, 1.5, 2.4, 'wood')
  k.at(0, top, d / 2, 0, () => front.forEach((b, i) => b === 'shop' && awning(s, mid[i], 2.7, 2.36, 1.5)))
  let y = top + h
  for (let f = 1; f < spec.floors; f++) {
    // Each floor juts out a little over the one below.
    const out = Math.min(f, 2) * 0.36
    const fw = w + out
    const fd = d + out
    const fh = 2.95
    band(s, 0, 0, y, fw, fd, false)
    const shown: Bay[] = f === 1 ? ['window', 'tall', 'window'] : f === spec.floors - 1 && spec.floors > 2 ? ['window', 'wide', 'window'] : ['cross', 'wide', 'cross']
    storey(s, 0, 0, y + 0.1, { w: fw, d: fd, h: fh, wall: 'plaster', front: order(s, shown), joists: f < spec.floors - 1, windows: { sill: 'flowers', shutters: true } })
    if (f === 1) balconyAt(s, 0, fd / 2, y + 0.18, 3.3, 1.25)
    k.at(0, 0, fd / 2, 0, () => f === 1 && hangingSign(s, flip * (fw / 2 - 0.5), y + 1.5))
    y += fh + 0.1
  }
  const rw = w + Math.min(spec.floors - 1, 2) * 0.36
  const rd = d + Math.min(spec.floors - 1, 2) * 0.36
  const ridge = roofOver(s, spec.variant === 1 ? 'hall' : spec.variant === 2 ? 'hip' : 'gable', 0, 0, rw, rd, y)
  s.smoke.push(chimney(s, flip * rw * 0.24, y - 0.2, -rd * 0.22, ridge - y + 0.35))
  stores(s, flip * -(w / 2 + 0.05), d / 2 + 1.15, flip * 1)
  planter(s, flip * (w / 2 + 0.1), 0, d / 2 + 1.1, 0.34)
}

function guildhall(s: Works): void {
  const { k, t, flip, spec, r } = s
  const w = 12.4
  const d = 8.4
  const top = 0.6
  const h = 3.8
  const wingW = 5
  const wingD = 10.4
  const wingX = flip * -(w / 2 - wingW / 2 + 0.3)
  const wingZ = 1.2
  plinth(s, 0, 0, w, d, top)
  plinth(s, wingX, wingZ, wingW, wingD, top)
  const mid = storey(s, 0, 0, top, { w, d, h, wall: 'stone', front: order(s, ['blank', 'blank', 'window', 'door', 'window']), ground: true, joists: true })
  storey(s, wingX, wingZ, top, { w: wingW, d: wingD, h, wall: 'stone', front: ['gate'], ground: true, joists: true })
  const doorAt = flip > 0 ? 3 : 1
  // The workshop's ramp and the hall's own steps.
  const front = wingZ + wingD / 2
  k.face('stone', [[wingX - 1.7, top - 0.02, front + 0.6], [wingX + 1.7, top - 0.02, front + 0.6], [wingX + 1.7, -0.05, front + 2.3], [wingX - 1.7, -0.05, front + 2.3]], [0, 1, 0], t.stone)
  for (const e of [-1, 1]) {
    k.face('stone', [[wingX + e * 1.7, top - 0.02, front + 0.6], [wingX + e * 1.7, -0.05, front + 2.3], [wingX + e * 1.7, -0.3, front + 0.6]], [e, 0, 0], t.stoneDark)
    k.box('stone', wingX + e * 1.95, -0.3, front + 0.95, 0.42, 1.2, 0.5, t.stoneDark, { bevel: 0.05 })
  }
  solid(s, wingX, front + 1.45, 4.3, 1.7, top)
  entrance(s, mid[doorAt], d / 2, d / 2 + 0.62, top, 1.5, 2.4, 'stone')
  k.at(0, top, d / 2, 0, () => {
    pentRoof(s, mid[doorAt], 3.62, 3.1, 1.35, 0.5)
    for (const e of [-1, 1]) k.bar('wood', [[mid[doorAt] + e * 1.42, 2.05, 0.05], [mid[doorAt] + e * 1.42, 2.3, 0.4], [mid[doorAt] + e * 1.42, 2.86, 1.05]], 0.13, 0.15, t.timber, { bevel: 0.03 })
  })
  let y = top + h
  for (let f = 1; f < spec.floors; f++) {
    const fh = 3
    band(s, 0, 0, y, w + 0.2, d + 0.2, f === 1)
    band(s, wingX, wingZ, y, wingW + 0.2, wingD + 0.2, f === 1)
    storey(s, 0, 0, y + 0.1, { w: w + 0.2, d: d + 0.2, h: fh, wall: 'plaster', front: order(s, ['blank', 'blank', 'window', 'wide', 'window']), windows: { shutters: spec.variant !== 2, sill: 'stone' }, joists: true })
    storey(s, wingX, wingZ, y + 0.1, { w: wingW + 0.2, d: wingD + 0.2, h: fh, wall: 'plaster', front: f === 1 ? ['cross', 'tall', 'cross'] : ['wide', 'wide'], windows: { sill: 'stone' }, joists: true })
    if (f === 1) balconyAt(s, wingX, wingZ + wingD / 2 + 0.1, y + 0.18, 3.9, 1.2)
    y += fh + 0.1
  }
  const ridge = roofOver(s, spec.variant === 1 ? 'hall' : spec.variant === 2 ? 'hip' : 'gable', 0, 0, w + 0.2, d + 0.2, y)
  const wing = roofOver(s, 'gable', wingX, wingZ, wingW + 0.2, wingD + 0.2, y)
  // Garrets over the hall's front, away from the wing.
  if (spec.variant !== 2) for (const q of [0.4, 3.6]) dormer(s, flip * q, y, d / 2 - 0.25)
  // The hoist, out from the wing's gable.
  const hz = wingZ + wingD / 2
  const hy = y + (wing - y) * 0.36
  k.bar('wood', [[wingX, hy, hz - 0.3], [wingX, hy, hz + 1.9]], 0.2, 0.24, t.timber, { bevel: 0.04, ends: true })
  if (!k.far) {
    k.bar('wood', [[wingX, hy - 0.9, hz + 0.12], [wingX, hy - 0.1, hz + 1.1]], 0.13, 0.14, t.timber, { bevel: 0.03 })
    k.lathe('metal', wingX, hy - 0.42, hz + 1.65, [[0, 0], [0.12, 0.03], [0.12, 0.17], [0.05, 0.2], [0.05, 0.3]], 8, t.metal)
    k.bar('cloth', [[wingX, hy - 1.9, hz + 1.65], [wingX, hy - 0.4, hz + 1.65]], 0.04, 0.04, 0xa68c5e)
    k.box('wood', wingX, hy - 2.5, hz + 1.65, 0.62, 0.55, 0.62, mix(t.timber, 0xe0c090, 0.4), { bevel: 0.03, under: true })
  }
  s.smoke.push(chimney(s, flip * w * 0.36, y - 0.3, -d * 0.18, ridge - y + 0.6, 1.1))
  if (spec.variant !== 1) s.smoke.push(chimney(s, flip * w * 0.05, y - 0.3, -d * 0.26, ridge - y + 0.4))
  k.at(0, 0, d / 2 + 0.1, 0, () => hangingSign(s, flip * (w / 2 - 0.45), top + h + 1.4))
  stores(s, flip * (w / 2 - 0.4), d / 2 + 1.2, flip * -1)
  // Timber stacked against the side wall.
  const sx = flip * (w / 2 + 1.05)
  for (let i = 0; i < (k.far ? 1 : 9); i++) {
    const row = i < 4 ? 0 : i < 7 ? 1 : 2
    const n = i - [0, 4, 7][row]
    k.bar('wood', [[sx + (n - (3 - row) / 2) * 0.27, 0.14 + row * 0.23, -2.2 + between(r, -0.15, 0.15)], [sx + (n - (3 - row) / 2) * 0.27, 0.14 + row * 0.23, 1 + between(r, -0.15, 0.15)]], 0.25, 0.25, mix(t.timber, 0xe6c898, 0.45), { bevel: 0.08, ends: true })
  }
  solid(s, sx, -0.6, 1.2, 3.5, 0.8)
}

function barracks(s: Works): void {
  const { k, t, flip, spec } = s
  const w = 15.4
  const d = 7.4
  const top = 0.6
  const h = 3.4
  plinth(s, 0, 0, w, d, top)
  const mid = storey(s, 0, 0, top, {
    w, d, h, wall: 'stone', ground: true,
    front: ['slit', 'window', 'slit', 'door', 'slit', 'window', 'slit'], side: ['slit', 'window', 'slit'], back: ['slit', 'window', 'slit', 'window', 'slit', 'window', 'slit'],
  })
  entrance(s, 0, d / 2, d / 2 + 0.62, top, 1.5, 2.4, 'stone')
  // Buttresses between the bays, stepped back as they rise.
  const bay = mid[1] - mid[0]
  for (const x of [-w / 2 + 0.35, -2.5 * bay, -1.5 * bay, 1.5 * bay, 2.5 * bay, w / 2 - 0.35]) {
    for (const side of [1, -1]) {
      const z = side * (d / 2)
      k.box('stone', x, top, z + side * 0.24, 0.62, 1.5, 0.48, t.stoneDark, { bevel: 0.06 })
      k.box('stone', x, top + 1.5, z + side * 0.15, 0.54, 1.1, 0.3, t.stoneDark, { bevel: 0.08 })
    }
  }
  let y = top + h
  for (let f = 1; f < spec.floors; f++) {
    const fh = 3
    band(s, 0, 0, y, w + 0.3, d + 0.3, f === 1)
    const front: Bay[] = f === 1 ? ['window', 'tall', 'window', 'window', 'window', 'tall', 'window'] : ['window', 'cross', 'window', 'wide', 'window', 'cross', 'window']
    const mids = storey(s, 0, 0, y + 0.1, { w: w + 0.3, d: d + 0.3, h: fh, wall: f === 1 ? 'boards' : 'plaster', front, joists: true, windows: { sill: 'none', hood: f > 1 } })
    if (f === 1) balconyAt(s, 0, d / 2 + 0.15, y + 0.18, w - 1.2, 1.35)
    else k.at(0, 0, d / 2 + 0.15, 0, () => [1, 5].forEach((i) => banner(s, mids[i], y + 2.7, 1.1, 2.3)))
    y += fh + 0.1
  }
  const kind = spec.variant === 1 ? 'hip' : spec.variant === 2 ? 'gable' : 'hall'
  const ridge = roofOver(s, kind, 0, 0, w + 0.3, d + 0.3, y)
  for (const x of [-4.6, 0, 4.6]) dormer(s, x, y, d / 2 - 0.3, 1.6)
  // The louvred lantern on the ridge that lets out the smoke of the hall fire.
  const ly = ridge - 0.35
  k.box('wood', 0, ly, 0, 1.5, 1.15, 1.5, t.joinery)
  if (!k.far) {
    for (const [a, yaw] of [[0, 0], [1, Math.PI / 2], [2, Math.PI], [3, -Math.PI / 2]]) {
      k.at(0, ly, 0, yaw, () => {
        for (let i = 0; i < 4; i++) k.box('wood', 0, 0.42 + i * 0.17, 0.78, 1.3, 0.05, 0.12, mix(t.timber, 0xffffff, a % 2 ? 0.1 : 0.05), { under: true })
        k.box('wood', -0.75, 0, 0.75, 0.16, 1.2, 0.16, t.timber, { bevel: 0.03 })
      })
    }
  }
  k.at(0, 0, 0, 0, () => roof(s, 'spire', 1.5, 1.5, ly + 1.15, 0.45))
  s.smoke.push([0, ly + 1, 0])
  s.smoke.push(chimney(s, flip * w * 0.33, y - 0.3, -d * 0.2, ridge - y + 0.5, 1))
  // Spears and shields racked by the door, a training post, a bench.
  const rx = flip * -4.4
  const rz = d / 2 + 1.05
  if (!k.far) {
    for (const e of [-1, 1]) k.box('wood', rx + e * 1.05, 0, rz, 0.13, 1.25, 0.13, t.timber, { bevel: 0.02 })
    for (const q of [0.42, 1.08]) k.box('wood', rx, q, rz, 2.3, 0.09, 0.16, t.timber, { bevel: 0.02, under: true })
    for (let i = 0; i < 6; i++) {
      const x = rx - 0.85 + i * 0.34
      k.bar('wood', [[x, 0.02, rz + 0.2], [x, 2.05, rz + 0.03]], 0.045, 0.045, mix(t.timber, 0xffffff, 0.25))
      k.at(x, 2.05, rz + 0.03, 0, () => k.plate('metal', [[-0.03, 0], [0.03, 0], [0.075, 0.12], [0, 0.38], [-0.075, 0.12]], 0, 0.03, 0xb9bfc4))
    }
    for (const e of [-0.5, 0.5]) {
      k.at(rx + e, 0.72, rz + 0.26, 0, () => {
        const ring = Array.from({ length: 12 }, (_, i): [number, number] => [Math.sin((i / 12) * Math.PI * 2) * 0.36, Math.cos((i / 12) * Math.PI * 2) * 0.36])
        k.plate('wood', ring, 0, 0.06, t.cloth)
        k.plate('metal', ring.map(([a, b]): [number, number] => [a * 0.32, b * 0.32]), 0.02, 0.09, t.metal)
      })
    }
  }
  solid(s, rx, rz + 0.05, 2.5, 0.7, 1.2)
  bench(s, flip * 4.2, 0, d / 2 + 1.1, 2)
  solid(s, flip * 4.2, d / 2 + 1.1, 2, 0.4, 0.5)
}

function watchGate(s: Works): void {
  const { k, t, flip, spec } = s
  const tw = 5.6
  const tx = flip * -1.2
  const top = 0.7
  const ax = flip * 4
  const aw = 5.6
  const ad = 5
  plinth(s, tx, 0, tw, tw, top)
  plinth(s, ax, -0.2, aw, ad, top)
  // The tower: masonry that steps in at every floor.
  let y = top
  let w = tw
  for (let f = 0; f < spec.floors - 1; f++) {
    const h = f ? 3 : 3.5
    const wall = f < spec.floors - 2 || spec.variant === 2 ? 'stone' : 'plaster'
    storey(s, tx, 0, y, { w, d: w, h, wall, front: f ? ['slit', 'window', 'slit'] : ['blank', 'door', 'blank'], side: f ? ['slit', 'window', 'slit'] : ['slit', 'blank', 'slit'], back: ['slit', 'window', 'slit'], ground: f === 0, windows: { hood: f > 0 && f % 2 === 0, sill: 'stone' } })
    y += h
    if (f < spec.floors - 2) {
      band(s, tx, 0, y, w, w, true)
      y += 0.1
      w -= 0.3
    }
  }
  entrance(s, tx, tw / 2, tw / 2 + 0.62, top, 1.35, 2.4, 'stone')
  // Long banners either side of a high tower's door, hung clear of the cornice.
  if (spec.floors > 3) k.at(tx, 0, tw / 2 + 0.14, 0, () => [-1, 1].forEach((e) => banner(s, e * 2.05, top + 4.35, 0.92, 3)))
  // The faction's colours down the annex's side of the tower.
  k.at(tx + flip * (tw / 2 - 0.15 * Math.max(0, spec.floors - 3)), 0, 0, (flip * Math.PI) / 2, () => spec.floors > 3 && banner(s, 0, y - 1.05, 1.1, 1.9))
  // The lookout: a floor on brackets, open between its posts.
  const lw = w + 1.1
  if (!k.far) {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      k.at(tx, y, 0, yaw, () => {
        for (let i = 0; i < 5; i++) {
          const x = (i / 4 - 0.5) * (w - 0.3)
          k.bar('wood', [[x, -0.75, w / 2 + 0.04], [x, -0.42, w / 2 + 0.2], [x, -0.08, w / 2 + 0.55]], 0.16, 0.2, t.timber, { bevel: 0.03 })
        }
      })
    }
  }
  band(s, tx, 0, y + 0.05, lw - 0.1, lw - 0.1, false)
  y += 0.15
  const e = lw / 2 - 0.2
  k.at(tx, y, 0, 0, () => {
    railing(s, [[-e, 0, -e], [e, 0, -e], [e, 0, e], [-e, 0, e], [-e, 0, -e]], 1.05)
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        k.box('wood', a * e, 0, b * e, 0.28, 2.7, 0.28, t.timber, { bevel: 0.05 })
        if (k.far) continue
        k.bar('wood', [[a * e, 1.85, b * e], [a * (e - 0.75), 2.62, b * e]], 0.13, 0.15, t.timber, { bevel: 0.03 })
        k.bar('wood', [[a * e, 1.85, b * e], [a * e, 2.62, b * (e - 0.75)]], 0.13, 0.15, t.timber, { bevel: 0.03 })
      }
      k.bar('wood', [[-e - 0.2, 2.6, a * e], [e + 0.2, 2.6, a * e]], 0.24, 0.26, t.timber, { bevel: 0.04, ends: true })
      k.bar('wood', [[a * e, 2.6, -e - 0.2], [a * e, 2.6, e + 0.2]], 0.24, 0.26, t.timber, { bevel: 0.04, ends: true })
    }
    // The alarm bell.
    k.bar('wood', [[-e, 2.55, 0], [e, 2.55, 0]], 0.16, 0.18, t.timber)
    k.lathe('metal', 0, 1.35, 0, [[0.46, 0], [0.42, 0.08], [0.33, 0.35], [0.3, 0.68], [0.18, 0.88], [0.05, 0.93], [0.05, 1.15]], k.far ? 5 : 12, t.metal)
    for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) lantern(s, a * (e - 0.1), 2.4, b * (e - 0.55), 0.8)
  })
  roofOver(s, 'spire', tx, 0, lw - 0.1, lw - 0.1, y + 2.7, t.eaves * 0.8)
  // The guards' annex.
  let y2 = top
  for (let f = 0; f < 2; f++) {
    const h = f ? 2.8 : 3.2
    storey(s, ax, -0.2, y2, { w: aw, d: ad, h, wall: f ? 'plaster' : 'stone', front: f ? ['window', 'cross', 'window'] : ['window', 'window'], side: ['cross', 'window'], ground: !f, joists: !!f, windows: { shutters: !!f, sill: f ? 'flowers' : 'stone' } })
    y2 += h
    if (!f) band(s, ax, -0.2, y2, aw + 0.1, ad + 0.1, true)
  }
  const ridge = roofOver(s, spec.variant === 1 ? 'hall' : spec.variant === 2 ? 'gable' : 'hip', ax, -0.2, aw, ad, y2)
  s.smoke.push(chimney(s, ax + flip * 1.5, y2 - 0.2, -1.2, ridge - y2 + 0.5))
  // The gate itself: two piers and a roofed beam over a way through, between the tower and the street wall.
  const edge = tx - flip * (tw / 2)
  const gap = 3.6
  const px = edge - flip * (gap + 1.05)
  k.box('stone', px, -0.5, 0, 1.3, 4.2, 1.5, t.stone, { bevel: 0.08 })
  k.box('stone', px, -0.5, 0, 1.6, 1.1, 1.8, t.stoneDark, { bevel: 0.08 })
  solid(s, px, 0, 1.6, 1.8, 3.7)
  const gx = (edge + px) / 2
  const span = Math.abs(edge - px)
  for (const q of [0, 0.62]) k.box('wood', gx, 3.35 + q, 0, span + 1.5, 0.34, q ? 0.5 : 0.62, t.timber, { bevel: 0.06, under: true })
  if (!k.far) {
    for (let i = 0; i < 7; i++) k.box('wood', gx + (i / 6 - 0.5) * (span - 0.6), 3.68, 0, 0.12, 0.3, 0.3, t.joinery)
    k.at(gx, 3.86, 0.36, 0, () => k.box('metal', 0, -0.22, 0, 1.1, 0.5, 0.08, t.metal, { bevel: 0.03, under: true }))
    for (const a of [-1, 1]) {
      // Its doors stand open, folded back.
      const hinge = gx + a * (gap / 2 + 0.1)
      k.box('wood', hinge, 0.05, -1.55, 0.12, 3.1, 1.6, t.joinery, { bevel: 0.03 })
      for (const q of [0.4, 1.6, 2.7]) k.box('metal', hinge - a * 0.075, q, -1.55, 0.04, 0.12, 1.5, mix(t.metal, 0x20180f, 0.4), { under: true })
      solid(s, hinge, -1.55, 0.2, 1.6, 3)
    }
  }
  k.at(gx, 0, 0, 0, () => roof(s, 'gable', span + 1.5, 0.9, 4.3, 0.75))
  lantern(s, gx - 0.9, 3.35, 0.1, 1.15)
  lantern(s, gx + 0.9, 3.35, 0.1, 1.15)
}

function tavern(s: Works): void {
  const { k, t, flip, spec, r } = s
  const w0 = 11.2
  const d0 = 8.6
  const top = 0.6
  const h = 3.95
  const deck = 2.5
  const front = d0 / 2
  plinth(s, 0, deck / 2 - 0.1, w0, d0 + deck - 0.4, top)
  const mid = storey(s, 0, 0, top, { w: w0, d: d0, h, wall: 'plaster', front: order(s, ['wide', 'wide', 'door', 'wide']), ground: true, windows: { sill: 'stone' } })
  const doorX = mid[flip > 0 ? 2 : 1]
  const edge = front + deck - 0.3 + 0.62
  entrance(s, doorX, front, edge, top, 1.6)
  // The veranda.
  const vz = front + deck - 0.25
  k.at(0, top, front, 0, () => {
    pentRoof(s, 0, 3.15, w0 + 0.7, deck + 0.55, 0.72)
    k.bar('wood', [[-w0 / 2, 2.32, deck - 0.25], [w0 / 2, 2.32, deck - 0.25]], 0.2, 0.24, t.timber, { bevel: 0.04, ends: true })
  })
  const posts = [-w0 / 2 + 0.15, doorX - 1.35, doorX + 1.35, w0 / 2 - 0.15]
  const open = flip > 0 ? [posts[0], (posts[0] + posts[1]) / 2, ...posts.slice(1)] : [...posts.slice(0, 3), (posts[2] + posts[3]) / 2, posts[3]]
  for (const x of open) {
    k.box('wood', x, top, vz, 0.24, 2.25, 0.24, t.timber, { bevel: 0.045 })
    if (k.far) continue
    k.box('stone', x, top, vz, 0.38, 0.2, 0.38, t.stoneDark, { bevel: 0.04 })
    for (const e of [-1, 1]) if (Math.abs(x + e * 0.6) < w0 / 2) k.bar('wood', [[x, top + 1.75, vz], [x + e * 0.5, top + 2.24, vz]], 0.1, 0.12, t.timber, { bevel: 0.02 })
  }
  k.at(0, top, vz, 0, () => {
    railing(s, [[posts[0], 0, -deck + 0.35], [posts[0], 0, 0], [posts[1], 0, 0]], 0.85)
    railing(s, [[posts[2], 0, 0], [posts[3], 0, 0], [posts[3], 0, -deck + 0.35]], 0.85)
    const n = k.far ? 3 : 9
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * (w0 - 0.6)
      if (Math.abs(x - doorX) > 0.75) lantern(s, x, 2.18, 0, i % 2 ? 0.78 : 0.95)
    }
  })
  // Tables for those who drink outside, on the long side of the door.
  const long = flip > 0 ? [posts[0], posts[1]] : [posts[2], posts[3]]
  for (const f of [0.28, 0.72]) {
    const x = long[0] + (long[1] - long[0]) * f
    table(s, x, top, front + 1.2)
    if (!k.far) for (const e of [-1, 1]) k.lathe('wood', x + e * 0.8, top, front + 1.2 + between(r, -0.15, 0.15), [[0.15, 0], [0.17, 0.05], [0.12, 0.2], [0.2, 0.42], [0.2, 0.47], [0, 0.47]], 8, t.joinery)
  }
  barrel(s, flip * (w0 / 2 - 0.65), top, front + 0.55, 1.05)
  barrel(s, flip * (w0 / 2 - 1.38), top, front + 0.5, 0.95)
  // Upper floors, each set back behind a roof of its own.
  let y = top + h
  let w = w0
  let d = d0
  for (let f = 1; f < spec.floors; f++) {
    const back = 0.72
    const foot = skirtRoof(s, w, d, y, back)
    w -= back * 2
    d -= back * 2
    const fh = 2.9 + (foot - y)
    // The wall starts at the ceiling below, so the roof meets it without a gap.
    const n = Math.max(3, Math.round(w / 2.5))
    const bays = Array.from({ length: n }, (_, i): Bay => (f === spec.floors - 1 && (i === 0 || i === n - 1) ? 'window' : 'wide'))
    const rise = foot - y
    k.box('plaster', 0, y - 0.1, 0, w, rise + 0.12, d, t.plaster)
    storey(s, 0, 0, foot, { w, d, h: fh - rise, wall: 'plaster', front: bays, side: usualBays(d, 'wide'), windows: { sill: f === 1 ? 'flowers' : 'stone' }, joists: true })
    k.at(0, 0, d / 2, 0, () => {
      if (f === 1) hangingSign(s, flip * (w / 2 - 0.25), foot + 2.3)
      if (spec.variant === 2) [-1, 1].forEach((e) => banner(s, (e * w * (n - 2)) / (2 * n), foot + 2.6, 0.62, 1.9))
    })
    if (!k.far) for (const e of [-1, 1]) lantern(s, e * (w / 2 + 0.45), foot + fh - rise - 0.25, d / 2 + 0.45, 0.9)
    y = foot + fh - rise
  }
  const ridge = roofOver(s, spec.variant === 1 ? 'gable' : 'hall', 0, 0, w, d, y)
  for (const e of [-1, 1]) dormer(s, e * w * 0.19, y, d / 2 - 0.3, 1.35, 1.15, 2.8)
  s.smoke.push(chimney(s, flip * -w0 * 0.36, top + h - 0.4, -d0 * 0.34, Math.min(4.4, ridge - top - h + 0.6), 1.05))
  planter(s, doorX - 1.75, 0, edge + 0.95, 0.36)
  planter(s, doorX + 1.75, 0, edge + 0.95, 0.36)
}

function shrine(s: Works): void {
  const { k, t, flip, spec } = s
  const size = 13.6
  const half = size / 2
  const gate = 3.4
  const front = half
  // The paved court and its wall.
  k.box('stone', 0, -0.5, 0, size, 0.56, size, mix(t.stone, 0xffffff, 0.08))
  if (!k.far) {
    for (let i = 0; i < 9; i++) k.box('stone', 0, 0.04, front - 0.4 - i * 0.62, 1.7, 0.05, 0.56, mix(t.stoneDark, 0xffffff, i % 2 ? 0.2 : 0.1), { bevel: 0.02 })
  }
  const run = (x: number, z: number, len: number, yaw: number): void => {
    k.at(x, 0, z, yaw, () => {
      k.shade = (y) => 0.72 + 0.28 * Math.min(1, Math.max(0, y / 0.8))
      k.box('stone', 0, -0.5, 0, len, 0.95, 0.52, t.stoneDark, { bevel: 0.05 })
      k.box('plaster', 0, 0.45, 0, len, 1.1, 0.36, t.plaster)
      k.shade = null
      if (!k.far) {
        const n = Math.max(1, Math.round(len / 2.2))
        for (let i = 0; i <= n; i++) k.box('wood', (i / n - 0.5) * (len - 0.2), 0.42, 0, 0.18, 1.16, 0.46, t.timber, { bevel: 0.03 })
      }
      k.box('wood', 0, 1.5, 0, len, 0.12, 0.56, t.timber, { bevel: 0.03, under: true })
      for (const e of [-1, 1]) k.grid('roof', 1, 1, (u, f) => [(u - 0.5) * len, 1.62 + 0.3 * f, e * 0.46 * (1 - f)], (u, f) => [u * len, f * 0.55], [0, 1, e], t.roof)
      k.bar('roof', [[-len / 2, 1.94, 0], [len / 2, 1.94, 0]], 0.2, 0.16, t.ridge, { bevel: 0.05, ends: true })
      for (const e of [-1, 1]) k.face('plaster', [[e * (len / 2 - 0.01), 1.6, -0.42], [e * (len / 2 - 0.01), 1.6, 0.42], [e * (len / 2 - 0.01), 1.9, 0]], [e, 0, 0], t.plaster)
      solid(s, 0, 0, len, 0.52, 1.9)
    })
  }
  run(0, -half + 0.26, size, 0)
  run(-half + 0.26, 0, size - 1.04, Math.PI / 2)
  run(half - 0.26, 0, size - 1.04, Math.PI / 2)
  const stub = (size - gate) / 2 - 0.3
  for (const e of [-1, 1]) {
    run(e * (half - stub / 2), front - 0.26, stub, 0)
    // Gate posts on stone feet.
    const x = e * (gate / 2 + 0.05)
    k.box('stone', x, -0.4, front - 0.26, 0.72, 0.75, 1.5, t.stoneDark, { bevel: 0.06 })
    for (const z of [-0.45, 0.45]) k.box('wood', x, 0.35, front - 0.26 + z, 0.28, 2.75, 0.28, t.timber, { bevel: 0.05 })
    solid(s, x, front - 0.26, 0.72, 1.5, 3)
    lantern(s, e * 1.05, 2.86, front + 0.2, 1)
  }
  for (const z of [-0.45, 0.45]) k.box('wood', 0, 2.86, front - 0.26 + z, gate + 1.3, 0.26, 0.24, t.timber, { bevel: 0.05, under: true })
  if (!k.far) k.box('metal', 0, 2.72, front + 0.34, 1, 0.5, 0.06, t.metal, { bevel: 0.03, under: true })
  k.at(0, 0, front - 0.26, 0, () => roof(s, spec.variant === 1 ? 'hip' : 'gable', gate + 1, 1.3, 3.1, 0.75))
  // The hall, one roof over another.
  const cz = -1.5
  const top = 0.85
  let w = 5.8
  const base = w
  plinth(s, 0, cz, w, w, top)
  let y = top
  for (let f = 0; f < spec.floors; f++) {
    const h = f ? 2.05 : 3.2
    storey(s, 0, cz, y, { w, d: w, h, wall: 'plaster', front: f ? ['wide', 'wide'] : ['window', 'door', 'window'], side: f ? ['wide', 'wide'] : usualBays(w), back: f ? ['wide', 'wide'] : usualBays(w, 'cross'), ground: !f, joists: true, windows: { sill: 'none', lit: 0.92 } })
    y += h
    if (f < spec.floors - 1) {
      const back = 0.48
      let foot = 0
      k.at(0, 0, cz, 0, () => (foot = skirtRoof(s, w, w, y, back, t.eaves)))
      if (!k.far) for (const a of [-1, 1]) lantern(s, a * (w / 2 + 0.55), y - 0.3, cz + w / 2 + 0.55, 0.7)
      w -= back * 2
      k.box('plaster', 0, y - 0.1, cz, w, foot - y + 0.12, w, t.plaster)
      y = foot
    }
  }
  roofOver(s, spec.variant === 2 ? 'hall' : 'spire', 0, cz, w, w, y)
  entrance(s, 0, cz + base / 2, cz + base / 2 + 0.62, top, 1.35, 2.3, 'wood')
  // The court: lanterns by the path, an incense bowl, a basin, clipped shrubs.
  for (const e of [-1, 1]) {
    stoneLantern(s, e * 1.75, 0.06, front - 1.7, 1.05)
    solid(s, e * 1.75, front - 1.7, 0.7, 0.7, 1.9)
    planter(s, e * (half - 1.2), 0.06, front - 1.3, 0.42)
    planter(s, e * (half - 1.2), 0.06, -half + 1.3, 0.42)
  }
  const bx = flip * -4.7
  urn(s, bx, 0.06, 1.4, 0.62, t.metal)
  if (!k.far) for (const [a, b] of [[0, 0], [0.12, 0.1], [-0.1, 0.12]]) k.bar('wood', [[bx + a, 0.7, 1.4 + b], [bx + a * 1.3, 1.3, 1.4 + b]], 0.02, 0.02, 0x9c5a3a)
  solid(s, bx, 1.4, 1.2, 1.2, 1)
  s.smoke.push([bx, 1.4, 1.4])
  const wx = flip * 4.7
  k.box('stone', wx, 0.02, 1.4, 1.7, 0.62, 1.1, t.stoneDark, { bevel: 0.07 })
  k.box('stone', wx, 0.62, 1.4, 1.86, 0.12, 1.26, t.stone, { bevel: 0.04, under: true })
  k.face('metal', [[wx - 0.72, 0.755, 1], [wx + 0.72, 0.755, 1], [wx + 0.72, 0.755, 1.8], [wx - 0.72, 0.755, 1.8]], [0, 1, 0], 0x7fa3ae)
  solid(s, wx, 1.4, 1.9, 1.3, 0.8)
  if (spec.variant === 2) for (const e of [-1, 1]) finial(s, e * (half - 0.26), 1.95, front - 0.26, 0.7)
}

export const BUILDERS: Readonly<Record<PrefabId, (s: Works) => void>> = {
  'merchant-house': merchantHouse,
  'craftsman-guildhall': guildhall,
  'barracks-lodge': barracks,
  'watch-gate-annex': watchGate,
  'tavern-hall': tavern,
  'courtyard-shrine': shrine,
}

// Watchtowers and corner bastions. In its own frame a tower stands on the origin; +z is outside.
import type { FactionId } from '../../core/index.ts'
import type { V3 } from './kit.ts'
import { arrowLoop, banner, brazier, CAP, crack, CUT, grey, IRON, merlon, MERLON, rubble, smallDoor, solidBox, STONE, towerRoof, WOOD, type Site } from './parts.ts'

export interface TowerSpec {
  /** From the middle to the foot of a face. */
  radius: number
  /** From the yard to the platform. */
  height: number
  shape: 'round' | 'octagonal'
  /** A roofed lookout, or an open fighting platform. */
  crown: 'lookout' | 'open'
  /** A signal fire in the middle of an open platform. */
  fire: boolean
  /** Height of the wall walks that meet the tower on both sides, for the doors onto them; 0 for none. */
  walkDoors: number
  groundDoor: boolean
  banner: boolean
  id: string
  kind: 'tower' | 'bastion'
}

export const TOWER = { minRadius: 1.8, minHeight: 5, posts: 8, eaves: 2.75 } as const

export function drawTower(site: Site, spec: TowerSpec): void {
  const { kit, rnd, tier } = site
  const { radius: R, height: S } = spec
  const round = spec.shape === 'round'
  const sides = round ? 22 : 8
  const shaft = R - 0.32
  const out = R + 0.12
  const top = S + 1.05
  const rail = out - 0.42
  // face directions the eight sides look along; round towers use the same eight
  const face = (i: number): number => (i * Math.PI) / 4

  kit.drum(STONE, [[R, 0], [R, 0.85], [shaft + 0.05, 1.45], [shaft, S - 1.05], [out, S - 0.4], [out, top], [rail, top], [rail, S], [0, S]], sides, 1.5)
  // plinth moulding, string courses, coping
  const ring = (y: number, r: number, d: number): void => kit.drum(CUT, [[r - 0.06, y], [r + d * 0.6, y], [r + d, y + 0.07], [r + d, y + 0.16], [r, y + 0.26], [r - 0.06, y + 0.26]], sides, 9)
  ring(1.36, shaft + 0.04, 0.13)
  ring(S * 0.46, shaft, 0.1)
  ring(S * 0.74, shaft, 0.1)
  kit.drum(CAP, [[rail + 0.04, top + 0.12], [rail - 0.04, top + 0.06], [rail - 0.04, top - 0.03]], sides, 9)
  kit.drum(CAP, [[out - 0.02, top - 0.04], [out + 0.08, top - 0.02], [out + 0.08, top + 0.06], [out - 0.02, top + 0.12], [rail + 0.04, top + 0.12]], sides, 9)

  // corbels under the platform
  const nc = Math.round((Math.PI * 2 * shaft) / 0.95 / 8) * 8
  for (let i = 0; i < nc; i++) {
    const a = ((i + 0.5) / nc) * Math.PI * 2
    const off = round ? 0 : (((a + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8)
    const yaw = a - off
    const r = shaft / Math.cos(off)
    kit.piece('corbel', Math.sin(a) * r, S - 0.4, Math.cos(a) * r, yaw, [1, 1, 1.05], grey(rnd, 0.82, 1))
  }
  // long-and-short quoins up the corners of eight-sided towers
  if (!round) {
    const r = shaft / Math.cos(Math.PI / 8)
    const rows = Math.floor((S - 3) / 1.05)
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) * Math.PI) / 4
      for (let i = 0; i < rows; i++) {
        const y = 2.05 + i * 1.05
        if (Math.abs(y - S * 0.46) < 0.45 || Math.abs(y - S * 0.74) < 0.45) continue
        kit.piece('quoin', Math.sin(a) * (r - 0.12), y, Math.cos(a) * (r - 0.12), a, [(i + k) % 2 ? 0.46 : 0.62, 0.5, 0.34], grey(rnd, 0.8, 1))
      }
    }
  }

  // openings: loops climbing round the shaft, the ground door on the yard side, doors onto the walks
  const loops: readonly [number, number][] = [[0, 0.24], [1, 0.52], [-1, 0.52], [0, 0.8], [3, 0.6], [-3, 0.6], [4, 0.52]]
  loops.forEach(([i, t], k) => {
    const y = S * t
    if (y + 1.7 > S - 0.6 || (i === 0 && t > 0.5 && spec.banner)) return
    kit.at(Math.sin(face(i)) * (shaft + 0.01), y, Math.cos(face(i)) * (shaft + 0.01), face(i), () => arrowLoop(kit, k % 2 === 0))
  })
  if (spec.groundDoor) {
    kit.at(0, 0, -R + 0.02, Math.PI, () => smallDoor(kit, 1.15, 2.2))
    for (const s of [-1, 1]) kit.block(CUT, s * 0.95, -0.05, -R + 0.05, 0.35, 2.7, 0.35, 0.04)
    kit.block(CAP, 0, 2.6, -R + 0.05, 2.5, 0.2, 0.55, 0.05)
  }
  if (spec.walkDoors > 0 && spec.walkDoors + 2.3 < S - 0.5) {
    for (const s of [-1, 1]) kit.at(s * (shaft + 0.02), spec.walkDoors, 0, (s * Math.PI) / 2, () => smallDoor(kit, 1, 2.05))
  }
  if (spec.banner) kit.at(0, S - 1.35, shaft + 0.02, 0, () => banner(site, Math.min(1.5, shaft * 0.8), S * 0.42))

  if (spec.crown === 'open') {
    // two merlons to a side, a gap between each pair and its neighbours
    const mid = (out + rail) / 2
    const width = Math.min(1, (mid * Math.tan(Math.PI / 8)) / 0.98)
    for (let i = 0; i < 16; i++) {
      const a = round ? ((i + 0.5) / 16) * Math.PI * 2 : face(Math.floor(i / 2))
      const side = round ? 0 : (i % 2 ? 1 : -1) * mid * Math.tan(Math.PI / 8) * 0.5
      merlon(site, Math.sin(a) * mid + Math.cos(a) * side, top + 0.09, Math.cos(a) * mid - Math.sin(a) * side, a, width * 0.78, i % 2 === 0)
    }
    if (spec.fire) kit.at(0, S, 0, 0, () => brazier(kit, Math.min(1.25, R * 0.42)))
  } else lookout(site, spec, out, rail, sides)

  if (tier === 'scuffed') {
    rubble(site, -R, R, R - 0.4, Math.round(R * 5))
    for (let i = 0; i < 3; i++) kit.at(Math.sin(face(i - 1)) * (shaft + 0.02), 1.7, Math.cos(face(i - 1)) * (shaft + 0.02), face(i - 1), () => crack(site, 1.5 + rnd() * S * 0.35))
  }
  if (tier === 'fortified') {
    for (const y of [S * 0.34, S * 0.62]) kit.drum(IRON, [[shaft, y], [shaft + 0.055, y + 0.01], [shaft + 0.055, y + 0.2], [shaft, y + 0.21]], sides, 9)
  }

  solidBox(site, spec.id, spec.kind, [-R, R], [0, top], [-R, R])
  site.walkways.push({ id: `${spec.id}-platform`, kind: 'deck', from: { x: -rail, y: S, z: 0 }, to: { x: rail, y: S, z: 0 }, width: rail * 2 })
}

/** The roofed lookout: posts on the parapet, braced to a ring beam, a lamp within, the roof above. */
function lookout(site: Site, spec: TowerSpec, out: number, rail: number, sides: number): void {
  const { kit, tier } = site
  const S = spec.height
  const mid = (out + rail) / 2
  const g = spec.shape === 'round' ? 1 : 1 / Math.cos(Math.PI / 8)
  const beam = S + TOWER.eaves
  for (let i = 0; i < TOWER.posts; i++) {
    const a = ((i + 0.5) * Math.PI) / 4
    const on = (r: number, y: number, side: number): V3 => [Math.sin(a) * r + Math.cos(a) * side, y, Math.cos(a) * r - Math.sin(a) * side]
    kit.at(...on(mid * g, 0, 0), a, () => {
      kit.block(CUT, 0, S + 1.08, 0, 0.4, 0.2, 0.4, 0.05)
      kit.block(WOOD('y'), 0, S + 1.26, 0, 0.2, TOWER.eaves - 1.3, 0.2, 0.03)
    })
    // knee braces along both neighbouring sides of the ring beam
    for (const s of [-1, 1]) {
      const b = a + (s * Math.PI) / 8
      const to = (t: number): V3 => {
        const p = on(mid * g, 0, 0)
        const e: V3 = [Math.sin(b) * mid, 0, Math.cos(b) * mid]
        return [p[0] + (e[0] - p[0]) * t, 0, p[2] + (e[2] - p[2]) * t]
      }
      const lo = to(0.04)
      const hi = to(0.85)
      kit.bar(WOOD('y'), [[lo[0], beam - 0.75, lo[2]], [hi[0], beam - 0.08, hi[2]]], 0.065, 4)
    }
    // crenels: a low cut-stone merlon in the middle of each side
    const c = (i * Math.PI) / 4
    kit.at(Math.sin(c) * mid, S + 1.1, Math.cos(c) * mid, c, () => {
      const w = Math.min(MERLON.width, mid * 0.5)
      kit.block(CUT, 0, 0, 0, w, 0.42, 0.36, 0.05)
      if (tier === 'fortified') kit.block(WOOD('x'), 0, 0.45, 0.16, mid * 0.72, 0.5, 0.06, 0.015)
    })
  }
  kit.drum(WOOD('y', 0xe0d8d0), [[mid - 0.12, beam - 0.06], [mid + 0.12, beam - 0.06], [mid + 0.12, beam + 0.18], [mid - 0.12, beam + 0.18], [mid - 0.12, beam - 0.06]], 8, 9)
  // the watch lamp on its chain
  kit.bar(IRON, [[0, beam + 0.5, 0], [0, beam - 0.42, 0]], 0.018, 4)
  kit.drum({ slot: 'glow' }, [[0.12, beam - 0.98], [0.2, beam - 0.86], [0.2, beam - 0.6], [0.12, beam - 0.48]], 8)
  kit.drum(IRON, [[0, beam - 1.02], [0.24, beam - 1], [0.24, beam - 0.94], [0.1, beam - 0.94]], 8)
  kit.drum(IRON, [[0.1, beam - 0.5], [0.27, beam - 0.5], [0.1, beam - 0.36], [0, beam - 0.32]], 8)
  towerRoof(site, beam + 0.2, out + 0.62, sides === 8 ? 8 : 24)
}

export function checkTower(spec: TowerSpec, faction: FactionId): void {
  if (!(spec.radius >= TOWER.minRadius) || !Number.isFinite(spec.radius)) throw new RangeError(`${faction} tower: radius must be at least ${TOWER.minRadius} m, not ${spec.radius}`)
  if (!(spec.height >= TOWER.minHeight) || !Number.isFinite(spec.height)) throw new RangeError(`${faction} tower: height must be at least ${TOWER.minHeight} m, not ${spec.height}`)
}

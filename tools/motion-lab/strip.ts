/**
 * Dev tool: draws any role or clip of the motion library as a filmstrip of stick figures (no browser, no models), to
 * see at a glance whether a made clip stands, bends and strikes like a person.
 *
 *   node --experimental-strip-types tools/motion-lab/strip.ts out.svg [--n 9] [--pack file.glb] walk.f Kata_Sweep ...
 *   node tools/maps/svg-png.cjs out.svg out.png
 *
 * `Kata_Sweep@0.1-0.5` draws only those seconds of a clip.
 *
 * One row per name: seen from its right side on the left half, from the front three-quarter on the right half. Blue is
 * the figure's left, red its right. The ticks on the floor are half a metre apart and stand still in the world, so a
 * foot that stays on its tick does not slide. `all:<group>` draws every role of a group (move, defend, earth, water,
 * fire).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { readMotion } from '../../src/game/motion-glb.ts'
import { cutClip, samplePose, sampleRoot } from '../../src/game/motion-clip.ts'
import { buildLibrary, type LibrarySource } from '../../src/game/motion-library.ts'
import { makeJoints, makePose, placeJoints } from '../../src/game/motion-pose.ts'
import { quatTurn } from '../../src/game/motion-math.ts'
import { BONE, boneIndex, type RigRest } from '../../src/game/motion-rig.ts'
import { isRole, ROLES } from '../../src/game/motion-roles.ts'

const HERE = new URL('../../public/models/rigged/', import.meta.url)
const args = process.argv.slice(2)
const out = args.shift() ?? 'strip.svg'
let n = 9
const packs: string[] = []
const names: string[] = []
while (args.length) {
  const a = args.shift()!
  if (a === '--n') n = Number(args.shift())
  else if (a === '--pack') packs.push(args.shift()!)
  else if (a.startsWith('all:')) names.push(...ROLES.filter((r) => r.group === a.slice(4)).map((r) => r.id))
  else names.push(a)
}

const read = (p: string | URL) => {
  const b = readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const source = (from: LibrarySource['from'], p: string | URL): LibrarySource => {
  const m = read(p)
  return { from, rest: m.rest!, scale: m.scale, clips: m.clips }
}
const game = [source('game', new URL('captain_anims.glb', HERE)), source('game', new URL('bending_anims.glb', HERE))]
const lib = buildLibrary(game[0].rest, [...packs.map((p) => source('pack', p)), ...game])
const rest: RigRest = lib.rest

const CELL = 98
const ROW = 128
const PX = 58 // pixels a metre
const FLOOR = 112
const fingers = [boneIndex('middle_02_l'), boneIndex('middle_02_r')]
// bone chains: [bones, stroke, side]
const LIMBS: [number[], number, 'l' | 'r' | 'c'][] = [
  [[BONE.pelvis, BONE.spine2, BONE.spine3, BONE.neck], 13, 'c'],
  [[BONE.thighL, BONE.calfL, BONE.footL], 8, 'l'],
  [[BONE.thighR, BONE.calfR, BONE.footR], 8, 'r'],
  [[BONE.armL, BONE.foreL, BONE.handL, fingers[0]], 6, 'l'],
  [[BONE.armR, BONE.foreR, BONE.handR, fingers[1]], 6, 'r'],
]
const COLOR = { l: '#3b7dd8', r: '#d8493b', c: '#7d7d86' }

/** Seen from a camera standing in the direction (cx, cz) from the figure. */
function draw(j: ReturnType<typeof makeJoints>, ox: number, oy: number, cx: number, cz: number, travel: number[]): string {
  const see = (p: ArrayLike<number>, i: number): [number, number, number] => [ox + (p[i] * cz - p[i + 2] * cx) * PX, oy + FLOOR - p[i + 1] * PX, p[i] * cx + p[i + 2] * cz]
  let s = ''
  // floor ticks fixed in the world
  for (let k = -8; k <= 8; k++) {
    const sn = Math.sin(travel[3])
    const cs = Math.cos(travel[3])
    for (const [wx, wz] of cx === -1 ? [[0, k * 0.5]] : [[0, k * 0.5], [k * 0.5, 0]]) {
      const dx = wx - travel[0]
      const dz = wz - travel[2]
      const p = see([dx * cs - dz * sn, 0, dx * sn + dz * cs], 0)
      if (Math.abs(p[0] - ox) < CELL / 2 - 2) s += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="1.4" fill="${k === 0 ? '#111' : '#999'}"/>`
    }
  }
  s += `<line x1="${ox - CELL / 2 + 2}" x2="${ox + CELL / 2 - 2}" y1="${oy + FLOOR}" y2="${oy + FLOOR}" stroke="#bbb" stroke-width="1"/>`
  const parts: { z: number; s: string }[] = []
  for (const [chain, w, side] of LIMBS) {
    for (let k = 1; k < chain.length; k++) {
      const a = see(j.pos, chain[k - 1] * 3)
      const b = see(j.pos, chain[k] * 3)
      const z = (a[2] + b[2]) / 2
      const thick = w * (side === 'c' ? 1 : 1 - (k - 1) * 0.18)
      parts.push({ z, s: `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${COLOR[side]}" stroke-width="${thick.toFixed(1)}" stroke-linecap="round" stroke-opacity="0.92"/>` })
    }
  }
  // feet as a wedge: heel, toe
  for (const [foot, ball, side] of [[BONE.footL, BONE.ballL, 'l'], [BONE.footR, BONE.ballR, 'r']] as const) {
    const t = [0, 0, 0]
    const q = j.turn
    // toes run on from the ball joint along its own y; the heel lies under and behind the ankle
    quatTurn(t, 0, q, ball * 4, 0, 0.08, 0)
    const b = [j.pos[ball * 3], j.pos[ball * 3 + 1], j.pos[ball * 3 + 2]]
    const toe = see([b[0] + t[0], b[1] + t[1], b[2] + t[2]], 0)
    const back = [0, 0, 0]
    const f = [j.pos[foot * 3], j.pos[foot * 3 + 1], j.pos[foot * 3 + 2]]
    // under the ankle: away from the line ankle -> ball, square to the foot's side axis
    const side3 = [0, 0, 0]
    quatTurn(side3, 0, q, foot * 4, 1, 0, 0)
    const d = [b[0] - f[0], b[1] - f[1], b[2] - f[2]]
    const l = Math.hypot(d[0], d[1], d[2]) || 1
    for (let k = 0; k < 3; k++) d[k] /= l
    const u = [side3[1] * d[2] - side3[2] * d[1], side3[2] * d[0] - side3[0] * d[2], side3[0] * d[1] - side3[1] * d[0]]
    const sign = u[1] > 0 ? -1 : 1
    for (let k = 0; k < 3; k++) back[k] = f[k] + (u[k] * sign * 0.8 - d[k] * 0.75) * rest.ankle * 0.95
    const h = see(back, 0)
    const a = see(f, 0)
    const c = see(b, 0)
    parts.push({ z: a[2], s: `<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${h[0].toFixed(1)} ${h[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}L${toe[0].toFixed(1)} ${toe[1].toFixed(1)}L${c[0].toFixed(1)} ${(c[1] - 2).toFixed(1)}Z" fill="${COLOR[side]}" stroke="${COLOR[side]}" stroke-width="2.4" stroke-linejoin="round"/>` })
  }
  const head = [0, 0, 0]
  quatTurn(head, 0, j.turn, BONE.head * 4, 0, 0.1, 0)
  const nose = [0, 0, 0]
  // the head bone's own forward at rest is worked out once from the rest pose
  quatTurn(nose, 0, j.turn, BONE.head * 4, FACE[0], FACE[1], FACE[2])
  const hc = [0, 1, 2].map((k) => j.pos[BONE.head * 3 + k] + head[k])
  const hp = see(hc, 0)
  const np = see([hc[0] + nose[0] * 0.15, hc[1] + nose[1] * 0.15, hc[2] + nose[2] * 0.15], 0)
  parts.push({ z: hp[2], s: `<circle cx="${hp[0].toFixed(1)}" cy="${hp[1].toFixed(1)}" r="6.6" fill="#55555e"/><line x1="${hp[0].toFixed(1)}" y1="${hp[1].toFixed(1)}" x2="${np[0].toFixed(1)}" y2="${np[1].toFixed(1)}" stroke="#222" stroke-width="2.6"/>` })
  parts.sort((a, b) => a.z - b.z)
  return s + parts.map((p) => p.s).join('')
}

// which way of the head bone is forward: read off the rest pose
const FACE = [0, 0, 0]
{
  const p = makePose()
  p.rot.set(rest.turn)
  const j = placeJoints(makeJoints(), p, rest)
  const q = [-j.turn[BONE.head * 4], -j.turn[BONE.head * 4 + 1], -j.turn[BONE.head * 4 + 2], j.turn[BONE.head * 4 + 3]]
  quatTurn(FACE, 0, q, 0, 0, 0, 1)
}

const W = 110 + CELL * n * 2 + 14
let svg = ''
const pose = makePose()
const joints = makeJoints()
const root = [0, 0, 0, 0]
names.forEach((name, r) => {
  const [who, part] = name.split('@')
  const m = isRole(who) ? lib.get(who) : lib.named(who)
  const y = r * ROW
  if (r % 2) svg += `<rect x="0" y="${y}" width="${W}" height="${ROW}" fill="#f3f3f0"/>`
  if (!m) {
    svg += `<text x="4" y="${y + 20}" font-size="12" fill="#c00">${name}: no such clip</text>`
    return
  }
  const [from, to] = part ? part.split('-').map(Number) : [0, m.clip.duration]
  const c = part ? cutClip(m.clip, name, from, to) : m.clip
  svg += `<text x="4" y="${y + 18}" font-size="12.5" font-weight="700">${name.replace(/^BendWS_|^Bend_|^Kata_/, '')}</text>`
  svg += `<text x="4" y="${y + 34}" font-size="10.5" fill="#444">${c.duration.toFixed(2)} s ${c.loop ? 'loop' : ''}</text>`
  svg += `<text x="4" y="${y + 48}" font-size="10.5" fill="#444">strike ${m.strike.toFixed(2)}</text>`
  svg += `<text x="4" y="${y + 62}" font-size="10.5" fill="#444">${m.feet.speed.toFixed(2)} m/s @${Math.round((m.feet.heading * 180) / Math.PI)}</text>`
  sampleRoot(root, { ...c, loop: false }, c.duration)
  if (Math.hypot(root[0], root[2]) > 0.05 || Math.abs(root[3]) > 0.05) svg += `<text x="4" y="${y + 76}" font-size="10.5" fill="#444">L${root[0].toFixed(2)} F${root[2].toFixed(2)} ${Math.round((root[3] * 180) / Math.PI)}°</text>`
  for (let k = 0; k < n; k++) {
    const t = Math.min(c.duration - 1e-4, (c.duration * k) / (c.loop ? n : n - 1))
    samplePose(pose, c, t)
    sampleRoot(root, c, t)
    placeJoints(joints, pose, rest)
    for (let i = 1; i < joints.pos.length; i += 3) joints.pos[i] += root[1]
    const x = 110 + CELL * k + CELL / 2
    svg += draw(joints, x, y, -1, 0, root)
    svg += draw(joints, x + CELL * n + 14, y, -0.5, 0.866, root)
    const low = Math.min(joints.pos[BONE.footL * 3 + 1] - rest.ankle, joints.pos[BONE.footR * 3 + 1] - rest.ankle, joints.pos[BONE.ballL * 3 + 1] - rest.ball, joints.pos[BONE.ballR * 3 + 1] - rest.ball) * 100
    svg += `<text x="${x - CELL / 2 + 3}" y="${y + ROW - 5}" font-size="8.5" fill="#666">${t.toFixed(2)} ${low.toFixed(0)}cm</text>`
  }
})
const H = names.length * ROW
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif"><rect width="${W}" height="${H}" fill="#fdfdfb"/>${svg}</svg>`)
console.log(`${out}: ${names.length} rows, ${W} x ${H}`)

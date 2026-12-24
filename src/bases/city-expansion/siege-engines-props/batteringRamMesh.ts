// The battering ram: a roofed timber carriage on six wheels, a trunk with a forged head hung from its frame on ropes.
// It stands on y = 0 and strikes along +z; the caller moves and turns `group`, and the wheels turn with it.
import * as THREE from 'three'
import { createCityThemeKit, disposeThemeKit } from '../../city-details/theme-kits/index.ts'
import type { FactionId } from '../../core/index.ts'
import { Build, EngineMaterials, LIE, Wheels, costOf, disposeMeshes, pennant, type V3 } from './parts.ts'
import { RAM_SWING, joltAt, makeRam, stepRamSwing, strikeRam, type SiegeTier } from './rules.ts'

export const BATTERING_RAM = {
  length: 6.4,
  width: 2.9,
  height: 3.95,
  /** From the middle of the carriage to the head's tip as it lands: stop this far from the gate. */
  reach: 4.78,
} as const

export interface RamOptions {
  faction: FactionId
  tier?: SiegeTier
  /** The city kits' seed and picture size; use the walls' to share their pictures. */
  seed?: number
  textureSize?: number
}

export interface BatteringRam {
  readonly group: THREE.Group
  /** Haul back and strike; false while a blow is on its way. */
  strike(): boolean
  /** Each frame. True on the frame the head lands: damage, sound and `WallBreachDebris.hit` belong there. */
  update(dt: number): boolean
  /** Set the log from outside instead: -1 hauled back, 0 hanging, 1 at the gate (the Fortress Siege ram's `swing`). */
  pose(swing: number): void
  /** Where the head's tip is now, in the world. */
  tip(out: THREE.Vector3): THREE.Vector3
  info(): { triangles: number; calls: number; phase: string; angle: number }
  dispose(): void
}

const HINGE = 3
const LOG_Y = HINGE - RAM_SWING.rope
const HANGS = [-1.65, 1.65]
const LOG = 6.6
const FACE = 3.75

/** The forged head, its neck at z = 0 and its nose along +z, 0.63 m long in every style. */
function head(b: Build, f: FactionId, z: number, y: number): void {
  const at = (x: number, dy: number, dz: number): V3 => [x, y + dy, z + dz]
  b.rod(0.4, 0.43, 0.34, 'metal', at(0, 0, 0), [LIE, 0, 0], 16)
  b.hoop(0.42, 0.05, 'metal', at(0, 0, 0.16), undefined, 1.2)
  if (f === 'stone') {
    // a square maul with pyramid teeth
    b.box(0.78, 0.78, 0.36, 'metal', at(0, 0, 0.33), undefined, 0.85)
    for (const x of [-0.22, 0.22]) for (const h of [-0.22, 0.22]) b.add(new THREE.ConeGeometry(0.2, 0.14, 4), 'metal', at(x, h, 0.56), [LIE, Math.PI / 4, 0], 1.25)
    b.box(0.8, 0.07, 0.07, 'glow', at(0, 0.36, 0.33)).box(0.8, 0.07, 0.07, 'glow', at(0, -0.36, 0.33))
  } else if (f === 'flame') {
    // a horned beast's brow, coals behind its teeth
    b.rod(0.4, 0.2, 0.48, 'metal', at(0, 0, 0.39), [LIE, 0, 0], 8)
    b.pair((s) => {
      b.beam(at(s * 0.3, 0.22, 0.12), at(s * 0.56, 0.5, 0.2), 0.15, 'metal', 0.15, true, 1.2)
      b.add(new THREE.ConeGeometry(0.075, 0.36, 8), 'metal', at(s * 0.6, 0.62, 0.36), [0.95, 0, 0], 1.3)
      b.box(0.13, 0.07, 0.1, 'glow', at(s * 0.21, 0.17, 0.44), [0, s * 0.5, s * -0.35])
      b.add(new THREE.ConeGeometry(0.05, 0.2, 5), 'metal', at(s * 0.12, -0.24, 0.55), [Math.PI - 0.3, 0, 0], 1.4)
    })
    b.box(0.3, 0.07, 0.3, 'glow', at(0, -0.19, 0.42))
  } else if (f === 'tide') {
    // a ship's beak: three blades to a point, a crest over them
    b.add(new THREE.ConeGeometry(0.38, 0.5, 6), 'metal', at(0, 0, 0.38), [LIE, 0, 0], 1.1)
    for (let i = 0; i < 3; i++) b.box(0.06, 0.98 - i * 0.16, 0.16, 'metal', at(0, 0, 0.1 + i * 0.13), undefined, 1.25)
    b.pair((s) => b.box(0.5, 0.05, 0.22, 'metal', at(s * 0.3, 0, 0.17), [0, s * 0.45, 0], 1.25))
    b.add(new THREE.OctahedronGeometry(0.13), 'glow', at(0, 0.45, 0.2)).hoop(0.33, 0.03, 'glow', at(0, 0, 0.23))
  } else {
    // a falcon's stoop: a narrow point between swept wings
    b.add(new THREE.ConeGeometry(0.3, 0.5, 8), 'metal', at(0, 0, 0.38), [LIE, 0, 0], 1.2)
    b.pair((s) => {
      for (let i = 0; i < 3; i++) b.box(0.52 - i * 0.1, 0.035, 0.15, 'metal', at(s * (0.42 - i * 0.03), 0.2 - i * 0.13, 0.1 - i * 0.05), [0, s * 0.7, s * (0.45 - i * 0.2)], 1.3)
    })
    b.hoop(0.3, 0.03, 'glow', at(0, 0, 0.27))
  }
}

function carriage(b: Build): void {
  // the frame
  b.pair((s) => {
    b.box(0.26, 0.32, 6.2, 'timber', [s * 0.98, 0.86, 0])
    b.box(0.2, 0.22, 6.1, 'timber', [s * 0.98, 2.3, 0])
    for (const z of [-2.9, 2.9]) b.box(0.3, 0.36, 0.12, 'metal', [s * 0.98, 0.86, z])
    // push bars, worn by hands
    b.beam([s * 0.98, 1.02, -2.7], [s * 0.98, 1.12, -3.95], 0.13, 'timber', 0.13, true, 1.15)
  })
  b.beam([-1.3, 1.12, -3.8], [1.3, 1.12, -3.8], 0.12, 'timber', 0.12, true, 1.15)
  for (const z of [-2.75, -0.92, 0.92, 2.75]) {
    b.box(2.2, 0.22, 0.24, 'timber', [0, 0.62, z])
    b.pair((s) => {
      b.box(0.2, 1.5, 0.22, 'timber', [s * 0.98, 1.72, z])
      b.beam([s * 1.02, 2.32, z], [s * 0.05, 3.5, z], 0.16, 'timber', 0.18)
      b.box(0.27, 0.3, 0.27, 'metal', [s * 0.98, 1.1, z], undefined, 0.85)
      for (const y of [1.02, 1.18]) b.stud(0.03, [s * 1.12, y, z], [0, 0, -s * LIE])
    })
    // what the ropes hang from
    b.box(1.5, 0.18, 0.2, 'timber', [0, HINGE + 0.06, z])
  }
  b.pair((s) => {
    b.beam([s * 0.98, 1.05, -2.6], [s * 0.98, 2.2, -1.1], 0.13)
    b.beam([s * 0.98, 1.05, 2.6], [s * 0.98, 2.2, 1.1], 0.13)
    // the two beams the hinges sit on
    b.box(0.16, 0.18, 5.9, 'timber', [s * 0.4, HINGE + 0.02, 0])
    for (const z of HANGS) b.hoop(0.1, 0.035, 'metal', [s * 0.4, HINGE, z], [0, LIE, 0])
  })
  b.box(0.2, 0.22, 6.3, 'timber', [0, 3.5, 0])
}

const EAVE = [1.52, 2.2] as const
const RIDGE = 3.68

/** The roof that keeps arrows and fire off the crew: overlapping boards, wet hides over them, the faction's cloth. */
function roofing(b: Build, f: FactionId): void {
  const run = EAVE[0], rise = RIDGE - EAVE[1]
  const len = Math.hypot(run, rise), slope = Math.atan2(rise, run)
  const on = (s: number, d: number, off: number, z: number): V3 => [s * (Math.cos(slope) * d + Math.sin(slope) * off), RIDGE - Math.sin(slope) * d + Math.cos(slope) * off, z]
  const boards = 6
  b.pair((s) => {
    for (let i = 0; i < boards; i++) {
      const d = ((i + 0.5) / boards) * len
      // each board laps the one under it, none quite as long as the next
      b.box(len / boards + 0.07, 0.075, 6.5 + 0.12 * Math.sin(i * 2.3 + s), 'timber', on(s, d, 0.03 + 0.012 * (i % 2), 0.05 * Math.cos(i * 3.1)), [0, 0, -s * (slope - 0.05)], 0.95)
    }
    // hides, stiff and nailed down, each a little askew
    for (const [z, w, d, h] of [[-1.95, 1.5, 0.86, 1.35], [-0.2, 1.75, 0.98, 1.5], [1.7, 1.6, 0.84, 1.3]]) {
      b.box(h, 0.045, w, 'cloth', on(s, d, 0.105, z), [0, 0.05 * Math.sin(z * 3 + s), -s * (slope - 0.03)], 0.62)
      for (const a of [-1, 1]) for (const c of [-1, 1]) b.stud(0.035, on(s, d + a * h * 0.43, 0.125, z + c * w * 0.43), [0, 0, -s * slope])
    }
    // iron over the boards
    for (const z of [-3.05, -1.07, 0.78, 3.05]) {
      b.box(len + 0.06, 0.03, 0.13, 'metal', on(s, len / 2, 0.14, z), [0, 0, -s * slope])
      for (let i = 0; i < 5; i++) b.stud(0.032, on(s, ((i + 0.5) / 5) * len, 0.155, z), [0, 0, -s * slope])
    }
    // the war cloth under the eave
    for (let i = 0; i < 6; i++) {
      const z = -2.65 + i * 1.06
      b.box(0.03, 0.22, 1, 'cloth', [s * 1.47, 2.1, z], undefined, 1.25)
      b.add(pennant(1, 0.24), 'cloth', [s * 1.47, 2, z], undefined, 1.25)
    }
    b.box(0.06, 0.09, 6.4, 'metal', [s * 1.48, 2.2, 0], undefined, 1.15)
  })
  // the ridge
  b.box(0.3, 0.09, 6.66, 'metal', [0, RIDGE + 0.12, 0], undefined, 0.95)
  for (const z of [-3.25, 3.25]) {
    // bargeboards and the faction's sign over each end
    b.pair((s) => b.box(len + 0.12, 0.2, 0.09, 'timber', on(s, len / 2, -0.02, z), [0, 0, -s * slope], 0.7))
    const y = RIDGE + 0.1
    if (f === 'stone') b.box(0.34, 0.34, 0.16, 'metal', [0, y, z], [0, 0, Math.PI / 4]).box(0.16, 0.16, 0.2, 'glow', [0, y, z], [0, 0, Math.PI / 4])
    else if (f === 'flame') {
      b.pair((s) => b.add(new THREE.ConeGeometry(0.07, 0.55, 7), 'metal', [s * 0.17, y + 0.16, z], [0, 0, -s * 0.5], 1.2))
      b.add(new THREE.SphereGeometry(0.11, 8, 6), 'glow', [0, y + 0.08, z])
    } else if (f === 'tide') b.hoop(0.2, 0.05, 'metal', [0, y + 0.08, z], undefined, 1.2).add(new THREE.OctahedronGeometry(0.12), 'glow', [0, y + 0.08, z])
    else {
      b.pair((s) => b.box(0.5, 0.05, 0.12, 'metal', [s * 0.25, y + 0.14, z], [0, 0, s * 0.55], 1.2))
      b.add(new THREE.OctahedronGeometry(0.09), 'glow', [0, y + 0.06, z])
    }
  }
}

function trunk(b: Build, f: FactionId): void {
  // three lengths, thicker to the front, not quite in line, as a trunk grows
  const r = [0.27, 0.29, 0.315, 0.33]
  const step = LOG / 3
  for (let i = 0; i < 3; i++) b.rod(r[i], r[i + 1], step + 0.02, 'timber', [0, 0, -LOG / 2 + step * (i + 0.5) + 0.2], [LIE, 0, 0], 14)
  for (const [x, y, z, a] of [[0.26, 0.12, -1, -1.1], [-0.27, 0.05, 0.6, 1.3], [0.1, 0.29, 2.1, -0.3]]) b.rod(0.09, 0.06, 0.12, 'timber', [x, y, z], [0, 0, a], 8, 0.75)
  for (const z of [-2.95, -1.65, 0, 1.65, 2.6, 3.1]) b.hoop(0.32, 0.045, 'metal', [0, 0, z], undefined, Math.abs(z) === 1.65 ? 1.1 : 0.85)
  // the faction's bands painted round it
  b.rod(0.335, 0.34, 0.34, 'cloth', [0, 0, 2.86], [LIE, 0, 0], 16, 1.2)
  head(b, f, LOG / 2 + 0.15, 0)
}

export function createBatteringRam(o: RamOptions): BatteringRam {
  const low = o.tier === 'low'
  const kit = createCityThemeKit({ faction: o.faction, seed: o.seed, textureSize: o.textureSize })
  const mats = new EngineMaterials(kit)
  const group = new THREE.Group()
  group.name = `battering-ram-${o.faction}`
  const body = new THREE.Group()
  group.add(body)

  const b = new Build(low)
  carriage(b)
  roofing(b, o.faction)
  for (const z of [-2.1, 0, 2.1]) b.beam([-1.3, 0.6, z], [1.3, 0.6, z], 0.14, 'metal', 0.14, true, 0.8)
  b.into(body, mats, 'ram-frame')

  const log = new THREE.Group()
  const t = new Build(low)
  trunk(t, o.faction)
  t.into(log, mats, 'ram-log')
  body.add(log)

  // both hangs are one mesh: a pair of ropes, its hinge at 0
  const ropes = new Build(low)
  ropes.pair((s) => {
    for (const d of [-0.045, 0.045]) ropes.beam([s * 0.4, 0, d], [s * 0.3, -RAM_SWING.rope, d], 0.06, 'timber', 0.06, true, 1.5)
  })
  const rope = ropes.into(body, mats, 'ram-rope', HANGS.length)[0] as THREE.InstancedMesh

  const wheels = new Wheels(body, mats, low, 'ram-wheel', 0.6, 0.2, [-2.1, 0, 2.1].flatMap((z): V3[] => [[1.24, 0.6, z], [-1.24, 0.6, z]]))
  const state = makeRam()
  let since = 9
  const m = new THREE.Matrix4()

  const place = (angle: number): void => {
    log.position.set(0, HINGE - Math.cos(angle) * RAM_SWING.rope, Math.sin(angle) * RAM_SWING.rope)
    HANGS.forEach((z, i) => rope.setMatrixAt(i, m.makeRotationX(-angle).setPosition(0, HINGE, z)))
    rope.instanceMatrix.needsUpdate = true
  }
  place(0)
  log.position.y = LOG_Y

  return {
    group,
    strike: () => strikeRam(state),
    update(dt) {
      wheels.follow(group)
      const was = state.angle
      since += dt
      const landed = stepRamSwing(state, dt)
      if (landed) since = 0
      if (state.angle !== was) place(state.angle)
      const j = joltAt(since)
      if (body.position.z !== -j * RAM_SWING.jolt) {
        wheels.roll(-j * RAM_SWING.jolt - body.position.z)
        body.position.z = -j * RAM_SWING.jolt
      }
      return landed
    },
    pose(swing) {
      const s = Math.max(-1, Math.min(1, swing))
      state.phase = 'rest'
      state.angle = s < 0 ? -s * RAM_SWING.back : s * RAM_SWING.contact
      place(state.angle)
    },
    tip: (out) => log.localToWorld(out.set(0, 0, FACE + 0.63)),
    info: () => ({ ...costOf(group), phase: state.phase, angle: state.angle }),
    dispose() {
      group.removeFromParent()
      disposeMeshes(group)
      mats.dispose()
      disposeThemeKit(kit)
    },
  }
}

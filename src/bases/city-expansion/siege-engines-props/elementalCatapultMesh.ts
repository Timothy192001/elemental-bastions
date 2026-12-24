// The elemental catapult: a torsion engine on four wheels. Its arm lies wound down with a shot in the bowl, is let go,
// slams into the padded bar (the carriage bucks and is driven back), and is wound down for the next one.
// It stands on y = 0 and throws along +z; the caller moves and turns `group`, and the wheels turn with it.
import * as THREE from 'three'
import { createCityThemeKit, disposeThemeKit } from '../../city-details/theme-kits/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { Plumes } from '../../../game/plume-visuals.ts'
import { plumes } from '../../../game/plumes.ts'
import { Build, EngineMaterials, LIE, Wheels, boulder, costOf, disposeMeshes, pennant, type V3 } from './parts.ts'
import { CATAPULT_THROW, SMOKE, fireCatapult, makeCatapult, recoilAt, stepCatapult, type SiegeTier } from './rules.ts'

export const CATAPULT = {
  length: 4.9,
  width: 2.7,
  height: 3.5,
  arm: 3.05,
  /** A shot flies this fast over the ground (m/s), within these times (s). */
  speed: 26,
  flight: [0.9, 2.6],
  gravity: 9.81,
} as const

export interface CatapultOptions {
  /** Its trim and its shot. */
  faction: FactionId
  tier?: SiegeTier
  seed?: number
  textureSize?: number
}

export interface CatapultEvents {
  /** The shot left the bowl on this frame; it came down on this frame, at `at` (world). */
  released: boolean
  landed: boolean
  readonly at: THREE.Vector3
}

export interface ElementalCatapult {
  readonly group: THREE.Group
  /** Throw at a place in the world; with none, the shot vanishes as it is let go and the caller draws its own.
   *  False while the arm is not wound down, or while the last shot is still in the air. */
  fire(target?: THREE.Vector3, flight?: number): boolean
  /** Each frame. The same object every time. */
  update(dt: number): Readonly<CatapultEvents>
  /** Where the shot lies in the bowl now, in the world. */
  bowl(out: THREE.Vector3): THREE.Vector3
  info(): { triangles: number; calls: number; phase: string; arm: number; flying: boolean }
  dispose(): void
}

const PIVOT: V3 = [0, 1.02, 0.35]
const BAR: V3 = [0, 2.92, -0.01]
const DRUM: V3 = [0, 1.0, -2.05]
const SHOT_R = 0.36
const SHOT_AT: V3 = [0, CATAPULT.arm, 0.22]
const AXLES = [-1.45, 1.45]
const SPARES: readonly V3[] = [[-0.42, 1.2, 1.5], [0.36, 1.2, 1.38], [-0.02, 1.62, 1.46]]

function shot(b: Build, f: FactionId): void {
  const r = SHOT_R
  if (f === 'stone') {
    b.add(boulder(r, 3, b.low ? 1 : 2), 'masonry', [0, 0, 0], undefined, 0.85)
    b.hoop(r * 0.98, 0.022, 'metal', [0, 0, 0], [0.4, 0.3, 0])
  } else if (f === 'flame') {
    // a fire pot: coals behind an iron cage
    b.add(new THREE.IcosahedronGeometry(r * 0.86, 1), 'glow', [0, 0, 0])
    for (let i = 0; i < 3; i++) b.hoop(r * 0.93, 0.034, 'metal', [0, 0, 0], [0, (i * Math.PI) / 3, 0], 0.7)
    b.hoop(r * 0.93, 0.045, 'metal', [0, 0, 0], [LIE, 0, 0], 0.7).rod(0.1, 0.07, 0.1, 'metal', [0, r, 0], undefined, 8)
  } else if (f === 'tide') {
    b.add(boulder(r, 8, 1), 'crystal', [0, 0, 0])
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, h = (i / 6) * 1.6 - 0.8, k = Math.sqrt(1 - h * h)
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * k, h, Math.sin(a) * k))
      const out = new THREE.Vector3(0, r * 0.95, 0).applyQuaternion(q)
      b.add(new THREE.ConeGeometry(0.09, 0.3, 5), 'crystal', [out.x, out.y, out.z], q)
    }
  } else {
    // wind caught in glass between turning vanes
    b.add(new THREE.IcosahedronGeometry(r * 0.72, 1), 'crystal', [0, 0, 0])
    for (let i = 0; i < 4; i++) b.box(0.03, r * 1.5, 0.22, 'metal', [Math.cos(i * LIE) * r * 0.85, 0, Math.sin(i * LIE) * r * 0.85], [0.5, -i * LIE, 0], 1.25)
    b.hoop(r * 0.86, 0.025, 'metal', [0, r * 0.55, 0], [LIE, 0, 0]).hoop(r * 0.86, 0.025, 'metal', [0, -r * 0.55, 0], [LIE, 0, 0])
  }
}

function frame(b: Build, f: FactionId): void {
  b.pair((s) => {
    b.box(0.26, 0.36, 4.5, 'timber', [s * 0.9, 0.82, 0])
    for (const z of [-2.2, 2.2]) b.box(0.3, 0.4, 0.12, 'metal', [s * 0.9, 0.82, z])
    // the uprights and what holds them against the arm's blow
    b.beam([s * 0.9, 0.95, BAR[2]], [s * 0.9, 3.18, BAR[2]], 0.24, 'timber', 0.28)
    b.beam([s * 0.9, 0.98, 1.95], [s * 0.9, 2.78, BAR[2] + 0.1], 0.18, 'timber', 0.22)
    b.beam([s * 0.9, 0.98, -1.35], [s * 0.9, 2.1, BAR[2] - 0.1], 0.14, 'timber', 0.16)
    for (const y of [1.12, 2.76]) b.box(0.31, 0.12, 0.35, 'metal', [s * 0.9, y, BAR[2]], undefined, 0.85)
    for (const y of [1.12, 2.76]) b.stud(0.04, [s * 1.06, y, BAR[2]], [0, 0, -s * LIE])
    // the skein's bronze washers, on the outside
    b.rod(0.24, 0.24, 0.12, 'metal', [s * 1.08, PIVOT[1], PIVOT[2]], [0, 0, LIE], 16, 1.25)
    b.rod(0.15, 0.15, 0.2, 'metal', [s * 1.12, PIVOT[1], PIVOT[2]], [0, 0, LIE], 6, 0.8)
    // a shield on each side, in the faction's cloth and iron
    b.box(0.05, 0.74, 0.74, 'cloth', [s * 1.07, 1.95, BAR[2]], [LIE / 2, 0, 0], 1.15)
    b.hoop(0.52, 0.04, 'metal', [s * 1.07, 1.95, BAR[2]], [0, LIE, 0], 1.15)
    b.box(0.09, 0.2, 0.2, f === 'stone' ? 'metal' : 'glow', [s * 1.09, 1.95, BAR[2]], [LIE / 2, 0, 0])
    // the drum's cheeks
    b.box(0.14, 0.62, 0.34, 'timber', [s * 0.62, 1.05, DRUM[2]])
  })
  for (const z of [-2.0, -0.75, 0.95, 2.05]) b.box(1.9, 0.24, 0.22, 'timber', [0, 0.8, z])
  for (let i = 0; i < 4; i++) b.box(1.55, 0.06, 0.24, 'timber', [0, 0.93, 1.1 + i * 0.255], [0, 0.02 * Math.sin(i * 4), 0])
  b.box(1.62, 0.2, 0.06, 'timber', [0, 1.04, 0.95]).box(1.62, 0.2, 0.06, 'timber', [0, 1.04, 1.98])
  for (const z of AXLES) b.beam([-1.15, 0.55, z], [1.15, 0.55, z], 0.13, 'metal', 0.13, true, 0.8)
  // the bar the arm is stopped by: a beam in a fat straw pad, lashed on
  b.box(2.15, 0.26, 0.26, 'timber', BAR, undefined, 0.85)
  b.rod(0.23, 0.23, 0.95, 'cloth', [0, BAR[1], BAR[2] - 0.03], [0, 0, LIE], 14, 0.7)
  for (const x of [-0.36, -0.12, 0.12, 0.36]) b.hoop(0.235, 0.022, 'timber', [x, BAR[1], BAR[2] - 0.03], [0, LIE, 0], 1.6)
  // the twisted skein between the frames
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, r = 0.11
    b.beam([-0.95, PIVOT[1] + Math.cos(a) * r, PIVOT[2] + Math.sin(a) * r], [0.95, PIVOT[1] + Math.cos(a + 1.6) * r, PIVOT[2] + Math.sin(a + 1.6) * r], 0.09, 'timber', 0.09, true, 1.55)
  }
  // a pennant and a finial on each upright
  b.pair((s) => {
    b.beam([s * 0.9, 3.15, BAR[2]], [s * 0.9, 3.5, BAR[2]], 0.045, 'metal', 0.045, true)
    if (f === 'stone') b.box(0.16, 0.16, 0.16, 'metal', [s * 0.9, 3.42, BAR[2]], [0.6, 0.6, 0], 1.2)
    else if (f === 'flame') b.add(new THREE.ConeGeometry(0.09, 0.34, 6), 'metal', [s * 0.9, 3.42, BAR[2]], undefined, 1.25)
    else b.add(new THREE.OctahedronGeometry(0.12), f === 'tide' ? 'crystal' : 'glow', [s * 0.9, 3.44, BAR[2]])
    b.add(pennant(0.42, 0.7), 'cloth', [s * 1.06, 2.66, BAR[2]], undefined, 1.25)
  })
}

function arm(b: Build): void {
  const L = CATAPULT.arm
  b.rod(0.17, 0.115, L - 0.1, 'timber', [0, L / 2 - 0.28, 0], undefined, 10)
  b.box(0.42, 0.5, 0.42, 'timber', [0, 0, 0], undefined, 0.8)
  for (const y of [0.34, 0.95, 1.5, 2.2, 2.62]) b.hoop(0.155 - y * 0.012, 0.035, 'metal', [0, y, 0], [LIE, 0, 0], 0.9)
  // the bowl, ribbed underneath, open toward the throw
  const bowl = [[0, -0.2], [0.24, -0.15], [0.4, 0.02], [0.45, 0.17], [0.4, 0.17], [0.34, 0.03], [0.2, -0.09], [0, -0.13]]
  b.add(new THREE.LatheGeometry(bowl.map(([x, y]) => new THREE.Vector2(x, y)), b.low ? 10 : 18), 'metal', [0, L, 0.06], [LIE, 0, 0])
  b.box(0.12, 0.9, 0.1, 'metal', [0, L - 0.2, -0.13], undefined, 0.85)
}

export function createElementalCatapult(o: CatapultOptions): ElementalCatapult {
  const f = o.faction
  const low = o.tier === 'low'
  const kit = createCityThemeKit({ faction: f, seed: o.seed, textureSize: o.textureSize })
  const mats = new EngineMaterials(kit)
  const group = new THREE.Group()
  group.name = `catapult-${f}`
  const body = new THREE.Group()
  const swing = new THREE.Group()
  swing.position.set(...PIVOT)
  body.add(swing)
  group.add(body)

  const b = new Build(low)
  frame(b, f)
  b.into(body, mats, 'catapult-frame')
  const a = new Build(low)
  arm(a)
  a.into(swing, mats, 'catapult-arm')

  // the winch, turned by its spokes, and the rope from it to the arm
  const drum = new THREE.Group()
  drum.position.set(...DRUM)
  body.add(drum)
  const d = new Build(low)
  d.rod(0.13, 0.13, 1.1, 'timber', [0, 0, 0], [0, 0, LIE], 10).rod(0.16, 0.16, 0.3, 'timber', [0, 0, 0], [0, 0, LIE], 10, 1.5)
  d.pair((s) => {
    for (let i = 0; i < 2; i++) d.beam([s * 0.82, Math.cos(i * LIE) * 0.42, Math.sin(i * LIE) * 0.42], [s * 0.82, -Math.cos(i * LIE) * 0.42, -Math.sin(i * LIE) * 0.42], 0.06, 'timber', 0.06, true)
    d.rod(0.09, 0.09, 0.4, 'metal', [s * 0.7, 0, 0], [0, 0, LIE], 8)
  })
  d.into(drum, mats, 'catapult-drum')
  const r = new Build(low)
  r.beam([0, 0, 0], [0, 1, 0], 0.05, 'timber', 0.05, true, 1.55)
  const rope = r.into(body, mats, 'catapult-rope')[0]
  rope.position.set(DRUM[0], DRUM[1] + 0.16, DRUM[2])

  const wheels = new Wheels(body, mats, low, 'catapult-wheel', 0.55, 0.18, AXLES.flatMap((z): V3[] => [[1.13, 0.55, z], [-1.13, 0.55, z]]))

  // the shot (0) and the spares on the deck, all one instanced mesh a surface
  const sb = new Build(low)
  shot(sb, f)
  const shots = sb.into(group, mats, 'catapult-shot', 1 + SPARES.length) as THREE.InstancedMesh[]
  for (const m of shots) m.frustumCulled = false

  const state = makeCatapult()
  const kick = { buck: 0, slide: 0 }
  const events = { released: false, landed: false, at: new THREE.Vector3() }
  const M = new THREE.Matrix4(), N = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
  const P = new THREE.Vector3(), S = new THREE.Vector3(), T = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  const target = new THREE.Vector3(), from = new THREE.Vector3(), speed = new THREE.Vector3(), now = new THREE.Vector3()
  let aimed = false, wanted = 0, flight = 0, air = -1, owed = 0, spin = 0, wasSlide = 0

  const setShots = (i: number, m: THREE.Matrix4): void => {
    for (const s of shots) {
      s.setMatrixAt(i, m)
      s.instanceMatrix.needsUpdate = true
    }
  }

  const bowlHere = (out: THREE.Vector3): THREE.Vector3 => out.set(...SHOT_AT).applyMatrix4(swing.matrix).applyMatrix4(body.matrix)

  const pose = (): void => {
    recoilAt(state.since, kick)
    const pitch = kick.buck * CATAPULT_THROW.buck
    // it tips over the wheels it is thrown on to
    const pz = pitch > 0 ? AXLES[1] : AXLES[0]
    body.rotation.x = pitch
    const slide = -kick.slide * CATAPULT_THROW.slide
    body.position.set(0, Math.sin(pitch) * pz, slide + pz - Math.cos(pitch) * pz)
    wheels.roll(slide - wasSlide)
    wasSlide = slide
    swing.rotation.x = state.arm - LIE
    drum.rotation.x = (state.arm - CATAPULT_THROW.cocked) * -7
    body.updateMatrix()
    swing.updateMatrix()
    // the rope, from the drum to its ring on the arm
    P.set(0, 2.2, 0).applyMatrix4(swing.matrix).sub(rope.position)
    const len = P.length()
    rope.quaternion.setFromUnitVectors(UP, P.divideScalar(len))
    rope.scale.set(1, len, 1)
    SPARES.forEach((s, i) => setShots(i + 1, M.compose(T.set(s[0], s[1], s[2]), Q.setFromEuler(E.set(i * 1.3, i * 2.1, 0)), S.setScalar(0.92)).premultiply(body.matrix)))
    if (air < 0) {
      const k = state.load
      M.compose(T.set(SHOT_AT[0], SHOT_AT[1], SHOT_AT[2] + (1 - k) * 0.5), Q.identity(), S.setScalar(Math.max(1e-4, k)))
      setShots(0, M.premultiply(swing.matrix).premultiply(body.matrix))
    }
  }

  const trail = (p: Plumes, dt: number): void => {
    group.localToWorld(T.copy(now))
    owed += dt * (low ? 18 : 42)
    const j = (): number => (Math.random() - 0.5) * 0.3
    for (; owed >= 1; owed--) {
      const x = T.x + j(), y = T.y + j(), z = T.z + j()
      if (f === 'flame') {
        p.flame(x, y, z, j(), 0.6, j(), 0.4, 0.85, y - 20)
        if (owed < 2) p.smoke(x, y, z, 0, 0.8, 0, 1.2, 0.9, y - 20, SMOKE.flame, 0.4, 0.8)
      } else if (f === 'gale') p.coil(x, y, z, 0.45, 12, 0, 0.35, 0.35, y - 20, 2.4, 0xeaf4f6, 0.55)
      else p.smoke(x, y, z, j(), -0.2, j(), f === 'tide' ? 0.7 : 0.9, f === 'tide' ? 0.6 : 0.5, y - 20, SMOKE[f], f === 'tide' ? 0.42 : 0.26, -0.3)
    }
  }

  const fly = (dt: number): void => {
    air += dt
    const t = Math.min(air, flight)
    now.copy(from).addScaledVector(speed, t)
    now.y -= (CATAPULT.gravity * t * t) / 2
    spin += dt * 5
    setShots(0, M.compose(now, Q.setFromEuler(E.set(spin, spin * 0.4, 0)), S.setScalar(1)))
    const p = plumes()
    if (p) trail(p, dt)
    if (air < flight) return
    air = -1
    events.landed = true
    group.localToWorld(events.at.copy(now))
    setShots(0, N.makeScale(1e-4, 1e-4, 1e-4))
  }

  pose()
  return {
    group,
    fire(at, seconds) {
      if (air >= 0 || !fireCatapult(state)) return false
      aimed = at !== undefined
      if (at) target.copy(at)
      wanted = seconds ?? 0
      return true
    },
    update(dt) {
      events.released = events.landed = false
      wheels.follow(group)
      if (air >= 0) fly(dt)
      const off = stepCatapult(state, dt)
      pose()
      if (off) {
        events.released = true
        bowlHere(from)
        if (aimed) {
          group.updateWorldMatrix(true, false)
          N.copy(group.matrixWorld).invert()
          speed.copy(target).applyMatrix4(N).sub(from)
          const far = Math.hypot(speed.x, speed.z)
          flight = wanted > 0 ? wanted : Math.min(CATAPULT.flight[1], Math.max(CATAPULT.flight[0], far / CATAPULT.speed))
          speed.divideScalar(flight)
          speed.y += (CATAPULT.gravity * flight) / 2
          air = owed = 0
          fly(0)
        }
        // what the blow shakes out of the frame, and the dust its wheels drag
        const p = plumes()
        if (p) for (let i = p.count(7); i > 0; i--) {
          T.set(((i % 2) - 0.5) * 2.2, 0.2, AXLES[i % 4 < 2 ? 0 : 1])
          group.localToWorld(T)
          p.smoke(T.x, T.y, T.z, (Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2, 0.9 + Math.random() * 0.6, 0.9, T.y - 0.2, SMOKE.stone, 0.3, 0.2)
        }
      }
      return events
    },
    bowl(out) {
      group.updateWorldMatrix(true, false)
      return bowlHere(out).applyMatrix4(group.matrixWorld)
    },
    info: () => ({ ...costOf(group), phase: state.phase, arm: state.arm, flying: air >= 0 }),
    dispose() {
      group.removeFromParent()
      disposeMeshes(group)
      mats.dispose()
      disposeThemeKit(kit)
    },
  }
}

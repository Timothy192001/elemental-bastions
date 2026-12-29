// The weapons of everybody in a base siege: one instanced mesh a thing (six draws, however many soldiers), each put into the
// fist that the crowd's soldier shows in this very picture. The crowd bakes where its fists and head are with every pose
// (crowd.ts `GRIPS`), and which two poses a soldier shows, and where they stand, is in the numbers it sends to the card.
//
// Everything lives in arrays made once, and broken numbers go from one function to the next through them: handed over as
// arguments or results they leave garbage behind on Node 22 and on phones, once for each of them and each soldier.
import * as THREE from 'three'
import type { TroopRole } from '../../bases/army/roster/index.ts'
import { GRIPS } from '../../game/crowd.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { CARRY, FALL, HOLDS, KITS, SPEAR, THINGS, cutFor, fallen, leanFor, type Kit, type Thing } from './rules.ts'
import { shapeOf } from './shapes.ts'

/** Soldiers with something in their hands at once, both sides (`crowd.ts` holds no more of one kind and distance). */
export const MOST = 320
/** whose lean is remembered; the oldest are forgotten when there are more */
const KNOWN = 640

/** `Crowd`'s two distances, as they are read here. */
type Band = Baked['bands'][number]
type Main = Kit['main']

/** The surface: coloured at the corners, the side's colour only where a shape asks for it. */
function surface(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.18 })
  m.name = 'siege-soldier-arms'
  m.onBeforeCompile = (s) => {
    s.vertexShader = `attribute float aDye;\n${s.vertexShader}`.replace('#include <color_vertex>', 'vColor = color * mix(vec3(1.0), instanceColor, aDye);')
  }
  m.customProgramCacheKey = () => 'eb-siege-arms'
  return m
}

/** a thing's axes and place in the soldier's own space */
const T = new Float32Array(16)
T[15] = 1
/** right fist, left fist, head top between the two poses shown: where, then the head's way up */
const G = new Float32Array(12)

/** What is handed over. Told by the caller: the pace, the seconds into a blow (-1 none), the seconds since the last hit.
 *  Worked out: the way a thing leans ahead and out to the left, how far down its soldier is, how ready, the main hand's side. */
export const HOW = { pace: 0, swing: 1, struck: 2, lean: 3, out: 4, down: 5, ready: 6, side: 7 } as const
const H = new Float64Array(8)

/** Leans `T`'s axes by `H.lean` ahead and `H.out` to the left (+x). */
function turn(): void {
  const c = Math.cos(H[HOW.lean])
  const s = Math.sin(H[HOW.lean])
  const co = Math.cos(H[HOW.out])
  const so = Math.sin(H[HOW.out])
  T[0] = co
  T[1] = -so
  T[2] = 0
  T[4] = c * so
  T[5] = c * co
  T[6] = s
  T[8] = -s * so
  T[9] = -s * co
  T[10] = c
}

export class Arms {
  readonly group = new THREE.Group()
  /** `HOW`'s first three, to be told before each `carry` */
  readonly how = H
  /** who carries something in this picture */
  armed = 0
  private readonly mat = surface()
  private readonly meshes: THREE.InstancedMesh[]
  private readonly counts = new Int32Array(THINGS.length)
  private readonly ranges = THINGS.map(() => [{ start: 0, count: 0 }, { start: 0, count: 0 }])
  private readonly slots = new Map<number, number>()
  private next = 0
  /** each soldier's lean, how ready they are, seconds that lasts, and when they were last seen */
  private readonly lean = new Float32Array(KNOWN)
  private readonly ready = new Float32Array(KNOWN)
  private readonly lasts = new Float32Array(KNOWN)
  private readonly seen = new Float64Array(KNOWN)
  private readonly owner = new Float64Array(KNOWN).fill(NaN)
  private now = 0
  private readonly hands = new WeakMap<Baked, number>()

  constructor() {
    this.group.name = 'siege-soldier-arms'
    this.meshes = THINGS.map((t) => {
      const m = new THREE.InstancedMesh(shapeOf(t), this.mat, MOST)
      m.name = `siege-${t}s`
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3).fill(1), 3)
      m.instanceColor.setUsage(THREE.DynamicDrawUsage)
      // (left out one by one, with the soldier who carries it)
      m.frustumCulled = false
      m.count = 0
      this.group.add(m)
      return m
    })
  }

  /** A new picture, `dt` seconds after the last. */
  begin(dt: number): void {
    this.now += dt
    this.armed = 0
    this.counts.fill(0)
  }

  /**
   * Arms the soldier the crowd has just taken in as number `at` of `band`; `how` says what they are doing. `key` is theirs
   * for the whole siege, `dye` the side's colour (linear).
   */
  carry(b: Baked, band: Band, at: number, key: number, role: TroopRole, dye: ArrayLike<number>): void {
    const kit = KITS[role]
    this.show(b, band, at)
    this.weigh(this.slotOf(key), kit.main)
    let hand = this.hands.get(b)
    if (hand === undefined) this.hands.set(b, (hand = strikingHand(b)))
    this.hold(hand * 3, kit.main)
    this.put(THINGS.indexOf(kit.main), band, at, dye)
    if (kit.shield) {
      this.board((1 - hand) * 3)
      this.put(4, band, at, dye)
    }
    if (kit.quiver) {
      this.back()
      this.put(5, band, at, dye)
    }
    this.armed++
  }

  /** Sends the picture's numbers to the card. */
  end(): void {
    for (let k = 0; k < this.meshes.length; k++) {
      const m = this.meshes[k]
      const n = this.counts[k]
      m.count = n
      if (!n) continue
      const r = this.ranges[k]
      r[0].count = n * 16
      r[1].count = n * 3
      m.instanceMatrix.updateRanges[0] = r[0]
      m.instanceMatrix.updateRanges.length = 1
      m.instanceMatrix.needsUpdate = true
      m.instanceColor!.updateRanges[0] = r[1]
      m.instanceColor!.updateRanges.length = 1
      m.instanceColor!.needsUpdate = true
    }
  }

  /** The siege is over: nobody is known any more. */
  clear(): void {
    this.slots.clear()
    this.owner.fill(NaN)
    this.next = 0
    this.counts.fill(0)
    this.armed = 0
    for (const m of this.meshes) m.count = 0
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of this.meshes) {
      m.geometry.dispose()
      m.dispose()
    }
    this.mat.dispose()
  }

  count(t: Thing): number {
    return this.counts[THINGS.indexOf(t)]
  }

  /** The matrix of the last thing of this kind that was put somewhere, for the test. */
  last(t: Thing): THREE.Matrix4 {
    const k = THINGS.indexOf(t)
    const m = new THREE.Matrix4()
    this.meshes[k].getMatrixAt(this.counts[k] - 1, m)
    return m
  }

  private slotOf(key: number): number {
    const had = this.slots.get(key)
    if (had !== undefined) return had
    const i = this.next
    this.next = (i + 1) % KNOWN
    if (this.owner[i] === this.owner[i]) this.slots.delete(this.owner[i])
    this.owner[i] = key
    this.slots.set(key, i)
    this.seen[i] = -1
    this.lasts[i] = 0
    return i
  }

  /** How ready a soldier is, and the lean that goes with it. */
  private weigh(i: number, main: Main): void {
    const fresh = this.seen[i] < 0
    const dt = fresh ? 0 : Math.min(0.25, this.now - this.seen[i])
    this.seen[i] = this.now
    if (H[HOW.swing] >= 0 || H[HOW.struck] < 0.4) this.lasts[i] = CARRY.ready
    else if (this.lasts[i] > 0) this.lasts[i] -= dt
    const hot = this.lasts[i] > 0 ? 1 : 0
    if (fresh) this.ready[i] = hot
    else this.ready[i] += (hot - this.ready[i]) * (1 - Math.exp(-(hot ? CARRY.down : CARRY.up) * dt))
    const ready = this.ready[i]
    const want = leanFor(main, H[HOW.pace], ready)
    if (fresh) this.lean[i] = want
    else this.lean[i] += (want - this.lean[i]) * (1 - Math.exp(-(ready > 0.5 ? CARRY.down : CARRY.up) * dt))
    H[HOW.lean] = this.lean[i]
    H[HOW.ready] = ready
    H[HOW.down] = fallen(G[7])
  }

  /** `T`: the thing in the hand that strikes (its place in `G`). */
  private hold(h: number, main: Main): void {
    const down = H[HOW.down]
    const steady = 1 - down
    const side = G[h] < 0 ? -1 : 1
    H[HOW.side] = side
    H[HOW.lean] = (H[HOW.lean] + CARRY.sway * (G[h + 2] - 0.15) + cutFor(main, H[HOW.swing])) * steady + (Math.PI / 2) * down
    // (lying, it has come to rest a little aside)
    H[HOW.out] = side * (HOLDS[main].out * steady + 0.35 * down)
    turn()
    T[12] = G[h]
    T[13] = G[h + 1] + (FALL.rest - G[h + 1]) * down
    T[14] = G[h + 2]
    const pace = H[HOW.pace]
    if (main !== 'spear' || pace >= CARRY.march) return
    // who stands with an upright spear has its foot on the ground: the hand is further up the shaft
    const still = steady * (1 - H[HOW.ready]) * (1 - pace / CARRY.march)
    const slide = Math.max(-CARRY.slide, Math.min(CARRY.slide, CARRY.foot - SPEAR.foot * T[5] - T[13])) * still
    T[12] += T[4] * slide
    T[13] += T[5] * slide
    T[14] += T[6] * slide
  }

  /** `T`: the shield on the other arm: at their side on the march, before the body with a foe there, flat on the ground at the end. */
  private board(o: number): void {
    const down = H[HOW.down]
    const steady = 1 - down
    const ready = H[HOW.ready]
    const side = H[HOW.side]
    const face = -side * (0.95 - 0.8 * ready) * steady
    const cf = Math.cos(face)
    const sf = Math.sin(face)
    const cp = Math.cos((-Math.PI / 2) * down)
    const sp = Math.sin((-Math.PI / 2) * down)
    T[0] = cf
    T[1] = 0
    T[2] = -sf
    T[4] = sf * sp
    T[5] = cp
    T[6] = cf * sp
    T[8] = sf * cp
    T[9] = -sp
    T[10] = cf * cp
    const held = 0.7 + 0.15 * ready
    T[12] = G[o] + (-side * (0.34 - 0.16 * ready) - G[o]) * held * steady + sf * 0.1
    T[13] = (G[o + 1] + (0.92 + 0.16 * ready - G[o + 1]) * held) * steady + 0.07 * down
    T[14] = G[o + 2] + (0.2 + 0.22 * ready - G[o + 2]) * held * steady + cf * 0.1 * steady
  }

  /** `T`: the quiver between the shoulders, and under them on the ground. */
  private back(): void {
    const down = H[HOW.down]
    const steady = 1 - down
    H[HOW.lean] = -0.12 * steady + (Math.PI / 2) * down
    H[HOW.out] = H[HOW.side] * 0.38 * steady
    turn()
    T[12] = G[6] - G[9] * 0.55 * down - H[HOW.side] * 0.03
    T[13] = (G[7] - 0.56) * steady + 0.1 * down
    T[14] = G[8] - 0.21 * steady - G[11] * 0.55 * down
  }

  /** `G`: both fists and the head of number `at` of `band`, between the two poses it shows. */
  private show(b: Baked, band: Band, at: number): void {
    const a = band.anim.array
    const { grips } = b
    const p = a[at * 4] * GRIPS * 16
    const q = a[at * 4 + 1] * GRIPS * 16
    const k = a[at * 4 + 2]
    for (let w = 0; w < 3; w++) for (let c = 0; c < 3; c++) {
      const from = grips[p + w * 16 + 12 + c]
      G[w * 3 + c] = from + (grips[q + w * 16 + 12 + c] - from) * k
    }
    for (let c = 0; c < 3; c++) G[9 + c] = grips[p + 36 + c] + (grips[q + 36 + c] - grips[p + 36 + c]) * k
  }

  /** `T` in the world: with the soldier's own matrix, so it leans, grows and sinks with the body. */
  private put(kind: number, band: Band, at: number, dye: ArrayLike<number>): void {
    const n = this.counts[kind]
    if (n >= MOST) return
    this.counts[kind] = n + 1
    const m = this.meshes[kind]
    const out = m.instanceMatrix.array
    const a = band.matrix.array
    const s = at * 16
    const o = n * 16
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      out[o + c * 4 + r] = a[s + r] * T[c * 4] + a[s + 4 + r] * T[c * 4 + 1] + a[s + 8 + r] * T[c * 4 + 2] + a[s + 12 + r] * T[c * 4 + 3]
    }
    const colour = m.instanceColor!.array
    for (let c = 0; c < 3; c++) colour[n * 3 + c] = dye[c]
  }
}

/** 0 the right, 1 the left: whichever goes furthest out in the blow the crowd's soldier strikes. */
export function strikingHand(b: Baked): number {
  const { start, frames } = b.spans.punch
  let far = -Infinity
  let hand = 0
  for (let w = 0; w < 2; w++) for (let f = 0; f < frames; f++) {
    const z = b.grips[((start + f) * GRIPS + w) * 16 + 14]
    if (z > far) {
      far = z
      hand = w
    }
  }
  return hand
}

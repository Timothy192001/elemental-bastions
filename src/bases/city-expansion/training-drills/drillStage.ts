// What a drill looks like: the hero doing it (the game's own blows, bending clips, jump rules and flip), the targets, the
// sparks and the camera. It only shows; what counts is drillSequence.ts. No lights and three small unlit materials.
import * as THREE from 'three'
import type { CombatSound } from '../../../audio/combat-sounds.ts'
import type { PlayOptions } from '../../../audio/combat-audio.ts'
import { bendPose, bodyPart } from '../../../game/bending-body.ts'
import { BEND_MOVES, FPS, markDelay, type BendMoveId } from '../../../game/bending-moves.ts'
import { newBend, planBook, type BendState } from '../../../game/bending.ts'
import { COMBOS } from '../../../game/combo.ts'
import type { ElementId } from '../../../game/elements.ts'
import type { FlipDir } from '../../../game/flip-arc.ts'
import { pickCharacter } from '../../../game/motion-cast.ts'
import { forgeBook, forgeStatus } from '../../../game/motion-loader.ts'
import { isDodging, makeMoveState, resetMove, stepMove, type MoveIntent } from '../../../game/move.ts'
import { easeYaw, wrapAngle } from '../../../game/smooth.ts'
import { FACTION_COLORS, clamp, toElement, type FactionId } from '../../core/index.ts'
import type { BaseHero } from '../../hero/index.ts'
import type { DrillId } from './drillSequence.ts'
import type { Place, YardSpots } from './yardSpots.ts'

export const STAGE = {
  /** how fast the hero goes back to the mark: turned to it from `far` m on, else stepping there as they face (m/s) */
  run: 3.6,
  step: 1.9,
  far: 2.2,
  near: 0.12,
  /** nobody is carried further than this from the mark (m) */
  leash: 3.4,
  turn: 9,
  /** seconds a target's outer ring takes to close, how high the target hangs, and how big it is (m) */
  close: 1.1,
  high: 1.5,
  ring: 0.55,
  /** the element's way to a target (s), and the latest it leaves the hands after the press */
  fly: 0.26,
  throwBy: 0.5,
  camera: 5,
  sparks: 220,
} as const

/** What the element is thrown and burst in: earth in its dust, the rest in their own light. */
const SPARK: Readonly<Record<FactionId, number>> = { stone: 0xe0a860, tide: FACTION_COLORS.tide.accent, flame: FACTION_COLORS.flame.accent, gale: FACTION_COLORS.gale.accent }

const smooth = (u: number): number => {
  const t = clamp(u, 0, 1)
  return t * t * (3 - 2 * t)
}

export interface StageOptions {
  faction: FactionId
  hero: BaseHero
  spots: YardSpots
  camera: THREE.PerspectiveCamera
  groundAt(x: number, z: number): number
  reduceMotion(): boolean
  sound(id: CombatSound, o?: PlayOptions): void
}

interface Spark {
  life: number
  max: number
  fall: number
  v: THREE.Vector3
  c: THREE.Color
}

/** A soft round spot, made here: one small picture for every spark. */
function spot(): THREE.DataTexture {
  const n = 32
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const d = Math.hypot(((i % n) + 0.5) / n - 0.5, (Math.floor(i / n) + 0.5) / n - 0.5) * 2
    data.set([255, 255, 255, 255 * smooth(1 - d)], i * 4)
  }
  const t = new THREE.DataTexture(data, n, n)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export class DrillStage {
  readonly place: Place
  private readonly o: StageOptions
  private readonly el: ElementId
  private readonly group = new THREE.Group()
  private readonly mv = makeMoveState()
  private readonly bend: BendState
  private drill: DrillId = 'combo'
  private jump: FlipDir | null = null
  // the blow under way
  private step = -1
  private blowT = 0
  private struck = true
  private landsHit = false
  // the move under way and the element on its way
  private bendOn = false
  private bendT = 0
  private throwAt = Infinity
  private flyT = -1
  private goodThrow = false
  private readonly from = new THREE.Vector3()
  private readonly to = new THREE.Vector3()
  private readonly target = new THREE.Vector3()
  private lane = -1
  // pictures
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly closing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly orb: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private readonly sparks: Spark[]
  private nextSpark = 0
  // the camera
  private readonly eye = new THREE.Vector3()
  private readonly aim = new THREE.Vector3()
  private readonly wantEye = new THREE.Vector3()
  private readonly wantAim = new THREE.Vector3()
  private readonly color: THREE.Color

  constructor(o: StageOptions, at: Place) {
    this.o = o
    this.el = toElement(o.faction)
    this.place = { x: at.x, z: at.z, yaw: at.yaw }
    const id = pickCharacter(forgeStatus().characters, this.el, 'foe')
    this.bend = newBend(forgeBook(id) ?? planBook())
    this.color = new THREE.Color(SPARK[o.faction])
    const glow = (opacity: number, depthTest = true): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({ color: this.color, depthTest, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })
    this.ring = new THREE.Mesh(new THREE.RingGeometry(STAGE.ring * 0.88, STAGE.ring, 48), glow(0.95, false))
    this.closing = new THREE.Mesh(new THREE.RingGeometry(STAGE.ring * 0.96, STAGE.ring, 48), glow(0.8, false)) // (whole, also where it reaches into the ground)
    this.orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 2), glow(1))
    this.sparks = Array.from({ length: STAGE.sparks }, () => ({ life: 0, max: 1, fall: 0, v: new THREE.Vector3(), c: new THREE.Color() }))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STAGE.sparks * 3), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(STAGE.sparks * 3), 3))
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.2, map: spot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    this.points.frustumCulled = false
    this.group.name = 'training-drills'
    this.group.add(this.ring, this.closing, this.orb, this.points)
    this.ring.visible = this.closing.visible = this.orb.visible = false
    ;(o.hero.root.parent ?? o.hero.root).add(this.group)
    this.eye.copy(o.camera.position)
    o.camera.getWorldDirection(this.aim).multiplyScalar(5).add(this.eye)
  }

  private get mark(): Place {
    return this.o.spots[this.drill]
  }

  /** Another drill's place: the hero goes there by themselves. */
  set(drill: DrillId): void {
    this.drill = drill
    this.clear()
  }

  /** Nothing under way. */
  clear(): void {
    this.step = -1
    this.struck = true
    this.bendOn = false
    this.throwAt = Infinity
    this.flyT = -1
    this.jump = null
    this.show(-1, 0)
  }

  // ---- what the hands did ----

  punch(step: number, hit: boolean): void {
    this.step = step
    this.blowT = 0
    this.struck = false
    this.landsHit = hit
    this.o.sound(COMBOS[this.el][step].limb === 'foot' ? 'kick-swish' : 'punch-swish')
  }

  cast(id: BendMoveId, hit: boolean): void {
    const b = this.bend
    b.id = id
    b.plan = b.book[id]
    b.follow = b.mirrored = false
    b.frame = 1
    b.serial++
    this.bendOn = true
    this.bendT = 0
    this.goodThrow = hit
    const lands = markDelay(b.plan, BEND_MOVES[id].kata.on)
    this.throwAt = Math.min(STAGE.throwBy, Number.isFinite(lands) ? Math.max(0.1, lands) : STAGE.throwBy)
    this.flyT = -1
    this.to.copy(this.target)
  }

  leap(dir: FlipDir): void {
    this.jump = dir
  }

  celebrate(): void {
    this.o.hero.strike('victory')
  }

  // ---- targets ----

  private laneAt(lane: number, out: THREE.Vector3): THREE.Vector3 {
    const { dummies } = this.o.spots
    const mid = dummies[Math.floor(dummies.length / 2)]
    const d = dummies[Math.min(lane, dummies.length - 1)]
    // (an upright phone is too narrow for the whole yard: the targets hang closer together there)
    const { camera } = this.o
    const deep = Math.hypot(mid.x - this.eye.x, mid.z - this.eye.z)
    const half = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * deep * 0.72
    const k = Math.min(1, half / Math.max(0.1, Math.hypot(d.x - mid.x, d.z - mid.z)))
    const x = mid.x + (d.x - mid.x) * k - Math.sin(this.mark.yaw) * 0.7
    const z = mid.z + (d.z - mid.z) * k - Math.cos(this.mark.yaw) * 0.7
    return out.set(x, this.o.groundAt(x, z) + STAGE.high, z)
  }

  /** The target that is next (`lane` -1: none), `left` seconds before its beat. */
  show(lane: number, left: number): void {
    const on = lane >= 0 && left < STAGE.close * 1.5
    this.ring.visible = this.closing.visible = on
    this.lane = on ? lane : -1
    if (!on) return
    this.laneAt(lane, this.target)
    const k = clamp(left / STAGE.close, 0, 1.5)
    for (const m of [this.ring, this.closing]) {
      m.position.copy(this.target)
      m.quaternion.copy(this.o.camera.quaternion)
    }
    this.closing.scale.setScalar(1 + k * 1.5)
    const seen = smooth((STAGE.close * 1.5 - left) / 0.25)
    this.ring.material.opacity = 0.95 * seen
    this.closing.material.opacity = 0.8 * seen
  }

  // ---- once a frame ----

  update(dt: number): void {
    if (!(dt > 0)) return
    this.walk(dt)
    this.blow(dt)
    this.throwing(dt)
    this.pose(dt)
    this.dust(dt)
    this.look(dt)
  }

  private walk(dt: number): void {
    const { place: p, mv, mark } = this
    const dx = mark.x - p.x
    const dz = mark.z - p.z
    const away = Math.hypot(dx, dz)
    const free = mv.grounded && mv.crouchT < 0 && !this.jump && mv.landT <= 0
    let wantX = 0
    let wantZ = 0
    if (free && away > STAGE.near) {
      const v = Math.min(away > STAGE.far ? STAGE.run : STAGE.step, away * 4)
      wantX = (dx / away) * v
      wantZ = (dz / away) * v
    }
    // a target asks for the body's front; a long way back is run facing it
    const turned = this.drill === 'abilities' && this.lane >= 0 && away < STAGE.far ? Math.atan2(this.target.x - p.x, this.target.z - p.z) : mark.yaw
    const face = free && away > STAGE.far ? Math.atan2(dx, dz) : turned
    const was = p.yaw
    if (mv.grounded) p.yaw = easeYaw(p.yaw, face, dt, STAGE.turn)
    const it: MoveIntent = { wantX, wantZ, jump: this.jump !== null, dodge: false, faceX: Math.sin(p.yaw), faceZ: Math.cos(p.yaw), flip: this.jump ?? undefined, flight: null }
    this.jump = null
    stepMove(mv, it, dt)
    p.x += mv.vx * dt
    p.z += mv.vz * dt
    // (only while flipping: a run to a mark may start further off)
    const out = Math.hypot(p.x - mark.x, p.z - mark.z)
    if (!mv.grounded && out > STAGE.leash && out > away) {
      p.x = mark.x + ((p.x - mark.x) / out) * Math.max(away, STAGE.leash)
      p.z = mark.z + ((p.z - mark.z) / out) * Math.max(away, STAGE.leash)
    }
    this.o.hero.state.turnRate = -wrapAngle(p.yaw - was) / dt
    const { sound } = this.o
    const feet = this.from.set(p.x, this.o.groundAt(p.x, p.z) + 0.1, p.z)
    if (mv.jumped) this.burst(feet, 6, 1.4, 2)
    if (mv.doubleJumped) {
      feet.y += mv.y
      this.burst(feet, 26, 2.6, 4)
      sound(`boost-${this.el}`)
    }
    if (mv.flipped) {
      sound(`flip-${this.el}`)
      sound('flip-whip', { whip: mv.flipDir })
    }
    if (mv.landed) {
      this.burst(feet, 12, 2, 3)
      sound('hit-thud', { size: 0.6, gain: 0.5 })
    }
  }

  private blow(dt: number): void {
    if (this.step < 0) return
    const h = COMBOS[this.el][this.step]
    this.blowT += dt
    if (!this.struck && this.blowT >= h.hitAt) {
      this.struck = true
      if (this.landsHit) {
        const { dummies } = this.o.spots
        const d = dummies[Math.floor(dummies.length / 2)]
        const { place: p } = this
        const away = Math.hypot(d.x - p.x, d.z - p.z) || 1
        const last = this.step === COMBOS[this.el].length - 1
        const at = this.to.set(d.x + ((p.x - d.x) / away) * 0.3, this.o.groundAt(d.x, d.z) + (h.limb === 'foot' ? 1.05 : 1.3), d.z + ((p.z - d.z) / away) * 0.3)
        this.burst(at, last ? 46 : 18, last ? 4.2 : 2.6, 5)
        this.o.sound(last ? `finish-${this.el}` : h.limb === 'foot' ? 'hit-heavy' : 'hit-thud', { gain: 0.9 })
      }
    }
    if (this.blowT >= h.dur) this.step = -1
  }

  private throwing(dt: number): void {
    const { bend: b, orb } = this
    if (this.bendOn && b.plan) {
      this.bendT += dt
      b.frame = 1 + this.bendT * FPS * b.plan.rate
      if (b.frame >= Math.max(b.plan.cancel, 1 + this.throwAt * FPS * b.plan.rate) + 8) this.bendOn = false
      if (this.bendT >= this.throwAt) {
        this.throwAt = Infinity
        this.flyT = 0
        if (!bodyPart(this.o.hero.captain, 'handR', this.from)) this.from.set(this.place.x, this.o.groundAt(this.place.x, this.place.z) + 1.3, this.place.z)
        this.o.sound(({ earth: 'earth-slab', water: 'water-jet', fire: 'fire-burst', air: 'air-blade' } as const)[this.el])
      }
    }
    orb.visible = this.flyT >= 0
    if (this.flyT < 0) return
    this.flyT += dt
    const u = clamp(this.flyT / STAGE.fly, 0, 1)
    orb.position.lerpVectors(this.from, this.to, u)
    orb.scale.setScalar(0.7 + 0.5 * u)
    this.burst(orb.position, 2, 0.5, 0.5)
    if (u < 1) return
    this.flyT = -1
    if (this.goodThrow) {
      this.burst(this.to, 44, 4, 4)
      this.o.sound('hit-heavy', { gain: 0.8 })
    } else this.burst(this.to, 8, 1.2, 3)
  }

  private pose(dt: number): void {
    const { hero, groundAt } = this.o
    const { place: p, mv } = this
    const s = hero.state
    const ground = groundAt(p.x, p.z)
    s.speed = Math.hypot(mv.vx, mv.vz)
    s.grounded = mv.grounded
    s.vy = mv.vy
    s.height = mv.y
    s.dodging = isDodging(mv)
    s.jumped = mv.jumped
    s.doubleJumped = mv.doubleJumped
    s.flipped = mv.flipped
    s.flipDir = mv.flipDir
    s.landed = mv.landed
    s.heavyLanding = mv.landImpact >= 1
    s.crouching = mv.crouchT >= 0
    s.landImpact = mv.landImpact
    s.landKind = mv.landKind
    s.landFall = mv.landFall
    s.comboStep = this.step
    s.comboT = this.blowT
    s.comboDur = this.step >= 0 ? COMBOS[this.el][this.step].dur : 0.5
    s.bend = this.bendOn ? bendPose(this.bend, hero.captain) : null
    s.lookYaw = this.lane >= 0 ? wrapAngle(Math.atan2(this.target.x - p.x, this.target.z - p.z) - p.yaw) : 0
    s.foeDist = 2 // (the guard stays up)
    s.baseY = ground
    hero.root.position.set(p.x, ground + mv.y, p.z)
    hero.root.rotation.y = p.yaw
    hero.update(dt, 0)
  }

  private look(dt: number): void {
    const { camera, spots, groundAt } = this.o
    const m = this.mark
    const y = groundAt(m.x, m.z)
    const sin = Math.sin(m.yaw)
    const cos = Math.cos(m.yaw)
    // upright, the picture is narrow: further back
    const back = clamp(1.05 / camera.aspect, 1, 1.7)
    if (this.drill === 'combo') {
      const d = spots.dummies[Math.floor(spots.dummies.length / 2)]
      const x = (m.x + d.x) / 2
      const z = (m.z + d.z) / 2
      const side = Math.min(4.4, 3.3 * back)
      this.wantEye.set(x - sin * 1.5 - cos * side, y + 1.75, z - cos * 1.5 + sin * side)
      this.wantAim.set(x, y + 1.2, z)
    } else if (this.drill === 'abilities') {
      this.wantEye.set(m.x - sin * 4.3 * back - cos * 0.9, y + 2.6, m.z - cos * 4.3 * back + sin * 0.9)
      this.wantAim.set(m.x + sin * 5, y + 0.75, m.z + cos * 5)
    } else {
      const { place: p, mv } = this
      const cx = (m.x + p.x) / 2
      const cz = (m.z + p.z) / 2
      // (a flip tops out near 4 m: the ground and the head stay in the picture, under the note track)
      this.wantEye.set(cx - sin * 7.4 * back, y + 2.4, cz - cos * 7.4 * back)
      this.wantAim.set(cx, y + 1.7 + mv.y * 0.62, cz)
    }
    const k = this.o.reduceMotion() ? 1 : 1 - Math.exp(-STAGE.camera * dt)
    this.eye.lerp(this.wantEye, k)
    this.aim.lerp(this.wantAim, k)
    camera.position.copy(this.eye)
    camera.lookAt(this.aim)
    camera.updateMatrixWorld()
  }

  // ---- sparks ----

  private burst(at: THREE.Vector3, n: number, speed: number, fall: number): void {
    const many = this.o.reduceMotion() ? Math.ceil(n / 2) : n
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < many; i++) {
      const j = this.nextSpark
      this.nextSpark = (j + 1) % this.sparks.length
      const s = this.sparks[j]
      s.max = s.life = 0.25 + Math.random() * 0.4
      s.fall = fall
      s.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.6))
      s.c.copy(this.color)
      if (Math.random() < 0.25) s.c.lerp(WHITE, 0.6)
      pos.setXYZ(j, at.x, at.y, at.z)
    }
  }

  private dust(dt: number): void {
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute
    const col = this.points.geometry.attributes.color as THREE.BufferAttribute
    let live = false
    this.sparks.forEach((s, i) => {
      s.life = Math.max(0, s.life - dt)
      const k = s.life / s.max
      col.setXYZ(i, s.c.r * k, s.c.g * k, s.c.b * k)
      if (!k) return
      live = true
      s.v.y -= s.fall * dt
      pos.setXYZ(i, pos.getX(i) + s.v.x * dt, pos.getY(i) + s.v.y * dt, pos.getZ(i) + s.v.z * dt)
    })
    this.points.visible = live
    pos.needsUpdate = col.needsUpdate = true
  }

  /** For checks. */
  info() {
    const { mv } = this
    return { y: mv.y, grounded: mv.grounded, flipDir: mv.flipDir, blow: this.step, casting: this.bendOn, orb: this.flyT >= 0, target: this.lane, sparks: this.points.visible }
  }

  /** The hero as they were found, and everything of the drill out of the scene. */
  dispose(): void {
    this.clear()
    resetMove(this.mv)
    const s = this.o.hero.state
    Object.assign(s, { comboStep: -1, bend: null, grounded: true, vy: 0, height: 0, crouching: false, jumped: false, doubleJumped: false, flipped: false, landed: false, dodging: false, speed: 0, turnRate: 0, foeDist: Infinity, lookYaw: 0 })
    this.group.removeFromParent()
    for (const m of [this.ring, this.closing, this.orb]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    this.points.geometry.dispose()
    this.points.material.map?.dispose()
    this.points.material.dispose()
  }
}

const WHITE = new THREE.Color(0xffffff)

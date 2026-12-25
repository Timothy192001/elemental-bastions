// The things in one visit's scene, and how each answers. Everything is made at once, behind the city's loading veil: after
// that nothing is added, no shader is compiled and no light is lit.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { clamp01 } from '../../game/motion-math.ts'
import { Bird } from './bird.ts'
import { pullOf, strokeOf } from './doing.ts'
import { Fires, Motes } from './lights.ts'
import { BELL, BRAZIERS, PERCH, SIZE, fromSpot, type Spot } from './places.ts'
import { HANG, bellShape, buildStill, coloursOf, grain, ropeShape } from './shapes.ts'

/** The bell on its beam: how hard it is held by its rope, and how it swings free (1/s², 1/s). */
const SWING = { rope: 260, ropeDamp: 26, free: 21, freeDamp: 0.75, kick: 1.1 } as const
/** Where the hand takes the rope (m over the ground). */
const GRIP = 1.62

export class AmbientScene {
  readonly group = new THREE.Group()
  readonly bird: Bird
  readonly fires: Fires
  readonly motes = new Motes()
  readonly lit: boolean[] = BRAZIERS.map(() => false)
  /** the bell's angle, for checks */
  angle = 0
  private spin = 0
  private readonly rnd = makeRng(77)
  private readonly own: { dispose(): void }[] = []
  private readonly bell = new THREE.Group()
  private readonly clapper: THREE.Mesh
  private readonly rope: THREE.Mesh
  private readonly glow: THREE.Color
  private readonly spark = new THREE.Color(1, 0.72, 0.36)
  private readonly dye: THREE.Color
  private readonly calm: boolean
  private readonly wrist: [number, number, number] = [0, 0, 0]
  private readonly tip = new THREE.Vector2()
  private readonly near = { x: 0, z: 0 }
  private readonly petting = { along: 0, lift: 0, on: 0 }

  constructor(faction: FactionId, calm: boolean) {
    const c = coloursOf(faction)
    this.calm = calm
    this.glow = new THREE.Color(c.fire)
    this.dye = new THREE.Color(c.accent)
    this.group.name = 'city-ambient-interactables'
    const map = this.keep(grain())
    const rough = this.keep(new THREE.MeshStandardMaterial({ name: 'ambient-rough', vertexColors: true, map, bumpMap: map, bumpScale: 0.6, roughness: 0.86 }))
    const metal = this.keep(new THREE.MeshStandardMaterial({ name: 'ambient-metal', vertexColors: true, map, roughness: 0.42, metalness: 0.62, side: THREE.DoubleSide }))
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, name: string, shadow = true): THREE.Mesh => {
      const o = new THREE.Mesh(this.keep(g), m)
      o.name = `ambient-${name}`
      o.castShadow = shadow
      o.receiveShadow = true
      parent.add(o)
      return o
    }
    const still = buildStill(faction)
    mesh(still.rough, rough, this.group, 'still')
    mesh(still.metal, metal, this.group, 'still-metal')

    const tower = new THREE.Group()
    tower.position.set(BELL.x, 0, BELL.z)
    tower.rotation.y = BELL.yaw
    this.bell.position.y = HANG.y
    const { bell, clapper } = bellShape(c)
    mesh(bell, metal, this.bell, 'bell')
    this.clapper = mesh(clapper, metal, this.bell, 'clapper', false)
    this.clapper.position.y = -0.12
    this.rope = mesh(ropeShape(c), rough, tower, 'rope', false)
    tower.add(this.bell)

    this.bird = new Bird(faction, PERCH.yaw, calm)
    this.bird.group.position.set(PERCH.x, SIZE.perch.y, PERCH.z)
    this.fires = new Fires(c.fire, calm)
    this.group.add(tower, this.bird.group, this.fires.mesh, this.motes.mesh)
    this.hang()
  }

  private keep<T extends { dispose(): void }>(o: T): T {
    this.own.push(o)
    return o
  }

  /** The bell as its angle has it, and the rope from the end of its arm. */
  private hang(): void {
    const { angle, tip } = this
    this.bell.rotation.x = angle
    // (the clapper hangs straight until the bell comes to meet it)
    this.clapper.rotation.x = Math.max(-0.42, Math.min(0.42, -angle * 1.25))
    const y = HANG.ropeTop - HANG.y
    tip.set(y * Math.sin(angle) + SIZE.rope * Math.cos(angle), HANG.y + y * Math.cos(angle) - SIZE.rope * Math.sin(angle))
    this.rope.position.set(0, tip.y, tip.x)
  }

  /** `ringing`: seconds into a pull on the rope, or null; `stroking`: into petting the bird; `player`: where the hero is. */
  update(dt: number, player: { x: number; z: number }, fog: number, ringing: number | null, stroking: number | null): void {
    // the rope holds the bell only on its way down; it swings back by itself
    const pull = ringing === null ? 0 : pullOf(ringing)
    const steps = Math.max(1, Math.ceil(dt / (1 / 90)))
    const h = dt / steps
    if (pull > 0 || Math.abs(this.angle) + Math.abs(this.spin) > 1e-3) {
      const to = Math.asin(pull / SIZE.rope)
      const [k, d] = pull > 0 ? [SWING.rope, SWING.ropeDamp] : [SWING.free, SWING.freeDamp]
      for (let i = 0; i < steps; i++) {
        this.spin += ((to - this.angle) * k - this.spin * d) * h
        this.angle += this.spin * h
      }
      this.hang()
    }
    const { near, petting } = this
    near.x = player.x - PERCH.x
    near.z = player.z - PERCH.z
    if (stroking === null) petting.on *= 1 - clamp01(dt * 6)
    else {
      Object.assign(petting, strokeOf(stroking))
      petting.on = stroking > 0.4 && stroking < 2.25 ? 1 : 0
    }
    this.bird.update(dt, near, petting.on, petting.along)
    this.fires.update(dt, fog)
    this.motes.update(dt, fog)
    // now and then a spark goes up from a fire
    if (!this.calm && this.fires.mesh.visible && this.rnd() < dt * 2.2) {
      const i = Math.floor(this.rnd() * BRAZIERS.length)
      if (this.lit[i]) this.up(BRAZIERS[i], 1.25, 1, this.spark)
    }
  }

  /** `n` motes that rise from about a place. */
  private up(at: { x: number; z: number }, y: number, n: number, color: THREE.Color, size = 0.022): void {
    const { rnd } = this
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2
      const r = 0.05 + rnd() * 0.22
      this.motes.add(at.x + Math.sin(a) * r, y + rnd() * 0.15, at.z + Math.cos(a) * r, Math.sin(a) * 0.16, 0.5 + rnd() * 0.6, Math.cos(a) * 0.16, 0.9 + rnd() * 0.9, color, size * (0.7 + rnd() * 0.6))
    }
  }

  /** The bell is struck: it carries on by itself, dust falls from the roof, and the bird starts. */
  strike(first: boolean): void {
    this.spin += SWING.kick
    const { rnd } = this
    if (first && !this.calm) for (let i = 0; i < 7; i++) {
      const p = fromSpot(BELL, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5)
      this.motes.add(p.x, 3.9 + rnd() * 0.1, p.z, 0, -0.35 - rnd() * 0.25, 0, 1.5 + rnd(), this.dust, 0.02)
    }
    if (first) this.bird.startle()
  }
  private readonly dust = new THREE.Color(0.5, 0.44, 0.34)

  /** A flint is struck over the coals. */
  flint(i: number): void {
    const { rnd } = this
    const b = BRAZIERS[i]
    for (let n = 0; n < 7; n++) {
      const a = rnd() * Math.PI * 2
      const v = 0.3 + rnd() * 0.7
      this.motes.add(b.x, SIZE.bowl.y + 0.16, b.z, Math.sin(a) * v, 0.3 + rnd() * 0.6, Math.cos(a) * v, 0.3 + rnd() * 0.25, this.spark, -0.014 - rnd() * 0.008)
    }
  }

  /** It catches. True: it was the last one that was cold. */
  light(i: number): boolean {
    if (this.lit[i]) return false
    this.lit[i] = true
    this.fires.light(i)
    this.up(BRAZIERS[i], 1.1, this.calm ? 4 : 10, this.spark)
    if (!this.lit.every(Boolean)) return false
    for (const b of BRAZIERS) this.up(b, 1.3, this.calm ? 2 : 8, this.glow, 0.035)
    return true
  }

  /** The bird is pleased. */
  please(): void {
    this.bird.startle()
    this.up(PERCH, SIZE.perch.y + 0.45, this.calm ? 3 : 9, this.dye, 0.03)
  }

  /** Where the hero's right wrist belongs, in the city: seen from where they stand. */
  hand(kind: 'bell' | 'bird' | 'brazier', i: number, t: number, stand: Spot): readonly [number, number, number] {
    const { wrist } = this
    const [fx, fz] = [Math.sin(stand.yaw), Math.cos(stand.yaw)]
    if (kind === 'bell') {
      const p = fromSpot(BELL, 0.045, this.tip.x + 0.05)
      wrist[0] = p.x
      wrist[1] = GRIP - 0.08 + this.tip.y - HANG.ropeTop
      wrist[2] = p.z
    } else if (kind === 'bird') {
      const { along, lift } = strokeOf(t)
      const yaw = this.bird.group.rotation.y
      const back = 0.12 - along * 0.17
      wrist[0] = PERCH.x + Math.sin(yaw) * back - fx * 0.115
      wrist[1] = SIZE.perch.y + 0.55 - along * 0.13 + lift
      wrist[2] = PERCH.z + Math.cos(yaw) * back - fz * 0.115
    } else {
      const b = BRAZIERS[i]
      wrist[0] = b.x - fx * 0.39
      wrist[1] = SIZE.bowl.y + 0.27
      wrist[2] = b.z - fz * 0.39
    }
    return wrist
  }

  dispose(): void {
    this.group.removeFromParent()
    this.bird.dispose()
    this.fires.dispose()
    this.motes.dispose()
    for (const o of this.own) o.dispose()
    this.own.length = 0
  }
}

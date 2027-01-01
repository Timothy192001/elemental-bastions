// Boots in the Trial's pools: each time a sole goes down through the surface of a flooded crater, a ring opens under that
// boot and runs out over the water, breaking up the mirrored sky, and is gone on the lagoon's own timing. Nothing to press,
// nothing on the page, no mesh and no draw call: the crater water's one material learns the rings (water.ts). See README.md.
//
// The boots are read where the game hands its finished bodies over (`CharacterFlair.frame`, once a frame after every
// captain is posed and grounded): the player's, and the Trial foe's, from the captain rig's ankle and ball joints.
import type * as THREE from 'three'
import { CharacterFlair } from '../../character/flair.ts'
import { arenaPools } from '../../game/arena-set.ts'
import type { Captain } from '../../game/captain.ts'
import { currentMap } from '../../game/maps.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { WORLD_HALF } from '../../game/elements.ts'
import { GROUND_CELL, heightAt, surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Bed, BootTrack, CRATER, IO, Pools, REACH, RIPPLES, RingPool, ioArray, slotsFor, type GroundLike } from './rules.ts'
import { CraterWaters, ringUniforms, type RingUniforms } from './water.ts'

/** Seconds between two questions after the game's own quality. */
const TIER = 2
/** Metres round the pools within which a body's boots are read at all. */
const PAD = 1.6

type Frame = CharacterFlair['frame']

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Everything one mounted plugin keeps. Built once; a frame allocates nothing. */
export class CraterRipples {
  readonly pools = new Pools()
  readonly rings: RingPool
  readonly waters: CraterWaters
  readonly uniforms: RingUniforms
  /** player left, right; foe left, right */
  readonly tracks = [new BootTrack(), new BootTrack(), new BootTrack(), new BootTrack()]
  /** the ripple clock (s): runs with the bodies' frames, stands while paused */
  clock = 0
  /** the match is paused (told by the plugin's update): the bodies' frames go on, the water's clock does not */
  paused = false
  /** rings started, by who: player, foe (for checks) */
  readonly made = new Float64Array(2)
  /** the last ring: x, z, boot (0..3), kind (1 in, 2 striding), strength */
  readonly lastRing = new Float64Array(5)
  /** groups that came empty and are being filled: looked at again with whatever comes next, and at the next frame */
  readonly young = new Set<THREE.Object3D>()
  private map = ''
  private copied = -1
  /** the drawn ground round the pools */
  readonly bed = new Bed()
  /** the numbers a boot's step is given and answers, and a ring's */
  private readonly io = ioArray()
  private readonly out = new Float64Array(8)
  private readonly ground: GroundLike

  constructor(slots: number) {
    this.rings = new RingPool(slots)
    this.uniforms = ringUniforms(slots)
    this.waters = new CraterWaters(slots, this.uniforms)
    const bed = this.bed
    this.ground = {
      height(pool, io) {
        bed.into(pool, io)
        const h = io[IO.ground]
        if (h !== h) io[IO.ground] = surfaceAt(io[IO.x], io[IO.z])
      },
    }
  }

  /** The map being played: its pools (only when it changed). */
  readMap(): boolean {
    const map = currentMap()
    if (map.id === this.map) return false
    this.map = map.id
    this.pools.set(arenaPools(map))
    this.bed.fill(this.pools, heightAt, GROUND_CELL, WORLD_HALF)
    this.clear()
    return true
  }

  /** No rings, and every boot starts over (a new map, a rematch, the menu). */
  clear(): void {
    this.rings.clear()
    for (let i = 0; i < this.tracks.length; i++) this.tracks[i].forget()
    this.push()
  }

  /** One posed body (`who` 0 the player, 1 the foe); `dt` the frame's seconds (0 while paused). */
  body(cap: Captain | null | undefined, who: number, dt: number): void {
    const t0 = this.tracks[who * 2]
    const t1 = this.tracks[who * 2 + 1]
    if (!cap || this.pools.count === 0 || !cap.root.visible || cap.animator.lite) {
      t0.forget()
      t1.forget()
      return
    }
    const e = cap.root.matrixWorld.elements
    if (!this.pools.near(e[12], e[14], PAD)) {
      t0.forget()
      t1.forget()
      return
    }
    const boots = cap.animator.touching().boots
    if (boots.length !== 2) return
    const io = this.io
    io[IO.now] = this.clock
    io[IO.dt] = dt
    const size = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]) || 1
    // (read as they are: the game grounds every captain with its whole tree's matrices brought up to date, and its
    // contact pass refreshes both joints of a body near the eye again just before this)
    for (let k = 0; k < 2; k++) {
      const a = boots[k].foot.matrixWorld.elements
      const b = boots[k].ball.matrixWorld.elements
      // the sole (rules.ts `soleOf`, here without a call): its lowest point, and the spot that meets the water first
      const heel = a[13] - CRATER.ankle * size
      const toe = b[13] - CRATER.ball * size
      let w = 0.5 + (heel - toe) / (0.06 * size)
      w = w < 0 ? 0 : w > 1 ? 1 : w
      const u = 0.1 + 0.85 * w
      io[IO.x] = a[12] + (b[12] - a[12]) * u
      io[IO.y] = heel < toe ? heel : toe
      io[IO.z] = a[14] + (b[14] - a[14]) * u
      const track = k === 0 ? t0 : t1
      if (track.step(io, this.pools, this.ground) > 0) this.ring(track, who * 2 + k)
    }
  }

  private ring(track: BootTrack, boot: number): void {
    const p = this.pools.data
    const o = track.pool * 4
    const io = this.io
    const strength = io[IO.strength]
    // a harder footfall throws longer waves
    const k = strength / RIPPLES.step
    const r = this.out
    r[0] = io[IO.x]
    r[1] = io[IO.z]
    r[2] = io[IO.now]
    r[3] = strength
    r[4] = p[o]
    r[5] = p[o + 1]
    r[6] = p[o + 2] * REACH
    r[7] = k < 0.7 ? 0.85 : k > 1.8 ? 1.35 : 0.85 + (k - 0.7) * 0.45
    this.rings.add(r)
    this.made[boot < 2 ? 0 : 1]++
    const l = this.lastRing
    l[0] = r[0]
    l[1] = r[1]
    l[2] = boot
    l[3] = track.kind
    l[4] = strength
    this.push()
  }

  /** The clock goes on `dt` s. */
  tick(dt: number): void {
    this.clock += dt
    if (this.clock > CRATER.wind) {
      this.clock -= CRATER.wind
      this.rings.wind(CRATER.wind)
      for (let i = 0; i < this.tracks.length; i++) this.tracks[i].wind(CRATER.wind)
    }
    this.uniforms.uCfrNow.value = this.clock
    this.push()
  }

  /** Copies the rings into the uniforms when they changed. */
  push(): void {
    const r = this.rings
    if (r.version === this.copied) return
    this.copied = r.version
    const A = this.uniforms.uCfrA.value
    const B = this.uniforms.uCfrB.value
    for (let i = 0; i < r.slots; i++) {
      const o = i * 4
      A[i].set(r.a[o], r.a[o + 1], r.a[o + 2], r.a[o + 3])
      B[i].set(r.b[o], r.b[o + 1], r.b[o + 2], r.b[o + 3])
    }
  }

  dispose(): void {
    this.waters.dispose()
  }
}

let now: CraterRipples | null = null

const plugin: FeaturePlugin & { readonly now: CraterRipples | null } = {
  id: 'astra-crater-foot-ripples',
  label: 'Boot ripples in the Trial pools',

  mount(ctx: FeatureContext) {
    const scene = ctx.scene
    const lite = phone()
    const r = new CraterRipples(lite ? CRATER.slots.lite : CRATER.slots.full)
    now = r
    let live = true
    const fail = (e: unknown): void => {
      if (!live) return
      live = false
      console.error('astra-crater-foot-ripples is switched off', e)
      r.clear()
    }

    const calm = (s = getSettings()): void => {
      r.uniforms.uCfrGain.value = s.reduceMotion ? CRATER.calm : 1
    }
    calm()
    const unsubscribe = onSettingsChange(calm)

    // The water is met as it is put in the scene, before the game compiles the map's shaders. The Trial's field comes as
    // a group that is filled after it is added: such a group is looked at again with whatever comes next.
    const young = r.young
    const added = ({ child }: { child: THREE.Object3D }): void => {
      for (const o of young) r.waters.dress(o)
      r.waters.dress(child)
      if ((child as THREE.Group).isGroup) young.add(child)
    }
    const removed = ({ child }: { child: THREE.Object3D }): void => {
      young.delete(child)
      r.waters.forget(child)
    }
    r.waters.dress(scene)
    scene.addEventListener('childadded', added)
    scene.addEventListener('childremoved', removed)

    // the bodies, as the game hands them over finished
    const proto = CharacterFlair.prototype
    const had = Object.hasOwn(proto, 'frame')
    const frame = proto.frame
    const mine: Frame = function (this: CharacterFlair, dt, clock, player, foe, camera) {
      frame.call(this, dt, clock, player, foe, camera)
      if (!live) return
      try {
        // (the bodies' own step: real seconds, at most 0.1; the frame's rings are born before the clock moves on)
        const d = r.paused ? 0 : dt
        r.body(player, 0, d)
        r.body(foe, 1, d)
        r.tick(d)
      } catch (e) {
        fail(e)
      }
    }
    proto.frame = mine

    return () => {
      live = false
      unsubscribe()
      scene.removeEventListener('childadded', added)
      scene.removeEventListener('childremoved', removed)
      young.clear()
      if (proto.frame === mine) {
        if (had) proto.frame = frame
        else delete (proto as Partial<CharacterFlair>).frame
      }
      r.dispose()
      if (now === r) now = null
    }
  },

  update(ctx, dt) {
    const r = now
    if (!r) return
    if (r.young.size) {
      for (const o of r.young) r.waters.dress(o)
      r.young.clear()
    }
    r.readMap()
    if (ctx.mode !== modeWas) {
      modeWas = ctx.mode
      r.clear()
    }
    const ph = ctx.phase
    if (ph !== phaseWas) {
      // a rematch, the next match, the menu: nothing of the last one lies on the water
      if (ph === 'menu' || ph === 'intro' || (ph === 'play' && phaseWas !== 'intro')) r.clear()
      phaseWas = ph
    }
    r.paused = ctx.paused
    if (r.pools.count === 0) return
    if ((tierWait -= dt) <= 0) {
      tierWait = TIER
      let tier = 'medium'
      try {
        tier = ctx.hook<{ tier: string }>('perfInfo').tier
      } catch {
        /* (a game without the hook: the middle share) */
      }
      r.rings.use(slotsFor(r.rings.slots, phone() ? 'low' : tier))
    }
  },

  onModeChange(_ctx, mode) {
    modeWas = mode
    now?.clear()
  },

  /** What there is now, for checks. */
  get now() {
    return now
  },
}

let modeWas = ''
let phaseWas = ''
let tierWait = 0

export default plugin

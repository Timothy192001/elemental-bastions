// Combat impact polish: every blow of a fight the player is in lands with a short, sharp answer in its faction's own way,
// one on one (Practice, the Duel, both Trials), in a base siege (Attack and Defend) and in the raid on the city's walls
// (Defend): sparks, a shock ring or a burst; a tremble of the picture on a hard one, and a breath of a hold where the game
// has none; and a snap, a knock and a tail on top of the game's own sounds. What the game or another feature does already
// is not done twice: rules.ts `DOES` says what happens when, README.md why. No light, no button, nothing on the page.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { CityStand } from '../../bases/integration/city-defense/index.ts'
import { AudioBus } from '../../game/audio.ts'
import { GameFeel } from '../../game/feel.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { MatchEar } from './match.ts'
import { HitMesh } from './mesh.ts'
import { HitPool } from './pool.ts'
import { RaidEar, type RaidHost } from './raid.ts'
import {
  Breath, CALM, LOOKS, LOUD, NEAR, Pace, SEEN, SHARE, Tremor, doesIn, fightOf, heardFrom, nearness, tierFrom,
  type Fight, type Hit, type LookId, type Moment, type Tier,
} from './rules.ts'
import { LayerSound } from './sound.ts'
import { around } from './wrap.ts'

/** seconds between two looks at the quality, and between two takes of a sound that are made */
const ASK = 2
const MAKE = 0.05

/** The game's own sound: whoever answers the hook that tells of it. Null: then there is only something to see. */
function busOf(ctx: FeatureContext): AudioBus | null {
  let bus: AudioBus | null = null
  const off = around(AudioBus.prototype, 'getMixer', (own) => function (this: AudioBus) {
    bus = this
    return own.call(this)
  })
  try {
    ctx.hook('audioDebug')
  } catch {
    // (none, then)
  } finally {
    off()
  }
  return bus
}

export class Impact implements RaidHost {
  readonly pool = new HitPool()
  readonly pace = new Pace()
  readonly tremor = new Tremor()
  readonly breath = new Breath()
  readonly sound: LayerSound | null
  /** the match's field has one from the start; the raid's city, which is another scene, gets one as a raid begins */
  readonly field: HitMesh
  city: HitMesh | null = null
  fight: Fight | null = null
  mine: FactionId = 'stone'
  /** how often each moment was told in this visit (for checks) */
  readonly told: Partial<Record<Moment, number>> = {}
  private readonly ctx: FeatureContext
  private readonly match: MatchEar
  private readonly raid: RaidEar
  private readonly offs: (() => void)[]
  private stand: CityStand | null = null
  private eye: THREE.Camera
  private tier: Tier = 'medium'
  private calm = false
  /** share of a tremble that the settings leave */
  private shake = 1
  private clock = 0
  private asked = -99
  private made = -99
  private broken = false
  private readonly turn = new THREE.Quaternion()
  private readonly back = new THREE.Quaternion()
  private readonly angles = new THREE.Euler()
  private readonly size = new THREE.Vector2()
  private turned = false

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.eye = ctx.camera
    this.field = new HitMesh(ctx.scene, this.pool)
    const bus = busOf(ctx)
    this.sound = bus && new LayerSound(bus)
    this.match = new MatchEar(ctx, this)
    this.raid = new RaidEar(this)
    const read = (): void => {
      const s = getSettings()
      this.calm = s.reduceMotion
      this.shake = s.screenShake && !s.reduceMotion ? Math.min(1, Math.max(0, s.shakeIntensity)) : 0
    }
    read()
    const polish = this
    this.offs = [
      onSettingsChange(read),
      // the game shakes its camera between these two, every frame of a match: so do we, and first out is last in
      around(GameFeel.prototype, 'apply', (own, on) => function (this: GameFeel, dt: number) {
        own.call(this, dt)
        if (on()) polish.tremble(dt)
      }),
      around(GameFeel.prototype, 'remove', (own, on) => function (this: GameFeel) {
        if (on()) polish.still()
        own.call(this)
      }),
    ]
  }

  // ---- what lands ----

  /** All that is told goes through here: what it is, whose, where, and how large. */
  tell(m: Moment, f: FactionId, at: Hit, size = 1): void {
    const { fight, sound } = this
    const does = fight && doesIn(fight, this.ctx.mode, m, f)
    if (!does) return
    this.told[m] = (this.told[m] ?? 0) + 1
    if (does.look) this.draw(does.look, f, at, size)
    if (does.sound && sound) {
      const range = heardFrom(m)
      sound.play(does.sound, f, LOUD[fight] * (does.loud ?? 1) * nearness(at.far, range[0], range[1]), at.far > 3 ? this.side(at) * 0.6 : 0)
    }
    if (does.shake) this.tremor.start(does.shake * this.shake * nearness(at.far, NEAR.shake[0], NEAR.shake[1]))
    if (does.hold && at.far === 0) this.breath.ask()
  }

  private draw(id: LookId, f: FactionId, at: Hit, size: number): void {
    const mesh = this.stand ? this.city : this.field
    if (!mesh) return
    const e = this.eye.matrixWorld.elements
    const dx = at.x - e[12]
    const dy = at.y - e[13]
    const dz = at.z - e[14]
    const seen = SEEN[this.quality()]
    if (dx * dx + dy * dy + dz * dz > seen * seen || !this.pace.ask(id)) return
    const flat = 'flat' in LOOKS[id]
    const share = SHARE[this.tier] * LOAD_SHED.share * (this.calm ? CALM : 1)
    this.pool.add(id, f, at.x, at.y, at.z, flat ? 0 : at.nx, flat ? 1 : at.ny, flat ? 0 : at.nz, at.floor, size, share, this.calm ? 0 : 1)
    mesh.sync()
  }

  /** Which side of the picture it is on, -1 (left) to 1. */
  private side(at: Hit): number {
    const e = this.eye.matrixWorld.elements
    const dx = at.x - e[12]
    const dz = at.z - e[14]
    return (dx * e[0] + dz * e[2]) / Math.max(1, Math.sqrt(dx * dx + dz * dz))
  }

  /** The quality there is now, asked for now and then and only when something lands. */
  private quality(): Tier {
    if (this.clock - this.asked < ASK) return this.tier
    this.asked = this.clock
    const s = this.stand ? this.ctx.hook<{ quality?: string } | null>('cityInfo')?.quality : this.ctx.hook<{ tier?: string }>('perfInfo').tier
    return (this.tier = tierFrom(s))
  }

  // ---- the picture ----

  private tremble(dt: number): void {
    if (this.stand) return
    this.tremor.step(dt)
    this.turned = this.shudder(this.ctx.camera)
  }

  /** The camera as it was before `tremble`. */
  private still(): void {
    if (!this.turned) return
    this.turned = false
    this.ctx.camera.quaternion.multiply(this.back.copy(this.turn).conjugate())
  }

  private shudder(camera: THREE.PerspectiveCamera): boolean {
    const { tremor } = this
    if (tremor.left <= 0) return false
    // (as far as the camera has to turn for one pixel of the page)
    const px = (camera.fov * Math.PI) / 180 / Math.max(1, this.ctx.renderer.getSize(this.size).y)
    camera.quaternion.multiply(this.turn.setFromEuler(this.angles.set(tremor.pitch * px, tremor.yaw * px, tremor.roll * px)))
    return true
  }

  // ---- the raid on the city ----

  raidBegins(stand: CityStand, scene: THREE.Object3D): void {
    this.leave()
    this.stand = stand
    this.mine = this.ctx.hook<{ faction?: FactionId } | null>('cityInfo')?.faction ?? this.mine
    this.fight = 'raid'
    this.asked = -99
    this.city = new HitMesh(scene, this.pool)
    this.city.look()
  }

  take(dt: number): number {
    return this.breath.take(dt)
  }

  placed(camera: THREE.PerspectiveCamera, dt: number, free: boolean): void {
    this.eye = camera
    this.tremor.step(dt)
    // (the city places it anew every frame: nothing has to be taken back)
    if (free) this.shudder(camera)
  }

  private leave(): void {
    this.stand = null
    this.fight = null
    this.eye = this.ctx.camera
    this.raid.clear()
    this.rest()
    this.city?.dispose()
    this.city = null
  }

  // ---- the clock ----

  /** Every frame, before the game's own. */
  update(dt: number): void {
    if (this.broken) return
    const { ctx, pool, sound } = this
    this.clock += dt
    if (sound && !sound.ready && this.clock - this.made > MAKE) {
      this.made = this.clock
      sound.prepare()
    }
    // (the player has left the wall: its picture is gone)
    if (this.stand && !this.stand.defense.group.parent) this.leave()
    if (!this.stand) {
      const now = fightOf(ctx.mode, ctx.phase)
      if (now !== this.fight) {
        this.fight = now
        this.match.clear()
        this.mine = toFaction(ctx.element)
        if (now) this.field.look()
      }
    }
    if (!this.fight || ctx.paused) return
    this.pace.step(dt)
    if (!this.stand) this.match.step(dt)
    if (!pool.top) return
    pool.step(dt)
    ;(this.city ?? this.field).sync()
  }

  /** Nothing is on its way any more. */
  private rest(): void {
    this.still()
    this.tremor.clear()
    this.breath.clear()
    this.pool.clear()
    this.field.sync()
    this.city?.sync()
    this.sound?.voices.clear()
  }

  onModeChange(mode: string): void {
    // (a raid goes on under the base's screens)
    if (this.stand && mode !== 'city' && mode !== 'base') this.leave()
    else if (!this.stand) {
      this.fight = null
      this.match.clear()
      this.rest()
    }
  }

  /** These run inside the game's own frame and must never stop it: it goes on without us. */
  fail(e: unknown): void {
    if (this.broken) return
    this.broken = true
    console.error('combat-impact-polish: switched off', e)
    this.dispose()
  }

  dispose(): void {
    this.match.dispose()
    this.raid.dispose()
    for (const off of this.offs) off()
    this.offs.length = 0
    this.leave()
    this.field.dispose()
  }

  /** For checks. */
  info() {
    return {
      fight: this.fight, mine: this.mine, tier: this.tier, broken: this.broken, told: { ...this.told }, live: this.pool.top, ...this.pool.made,
      ...this.tremor.made, ...this.breath.made, sound: this.sound && { ready: this.sound.ready, ...this.sound.voices.made },
    }
  }
}

/** The one there is (for checks). */
export let impact: Impact | null = null

const plugin: FeaturePlugin = {
  id: 'combat-impact-polish',
  label: 'Combat impact polish',
  // (the menu too: the sounds are made there, one now and then, once a tap has let sound begin)
  modes: ['menu', 'duel', 'trial', 'trial2', 'siege', 'city', 'base'],
  mount(ctx) {
    const mine = (impact = new Impact(ctx))
    return () => {
      mine.dispose()
      impact = null
    }
  },
  update(_ctx, dt) {
    impact?.update(dt)
  },
  onModeChange(_ctx, mode) {
    impact?.onModeChange(mode)
  },
}
export default plugin

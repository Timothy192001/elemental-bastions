// The modifiers at work in one duel. The match is reached through the game's own hooks only: `duelInfo` tells of it,
// `warp` / `warpFoe` carry a fighter with the wind, `hurtPlayer` / `labStrike` burn one, and the feet are the shared
// numbers of `MOVE`, which are put back when the duel is over.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { arenaPools, arenaProps, meadowSolids, propCircles } from '../../game/arena-set.ts'
import { currentMap } from '../../game/maps.ts'
import { MOVE } from '../../game/move.ts'
import { slideVelocity, type Circle } from '../../game/sim.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { STORM, WIND, WIND_CLOCK, gustAt } from '../../game/wind.ts'
import type { FeatureContext } from '../types.ts'
import { ArenaGround, onGround } from './ground.ts'
import { ArenaMotes, MOTES } from './motes.ts'
import { GUST, MOLTEN, MoltenFloor, burnOf, lace, windPush, type ModifierId } from './rules.ts'

interface Side { id: number; x: number; z: number; hp: number; alive: boolean; maxHp?: number }
interface DuelInfo { active: boolean; phase?: string; round?: number; standoff?: boolean; player?: Side; foe?: Side }

const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
export const duelOn = (ctx: FeatureContext): boolean => DUELS.has(ctx.mode) && (ctx.phase === 'intro' || ctx.phase === 'play' || ctx.phase === 'ending')

/** One fighter as the modifiers see them. */
class Body {
  readonly id: number
  private x: number
  private z: number
  /** m/s over the ground, eased */
  speed = 0
  burnT = 0

  constructor(s: Side) {
    this.id = s.id
    this.x = s.x
    this.z = s.z
  }

  see(s: Side, dt: number): void {
    const v = dt > 0 ? Math.min(20, Math.hypot(s.x - this.x, s.z - this.z) / dt) : 0
    this.speed += (v - this.speed) * Math.min(1, dt * 12)
    this.x = s.x
    this.z = s.z
  }

  /** The wind has carried them: that is not running. */
  carried(x: number, z: number): void {
    this.x = x
    this.z = z
  }
}

export class ArenaRun {
  readonly on: readonly ModifierId[]
  readonly floor: MoltenFloor | null
  readonly ground: ArenaGround | null
  readonly motes: ArenaMotes
  /** for checks: metres carried by the wind and burns, each of player and foe */
  readonly told = { blown: [0, 0], burns: [0, 0] }
  private readonly ctx: FeatureContext
  private readonly me: Body
  private readonly foe: Body
  private readonly solids: Circle[]
  private readonly back: () => void
  private readonly storm = STORM.value
  private readonly wind: boolean
  private round = 0
  private time = 0

  private constructor(ctx: FeatureContext, on: readonly ModifierId[], me: Side, foe: Side, tier: keyof typeof MOTES, calm: boolean) {
    this.ctx = ctx
    this.on = on
    this.me = new Body(me)
    this.foe = new Body(foe)
    const map = currentMap()
    this.solids = [...arenaProps(map).flatMap(propCircles), ...(map.trial ? meadowSolids() : [{ x: 0, z: 0, r: 1.55 }])]
    const pools = arenaPools(map)
    const dry = (x: number, z: number, r: number): boolean => {
      for (const p of pools) if (Math.hypot(p.x - x, p.z - z) < p.r + r) return false
      return map.trial === true || Math.hypot(x, z) > r + 2
    }
    this.floor = on.includes('molten-floor') ? new MoltenFloor(makeRng(foe.id * 7919 + 17), dry) : null
    this.ground = onGround(on) ? new ArenaGround(on, calm) : null
    this.motes = new ArenaMotes(on, Math.round(MOTES[tier] * (calm ? 0.5 : 1)), makeRng(4177))
    this.show()
    this.wind = on.includes('high-wind')
    this.back = lace(on, MOVE as unknown as Record<string, unknown>)
    // (the grass, the banners and the cloth lean into it too)
    if (this.wind) STORM.value = Math.max(this.storm, 1)
  }

  /** The duel that is on, or null while it is still being set up. */
  static find(ctx: FeatureContext, on: readonly ModifierId[], tier: keyof typeof MOTES, calm: boolean): ArenaRun | null {
    const d = ctx.hook<DuelInfo>('duelInfo')
    return d.active && d.player && d.foe ? new ArenaRun(ctx, on, d.player, d.foe, tier, calm) : null
  }

  private show(): void {
    const { scene, renderer, camera } = this.ctx
    const all = [this.motes.mesh, ...(this.ground ? [this.ground.mesh] : [])]
    // compiled before the first frame shows them, for a texture like the one a match is drawn into
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    try {
      for (const m of all) renderer.compile(m, camera, scene)
    } finally {
      renderer.setRenderTarget(was)
      target.dispose()
    }
    scene.add(...all)
  }

  /** One frame. False: this duel is over, or another one has begun. */
  update(dt: number): boolean {
    const { ctx } = this
    if (!duelOn(ctx)) return false
    if (ctx.paused) return true
    const d = ctx.hook<DuelInfo>('duelInfo')
    if (!d.active || d.player?.id !== this.me.id || d.foe?.id !== this.foe.id) return false
    this.time += dt
    this.me.see(d.player, dt)
    this.foe.see(d.foe, dt)
    if (d.round !== this.round) {
      this.round = d.round ?? 0
      this.floor?.quiet()
    }
    // (the blade duel at a round's start is the two of them alone)
    if (ctx.phase === 'play' && d.phase === 'fight' && !d.standoff) this.act(dt, d.player, d.foe)
    else if (d.phase === 'outro') this.floor?.quiet()
    this.ground?.update(this.time, this.floor?.pools ?? null)
    this.motes.update(this.time, d.player.x, surfaceAt(d.player.x, d.player.z), d.player.z, gustAt(d.player.x, d.player.z, WIND_CLOCK.value))
    return true
  }

  private act(dt: number, me: Side, foe: Side): void {
    if (!this.wind && !this.floor) return
    const { ctx } = this
    const up = ctx.player()?.y ?? 0
    const foeUp = ctx.hook<{ y: number } | null>('unit', foe.id)?.y ?? 0
    if (this.wind) {
      if (me.alive) this.blow(this.me, me, up, dt, 'warp')
      if (foe.alive) this.blow(this.foe, foe, foeUp, dt, 'warpFoe')
    }
    if (!this.floor) return
    this.floor.step(dt, me, foe)
    const mine = this.burn(this.me, me, up, ctx.player()?.maxHp ?? me.hp, ctx.element === 'fire', MOLTEN.tick, dt)
    if (mine > 0) {
      ctx.hook('hurtPlayer', mine, 0)
      this.told.burns[0]++
    }
    const theirs = this.burn(this.foe, foe, foeUp, foe.maxHp ?? foe.hp, false, MOLTEN.foeTick, dt)
    if (theirs > 0) {
      ctx.hook('labStrike', foe.id, 'fire', false, theirs)
      this.told.burns[1]++
    }
  }

  private blow(b: Body, s: Side, up: number, dt: number, by: 'warp' | 'warpFoe'): void {
    const v = windPush(gustAt(s.x, s.z, WIND_CLOCK.value), up > 0.05, b.speed)
    if (v <= 0) return
    let vx = WIND.dirX * v
    let vz = WIND.dirZ * v
    // never out over the ring, never into what stands there
    const far = Math.hypot(s.x, s.z)
    const out = (s.x * vx + s.z * vz) / (far || 1)
    if (far > GUST.edge && out > 0) {
      vx -= (s.x / far) * out
      vz -= (s.z / far) * out
    }
    const go = slideVelocity(s.x, s.z, vx, vz, 0.5, this.solids)
    const x = s.x + go.vx * dt
    const z = s.z + go.vz * dt
    this.ctx.hook(by, x, z)
    b.carried(x, z)
    this.told.blown[b === this.me ? 0 : 1] += Math.hypot(go.vx, go.vz) * dt
  }

  /** Health the floor takes from them now (0: none). */
  private burn(b: Body, s: Side, up: number, maxHp: number, flame: boolean, every: number, dt: number): number {
    b.burnT = Math.max(0, b.burnT - dt)
    if (!s.alive || b.burnT > 0 || !this.floor?.under(s.x, s.z, up)) return 0
    b.burnT = every
    return burnOf(s.hp, maxHp, flame, every)
  }

  dispose(): void {
    this.back()
    if (this.wind && STORM.value === Math.max(this.storm, 1)) STORM.value = this.storm
    this.ground?.dispose()
    this.motes.dispose()
  }
}

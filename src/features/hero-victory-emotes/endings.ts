// Ties it together: sees that a fight is over, gives the fighters their figures, the picture its camera and the winner an
// aura, in the match field and in the walkable city's raid. Holds no game rule and changes none.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { CityStand } from '../../bases/integration/city-defense/index.ts'
import type { FightClock } from '../../character/stances/index.ts'
import type { Captain, CaptainAnimator, CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { isDuelMode, type ModeId } from '../../game/modes.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt, heightAt } from '../../game/terrain.ts'
import type { BaseHero } from '../../bases/hero/index.ts'
import type { FeatureContext } from '../types.ts'
import { Act } from './act.ts'
import { Aura } from './aura.ts'
import { Framing } from './camera.ts'
import { SHOT, type Spot } from './shot.ts'
import { VEIL, Veil, film } from './veil.ts'

/** s after the last blow before the camera sets out */
const LEAD = 0.25

/** How a fight stands, for this feature: 'win' / 'lose' once it is decided for good. */
export function decided(mode: string, clock: FightClock, status: () => string | undefined): 'win' | 'lose' | null {
  if (!isDuelMode(mode as ModeId)) return null
  if (clock.over) return clock.over
  const { duel } = clock
  if (!duel || (duel.phase !== 'outro' && duel.phase !== 'done')) return null
  const s = status()
  return s === 'won' ? 'win' : s === 'lost' ? 'lose' : null
}

/** Are the two still on one field? A team fight parks the duel's own foe far outside it and goes straight to its end
 *  sheet: nothing for us. */
export function together(a: THREE.Object3D | null | undefined, b: THREE.Object3D | null | undefined): boolean {
  let top = b
  while (top?.parent) top = top.parent
  return !!a && !!b && !!(top as THREE.Scene).isScene && a.getWorldPosition(P).distanceTo(b.getWorldPosition(Q)) < 80
}
const P = new THREE.Vector3()
const Q = new THREE.Vector3()

/** The scene's light on something small and unshaded: its lamps, taken together. */
function lightOf(scene: THREE.Object3D, out: THREE.Color): void {
  out.setRGB(0.12, 0.12, 0.12)
  scene.traverse((o) => {
    const sky = (o as THREE.HemisphereLight).isHemisphereLight
    if (!sky && !(o as THREE.DirectionalLight).isDirectionalLight) return
    const { color, intensity } = o as THREE.Light
    const k = (intensity * (sky ? 0.8 : 0.5)) / Math.PI
    out.r += color.r * k
    out.g += color.g * k
    out.b += color.b * k
  })
  const top = Math.max(out.r, out.g, out.b)
  if (top > 1.3) out.multiplyScalar(1.3 / top)
}

interface Raid {
  readonly stand: CityStand
  readonly aura: Aura
  act: Act | null
  veil: Veil | null
  framing: Framing | null
  t: number
}

export class Endings {
  private readonly ctx: FeatureContext
  /** whoever is in the picture's fight and decided about */
  private readonly acts = new Map<MotionBody, Act>()
  private readonly aura: Aura
  private over: 'win' | 'lose' | null = null
  private t = 0
  private me: Act | null = null
  private foe: Act | null = null
  private framing: Framing | null = null
  /** what was pinned last, to see whether somebody else has taken the camera since */
  private pinned: Spot | null = null
  private readonly from = [0, 0, 0]
  private readonly to = [0, 0, 0]
  private raid: Raid | null = null

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.aura = new Aura(ctx.scene)
  }

  /** For checks. */
  get info(): object {
    const tell = (a: Act | null | undefined): object | null => (a ? { faction: a.faction, win: a.win, kind: a.kind, t: a.show?.t ?? -1, name: a.show?.figure.name } : null)
    const f = this.raid?.framing ?? this.framing
    return { over: this.over, me: tell(this.raid?.act ?? this.me), foe: tell(this.foe), shot: f && { ...f.shot, t: f.t }, pinned: !!this.pinned, waiting: !!this.raid?.veil?.up }
  }

  owns(body: MotionBody): boolean {
    return this.acts.size > 0 && this.acts.has(body)
  }

  /** After a body was posed. True: leave its boots alone. */
  lay(animator: CaptainAnimator, dt: number, s: CaptainState): boolean {
    const body = this.acts.size > 0 && animator.motion?.body
    const act = body && this.acts.get(body)
    return !!act && act.lay(dt, s)
  }

  // ---- a match

  /** Once a frame, from where the game tells its fighters' stances how the match stands. */
  match(clock: FightClock, player: Captain | null | undefined, foe: Captain | null | undefined): void {
    if (this.raid) return
    const now = this.over && clock.duel?.phase !== 'intro' && clock.duel?.phase !== 'fight' ? this.over : decided(this.ctx.mode, clock, () => this.ctx.hook<{ status?: string }>('duelInfo').status)
    if (this.over && !clock.over && clock.duel?.phase !== 'outro' && clock.duel?.phase !== 'done') return this.clear()
    if (now === this.over) {
      this.me?.cool()
      this.foe?.cool()
      return
    }
    this.over = now
    this.t = 0
    if (!now || !together(player?.root, foe?.root)) return
    this.me = this.cast(player, now === 'win')
    this.foe = this.cast(foe, now === 'lose')
    if (!this.me) return
    film(true)
    lightOf(this.ctx.scene, this.aura.mesh.material.uniforms.uSun.value as THREE.Color)
  }

  private cast(cap: Captain | null | undefined, win: boolean): Act | null {
    const drive = cap?.animator.motion
    if (!cap || !drive) return null
    const act = new Act(win, toFaction(drive.element as ElementId), drive.body, cap.root, cap.material, surfaceAt)
    this.acts.set(drive.body, act)
    return act
  }

  /** Each frame, on every screen. */
  update(dt: number): void {
    const { ctx, raid } = this
    if (raid && ctx.mode !== 'city') this.leaveRaid()
    if (!this.over) return
    if (!isDuelMode(ctx.mode as ModeId) || ctx.phase === 'menu' || ctx.phase === 'intro') return this.clear()
    if (ctx.paused) return
    this.t += dt
    this.me?.tick(dt)
    this.foe?.tick(dt)
    this.shine(this.aura, this.me, this.foe)
    if (this.me && this.t > LEAD) this.film(dt, this.me)
  }

  private film(dt: number, me: Act): void {
    const { camera } = this.ctx
    if (!this.framing) {
      const wall = (x: number, y: number, z: number): boolean => {
        const w = this.ctx.hook<{ x: number; z: number; r: number } | null>('nearestWall', x, z)
        return !!w && y < heightAt(x, z) + 3 && Math.hypot(w.x - x, w.z - z) < w.r + 0.25
      }
      this.framing = new Framing(me.win ? 'victory' : 'rise', camera, me.at, this.foe?.at ?? null, getSettings().reduceMotion, wall, heightAt)
    } else if (!this.mine()) {
      // photo mode, or whoever else asked for the camera, keeps it
      this.pinned = null
      return
    }
    const { framing, from, to } = this
    // (once it stands still, so does the pin)
    if (framing.t > SHOT.settle && this.pinned) return
    framing.step(dt, me.at)
    const { eye, aim } = framing
    from[0] = eye.x
    from[1] = eye.y - heightAt(eye.x, eye.z)
    from[2] = eye.z
    to[0] = aim.x
    to[1] = aim.y - heightAt(aim.x, aim.z)
    to[2] = aim.z
    this.ctx.hook('pinCamera', from, to)
    this.pinned = eye
  }

  private mine(): boolean {
    const p = this.ctx.camera.position
    const q = this.pinned
    // (the match's own shake is far less than this)
    return !!q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.9
  }

  private shine(aura: Aura, ...acts: (Act | null)[]): void {
    aura.begin()
    for (const a of acts) if (a?.show) aura.add(a.faction, a.at.x, a.at.y, a.at.z, a.show.t, a.show.aura, !a.win)
    aura.end()
  }

  /** The next fight, or none: everything back as it was. */
  clear(): void {
    if (this.me) film(false)
    if (this.pinned && this.mine()) this.ctx.hook('pinCamera', null)
    this.over = this.me = this.foe = this.framing = this.pinned = null
    this.acts.clear()
    this.aura.begin()
    this.aura.end()
  }

  // ---- the raid on the walkable city

  /** After one frame of a raid, with its camera (`pinned`: somebody has it). */
  city(stand: CityStand, dt: number, hero: BaseHero | null, camera: THREE.PerspectiveCamera, pinned: boolean): void {
    if (this.raid?.stand !== stand) {
      this.leaveRaid()
      this.clear()
      let top: THREE.Object3D = stand.defense.group
      while (top.parent) top = top.parent
      this.raid = { stand, aura: new Aura(top), act: null, veil: null, framing: null, t: 0 }
    }
    const raid = this.raid!
    const { defense } = stand
    if (!defense.raid.over || !hero) return
    const { space, faction } = defense.walls
    const won = defense.raid.phase === 'held'
    const still = getSettings().reduceMotion
    const feet = hero.root.position.y
    if (!raid.act) {
      const body = hero.captain.animator.motion?.body
      if (!body) return
      raid.act = new Act(won, faction as FactionId, body, hero.captain.root, hero.captain.material, (x, z) => space.floorAt(x, z, feet))
      this.acts.set(body, raid.act)
      lightOf(raid.aura.mesh.parent!, raid.aura.mesh.material.uniforms.uSun.value as THREE.Color)
      const page = defense.walls.hud?.root.closest<HTMLElement>('.ebct-root')
      if (page && !still) raid.veil = new Veil(page, won ? VEIL.held : VEIL.lost)
    }
    raid.t += dt
    raid.veil?.step(dt)
    this.shine(raid.aura, raid.act)
    if (raid.t < LEAD && !still) return
    raid.framing ??= new Framing(won ? 'victory' : 'sink', camera, raid.act.at, null, still, (x, y, z) => space.solidAt(x, y, z), (x, z) => space.floorAt(x, z, feet + 1))
    raid.framing.step(dt, raid.act.at)
    if (pinned) return
    const { eye, aim } = raid.framing
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(aim.x, aim.y, aim.z)
  }

  leaveRaid(): void {
    const { raid } = this
    if (!raid) return
    this.raid = null
    raid.veil?.drop()
    raid.aura.dispose()
    this.acts.clear()
  }

  dispose(): void {
    this.leaveRaid()
    this.clear()
    this.aura.dispose()
    Veil.clean()
  }
}

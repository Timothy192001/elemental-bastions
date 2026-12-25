// One stand on the walls in the running city: the raid (`CityDefense`), its page, the hero up on the ramparts and the
// camera. `city-details/in-game.ts` makes it when "Defend" is pressed and throws it away when the player leaves.
import * as THREE from 'three'
import type { BaseHero } from '../../hero/index.ts'
import { FACTION_COLORS } from '../../core/index.ts'
import type { WalkerInput } from '../../walker/index.ts'
import { RampartWalker } from '../../city-expansion/wall-defense/index.ts'
import { CityDefense, type CityDefenseOptions } from './defense.ts'
import { DefenseHud, GATE_KEYS, type GateAct } from './hud.ts'

/** Out in the field nobody walks further than this. */
const FIELD = { x: 58, z: 98 } as const
/** Seconds between walking and looking along a cannon. */
const MAN = 0.3

export interface StandOptions extends Omit<CityDefenseOptions, 'hud' | 'onLook' | 'onDown' | 'onSound'> {
  root: HTMLElement
  sound?: (by: 'siege' | 'element', cue: string, size: number) => void
  again: () => void
  leave: () => void
}

export class CityStand {
  readonly defense: CityDefense
  readonly walker: RampartWalker
  private readonly hud: DefenseHud
  private readonly o: StandOptions
  private lookX = 0
  private lookY = 0
  private jump = false
  private manned = 0
  private readonly eye = new THREE.Vector3()
  private readonly aim = new THREE.Vector3()
  private readonly to = new THREE.Vector3()

  constructor(o: StandOptions) {
    this.o = o
    const { root, sound, again, leave, ...rest } = o
    this.defense = new CityDefense({
      ...rest,
      hud: root,
      onLook: (dx, dy) => {
        this.lookX += dx
        this.lookY += dy
      },
      onSound: (s, at) => {
        const near = this.walker ? Math.hypot(at.x - this.walker.state.x, at.z - this.walker.state.z) : 40
        const size = s.size * Math.max(0, 1 - near / 85)
        if (size > 0.08) sound?.(s.by, s.cue, size)
      },
      onDown: () => {
        Object.assign(this.walker.state, { x: 0, y: 0, z: 26, yaw: 0 })
        this.hud.say('Your soldiers carried you back inside.')
      },
      onPhase: (phase, wave) => {
        if (phase === 'wave') this.hud.say(wave === 1 ? 'They are coming up the gate road.' : `Wave ${wave}!`)
        else if (phase === 'rest') this.hud.say('Wave beaten. Repair crews are out.')
        o.onPhase?.(phase, wave)
      },
    })
    const { space } = this.defense.walls
    // up beside the stairs, looking out over the gate road
    this.walker = new RampartWalker(space, { x: 9.6, z: 40.4, y: space.plan.height, yaw: -0.18 })
    this.walker.orbit.pitch = 0.42
    this.hud = new DefenseHud(root, `#${FACTION_COLORS[o.faction].accent.toString(16).padStart(6, '0')}`, { act: (a) => this.act(a), again, leave })
    this.hud.update(this.defense.report())
  }

  act(what: GateAct): void {
    const d = this.defense
    if (d.raid.over) return
    const out = d.walls.abroad > 0
    if (what === 'wave') d.raid.sound()
    else if (what === 'drop') {
      if (!d.drop()) this.hud.say(`${d.gate.drop.spec.name} is being filled again.`)
    } else if (what === 'portcullis') {
      if (!d.portcullis()) this.hud.say(out ? 'Not while our own are outside the gate.' : 'It is moving already.')
    } else if (!d.brace()) this.hud.say(out ? 'Not while our own are outside the gate.' : 'The doors have to be shut first.')
  }

  /** True: the key was for this. Digits are the orders' while their bar is open, and nobody's otherwise. */
  key(e: KeyboardEvent): 'mine' | 'pass' | 'none' {
    if (/^Digit/.test(e.code)) return this.defense.walls.hud?.isOpen ? 'pass' : 'mine'
    if (e.code === 'Escape' && this.defense.walls.hud?.isOpen) return 'pass'
    if (e.target instanceof HTMLElement && e.target.closest('.ebcw-end')) return 'none'
    const act = GATE_KEYS[e.code]
    if (act) {
      if (!e.repeat) this.act(act)
      return 'mine'
    }
    if (e.code !== 'Space' || this.defense.walls.manning) return 'none'
    if (!e.repeat) this.jump = true
    return 'mine'
  }

  /** The hero, the camera and then the raid, one frame. */
  step(dt: number, hands: WalkerInput, hero: BaseHero | null, camera: THREE.PerspectiveCamera, pinned: boolean): void {
    const { defense, walker } = this
    const { walls } = defense
    const still = defense.raid.over
    const input = { ...hands, lookX: hands.lookX + this.lookX, lookY: hands.lookY + this.lookY, jump: this.jump && !still }
    // (feet planted while a throw charges)
    if (still || walls.charging) input.moveX = input.moveY = 0
    if (walls.charging) input.jump = false
    this.lookX = this.lookY = 0
    this.jump = false
    const spot = walls.gunnerSpot
    if (spot) walker.stand(spot, dt)
    else {
      walker.face = walls.facing
      walker.update(dt, input)
    }
    const s = walker.state
    s.x = Math.max(-FIELD.x, Math.min(FIELD.x, s.x))
    s.z = Math.max(-FIELD.x, Math.min(FIELD.z, s.z))
    this.manned = Math.max(0, Math.min(1, this.manned + (spot ? dt : -dt) / MAN))
    const c = walker.cameraSpot()
    if (!pinned) {
      this.eye.set(c.x, c.y, c.z)
      this.aim.set(c.aimX, c.aimY, c.aimZ)
      const g = walls.cannonCamera()
      if (g) {
        const k = this.manned * this.manned * (3 - 2 * this.manned)
        this.eye.lerp(this.to.set(g.x, g.y, g.z), k)
        this.aim.lerp(this.to.set(g.aimX, g.aimY, g.aimZ), k)
      }
      camera.position.copy(this.eye)
      camera.lookAt(this.aim)
    }
    if (hero) {
      hero.root.position.set(s.x, s.y, s.z)
      hero.root.rotation.y = s.yaw
      walker.locomotion(hero.state)
      const feet = s.y
      hero.state.groundAt = (x, z) => walls.space.floorAt(x, z, feet)
      hero.update(dt, 0)
    }
    // a throw goes where the middle of the picture looks, a little over the hero's head
    this.to.set(c.aimX - c.x, c.aimY - c.y + 0.9, c.aimZ - c.z)
    defense.update(dt, { player: s, camera: { from: c, dir: this.to }, lookX: input.lookX, lookY: input.lookY, stickX: input.moveX, stickY: input.moveY })
    this.o.cards.update(dt)
    this.hud.update(defense.report())
  }

  dispose(): void {
    this.hud.dispose()
    this.defense.dispose()
  }
}

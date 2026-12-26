// One raid's answers to its army orders: sees that one was given, whoever gave it (the switch, the command bar, a key), and
// has marks, standards and horns follow it. It only looks: it steers nobody. Loaded with the first raid (register.ts).
import * as THREE from 'three'
import type { OrderPlan } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { MixVolumes } from '../../game/mix.ts'
import { RaidClock } from '../war-gate-army-orders/raid-watch.ts'
import { AnswerHorn } from './horn.ts'
import { GroundMarks } from './marks.ts'
import { DRILL, Drill, callOf } from './rules.ts'
import { Standards } from './standards.ts'

export interface ShowHost {
  volumes(): MixVolumes
  muted(): boolean
  /** Reduce motion */
  still(): boolean
}

/** As much of the raid as is looked at. */
export type Raided = { group: THREE.Object3D; raid: Pick<CityDefense['raid'], 'over'>; walls: Pick<CityDefense['walls'], 'faction' | 'order' | 'posts' | 'garrison' | 'space' | 'cannons'> }

const FLASH = 0.7

export class OrderShow {
  readonly group = new THREE.Group()
  readonly drill = new Drill()
  readonly horn: Pick<AnswerHorn, 'sound' | 'hush' | 'dispose' | 'sounded'>
  private readonly raid: Raided
  private readonly host: ShowHost
  private readonly marks: GroundMarks
  private readonly standards: Standards
  private posts: OrderPlan | null = null
  private readonly clock = new RaidClock()
  private flash = 0

  constructor(raid: Raided, host: ShowHost, horn: OrderShow['horn'] = new AnswerHorn(window)) {
    this.raid = raid
    this.host = host
    this.horn = horn
    const { faction } = raid.walls
    this.marks = new GroundMarks(faction)
    this.standards = new Standards(faction)
    this.group.name = 'army-march-orders'
    this.group.userData.info = () => this.info()
    this.group.add(this.marks.mesh, this.standards.mesh)
    raid.group.add(this.group)
  }

  /** Once a frame, after the city's own. `dt`: real seconds. */
  update(dt: number): void {
    const { drill, raid: { raid, walls } } = this
    // the raid's own time: it stands still while another screen is open
    this.clock.tick(walls)
    const step = this.clock.ran ? dt : 0
    const call = raid.over ? null : callOf(walls.order)
    if (!call) {
      if (drill.call && this.posts) {
        drill.end()
        this.horn.hush()
      }
      this.posts = null
    } else if (walls.posts !== this.posts) {
      // (the army lays an order out anew in the frame after it was given: that is no second order)
      const again = this.posts !== null && drill.call === call && drill.t < DRILL.settle
      this.posts = walls.posts
      if (!again) {
        drill.give(call)
        this.flash = 0
        this.horn.sound(walls.faction, call, this.host.volumes(), this.host.muted())
      }
    }
    if (!drill.call) return
    const still = this.host.still()
    this.flash = Math.max(0, this.flash - step / FLASH)
    if (drill.step(step, walls.garrison.soldiers, walls.space.plan, still)) {
      this.flash = 1
      this.horn.sound(walls.faction, 'formed', this.host.volumes(), this.host.muted())
    }
    this.marks.draw(drill, still ? 0 : this.flash, still)
    this.standards.draw(drill, still)
  }

  info() {
    const { call, t, men, there, formed, light, count } = this.drill
    return { call, t, men, there, formed, light, marks: count, standards: this.standards.mesh.count, sounded: this.horn.sounded }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.marks.dispose()
    this.standards.dispose()
    this.horn.dispose()
  }
}

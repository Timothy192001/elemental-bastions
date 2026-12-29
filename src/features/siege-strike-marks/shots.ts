// The ground a fight's trebuchets will strike, and the places inside a base that can be taken: which mark lies where, from
// what the fight itself says each frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { Shot } from '../siege-ram-catapult/rules.ts'
import { GroundMarks, TINT, type Ground } from './marks.ts'
import { KINDS, MARK, PLACE, isNew, shotLook, type Look } from './rules.ts'

/** A place as the siege has it (its middle turned to the field's way already). */
export interface PlaceNow { x: number; z: number; progress: number; contested: boolean }

const look = (): Look => ({ near: 0, there: 0, dark: 0, hot: 0 })

export class ShotMarks {
  readonly marks = new GroundMarks('siege-strike-marks')
  private readonly slots = Array.from({ length: MARK.slots }, () => ({ was: { state: 'idle' as Shot['state'], told: 0 }, gone: MARK.go as number, struck: false, look: look() }))
  private readonly faction: FactionId
  private readonly ground: Ground

  constructor(parent: THREE.Object3D, faction: FactionId, ground: Ground) {
    this.faction = faction
    this.ground = ground
    parent.add(this.marks.mesh)
  }

  update(dt: number, list: readonly Shot[], calm: boolean): void {
    this.marks.begin(dt * (calm ? MARK.calm : 1))
    for (let i = 0; i < list.length && i < MARK.slots; i++) {
      const s = list[i]
      const m = this.slots[i]
      if (isNew(s, m.was)) {
        // (on a wall its walk is flat; on the field the mark lies on the ground as it is)
        this.marks.lay(i, KINDS.indexOf(this.faction), s.x, s.z, s.r, TINT[this.faction], TINT[this.faction], this.ground, s.y > 1 ? s.y + this.ground(s.x, s.z) : null)
        m.gone = 0
      } else if (s.state === 'idle') m.gone += dt
      if (s.state === 'idle' && m.was.state !== 'idle') m.struck = m.was.state !== 'told'
      m.was.state = s.state
      m.was.told = s.told
      if (s.state === 'idle' && m.gone >= MARK.go) continue
      shotLook(s, this.faction, m.gone, m.struck, m.look)
      this.marks.show(i, m.look)
    }
    this.marks.end()
  }

  dispose(): void {
    this.marks.dispose()
  }
}

export class PlaceMarks {
  readonly marks = new GroundMarks('siege-place-marks')
  private readonly slots = Array.from({ length: MARK.slots }, () => ({ x: NaN, z: NaN, look: look() }))
  private readonly owner: FactionId
  private readonly taker: FactionId
  private readonly ground: Ground

  /** `owner`: whose base; `taker`: who takes it. */
  constructor(parent: THREE.Object3D, owner: FactionId, taker: FactionId, ground: Ground) {
    this.owner = owner
    this.taker = taker
    this.ground = ground
    parent.add(this.marks.mesh)
  }

  begin(dt: number, calm: boolean): void {
    this.marks.begin(dt * (calm ? MARK.calm : 1))
  }

  show(i: number, p: PlaceNow): void {
    const m = this.slots[i]
    if (!m) return
    if (m.x !== p.x || m.z !== p.z) {
      m.x = p.x
      m.z = p.z
      // (one faction against itself: what is taken is white)
      this.marks.lay(i, PLACE, p.x, p.z, MARK.place, TINT[this.owner], this.owner === this.taker ? 0xffffff : TINT[this.taker], this.ground)
    }
    m.look.near = p.progress
    m.look.there = 1
    m.look.dark = p.contested ? 1 : 0
    this.marks.show(i, m.look)
  }

  end(): void {
    this.marks.end()
  }

  dispose(): void {
    this.marks.dispose()
  }
}

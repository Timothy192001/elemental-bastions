// The one door between the game and this folder. game.ts makes a `CharacterFlair`, calls `body` for every captain it has
// just posed and `frame` once a frame; nothing else in the game knows about stances or secondary motion.

import * as THREE from 'three'
import { bodyPart } from '../game/bending-body.ts'
import type { Captain, CaptainState } from '../game/captain.ts'
import type { ElementId } from '../game/elements.ts'
import { WIND, gustAt } from '../game/wind.ts'
import { SecondaryRig } from './secondary-motion/index.ts'
import { StanceDirector, StancePlayer, StanceVisuals, untilFight, type FightClock, type StanceParticles, type StanceSpots } from './stances/index.ts'
import { styleOf } from './terms.ts'

interface Worn {
  element: ElementId
  rig: SecondaryRig | null
  stance: StancePlayer
  hits: number
  yaw: number
}

const v3 = (): THREE.Vector3 => new THREE.Vector3()
const SPOTS = { feet: v3(), shoulders: v3(), elbows: [v3(), v3()], fists: [v3(), v3()], yaw: 0 } satisfies StanceSpots
/** the calm air and the gusts over a fighter (m/s): they stand lower than the tree tops */
const AIR = { calm: 0.8, gust: 3.6 }

/** What takes a body out of its stance. */
export function busyBody(s: CaptainState, hits: number): boolean {
  return !s.alive || s.speed > 0.6 || !s.grounded || s.flying !== '' || s.dodging || s.blocking || s.comboStep >= 0 || s.charging
    || s.stunned || s.staggered || s.downT >= 0 || s.dashT >= 0 || !!s.bend || !!s.cast || s.hits > hits
}

export class CharacterFlair {
  private readonly worn = new WeakMap<THREE.Object3D, Worn>()
  private readonly director = new StanceDirector()
  private readonly visuals: StanceVisuals
  private readonly wind = { x: 0, z: 0 }
  private time = 0

  constructor(scene: THREE.Scene, parts: StanceParticles) {
    this.visuals = new StanceVisuals(scene, parts)
  }

  /** A captain the game has posed this frame (`s`: what it was told). */
  body(cap: Captain, element: ElementId, dt: number, s: CaptainState, yaw: number): void {
    if (dt <= 0) return
    const w = this.of(cap, element)
    const drive = cap.animator.motion
    w.yaw = yaw
    const posed = !!drive && w.stance.update(dt, drive.body, busyBody(s, w.hits))
    w.hits = s.hits
    if (!w.rig || !drive || cap.animator.lite) return
    if (posed) cap.root.updateMatrixWorld(true)
    const e = cap.root.matrixWorld.elements
    const g = AIR.calm + AIR.gust * gustAt(e[12], e[14], this.time)
    this.wind.x = WIND.dirX * g + s.gustX
    this.wind.z = WIND.dirZ * g + s.gustZ
    w.rig.update(dt, this.wind)
  }

  /** Once a frame, after the bodies: who strikes a stance now, and what shows of it. */
  frame(dt: number, clock: FightClock, player: Captain | null | undefined, foe: Captain | null | undefined, camera: THREE.Camera): void {
    this.time += dt
    const both = [player, foe]
    const cue = this.director.look(clock)
    const until = untilFight(clock)
    if (cue)
      both.forEach((cap, i) => {
        const m = cap && this.worn.get(cap.root)?.stance.machine
        if (!m) return
        if (cue.kind === 'intro') m.intro()
        else if (cue.kind === 'clear') m.cancel(true)
        else if ((cue.who === 'player') === (i === 0)) m.victory(cue.seconds, cue.delay)
      })
    this.visuals.begin(dt, camera)
    for (const cap of both) {
      const w = cap && this.worn.get(cap.root)
      const m = w?.stance.machine
      if (m) m.until = until
      if (!cap || !w || !m || m.power <= 0.002 || !this.spots(cap, w)) continue
      this.visuals.add(m.style, SPOTS, m.t, m.power, dt)
    }
    this.visuals.end()
  }

  /** For test hooks and the lab. */
  info(cap: Captain | null | undefined): object | null {
    const w = cap && this.worn.get(cap.root)
    if (!w) return null
    const { style, kind, phase, t, weight, power } = w.stance.machine
    return { style, kind, phase, t, weight, power, swings: w.rig?.swings ?? [], drawn: this.visuals.info }
  }

  private of(cap: Captain, element: ElementId): Worn {
    let w = this.worn.get(cap.root)
    if (!w || w.element !== element) {
      const kept = w?.rig
      kept?.reset()
      w = { element, rig: SecondaryRig.find(cap.root, styleOf(element)), stance: new StancePlayer(element, cap.root), hits: Infinity, yaw: 0 }
      this.worn.set(cap.root, w)
    }
    return w
  }

  private spots(cap: Captain, w: Worn): boolean {
    SPOTS.yaw = w.yaw
    SPOTS.feet.setFromMatrixPosition((cap.root.parent ?? cap.root).matrixWorld)
    return bodyPart(cap, 'chest', SPOTS.shoulders) && bodyPart(cap, 'elbowL', SPOTS.elbows[0]) && bodyPart(cap, 'elbowR', SPOTS.elbows[1])
      && bodyPart(cap, 'handL', SPOTS.fists[0]) && bodyPart(cap, 'handR', SPOTS.fists[1])
  }
}

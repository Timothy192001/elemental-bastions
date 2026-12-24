// The rules and the pill joined: one `update` a frame.
import type * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { StationId } from './factionNpcLines.ts'
import { ProximityGreetingController, type Callout, type GreetingInput } from './proximityGreetingController.ts'
import { SpeechBubbleOverlay } from './speechBubbleOverlay.ts'
import type { CalloutStation, Spot } from './stations.ts'

/** Somebody who is drawn in the city. `Citizen` of the living citizens fits. */
export interface CalloutPerson extends Spot {
  role: string
}

export interface StationCalloutsOptions {
  faction: FactionId
  stations: readonly CalloutStation[]
  /** a positioned element that covers the picture */
  parent: HTMLElement
  /** the people as they are drawn: the pill then follows the nearest of the station's own trade. Left out: it floats
   *  over the station's fixed places. */
  people?: () => readonly CalloutPerson[]
  /** the ground's height (left out: 0) */
  groundAt?: (x: number, z: number) => number
  /** a new line, for a sound */
  onCallout?: (c: Callout) => void
  seed?: number
}

const ROLES: Readonly<Record<StationId, readonly string[]>> = {
  blacksmith: ['smith'],
  marketplace: ['merchant'],
  training: ['trainer'],
  'war-gate': ['guard', 'gate-guard'],
}
/** metres: a little over the tallest head, and how far off a speaker may stand */
const HEAD = 2.15
const EARSHOT = 14

export class StationCallouts {
  readonly controller: ProximityGreetingController
  private readonly overlay: SpeechBubbleOverlay
  private readonly o: StationCalloutsOptions
  private shown: Callout | null = null
  private speaker: Spot | null = null
  private readonly point = { x: 0, y: 0, z: 0 }

  constructor(o: StationCalloutsOptions) {
    this.o = o
    this.controller = new ProximityGreetingController(o.faction, o.stations, o.seed)
    this.overlay = new SpeechBubbleOverlay(o.parent, FACTION_COLORS[o.faction].accent)
  }

  /** After the player and the camera have moved (`camera.updateMatrixWorld()` done). */
  update(dt: number, player: GreetingInput, camera: THREE.Camera): void {
    const now = this.controller.update(dt, player)
    if (now !== this.shown) {
      this.shown = now
      if (now) this.speaker = this.speakerFor(now.station, player)
      this.overlay.show(now)
      if (now) this.o.onCallout?.(now)
    }
    if (!now) return
    const s = this.speaker
    if (s) {
      this.point.x = s.x
      this.point.z = s.z
      this.point.y = (this.o.groundAt?.(s.x, s.z) ?? 0) + HEAD
    }
    this.overlay.place(s && this.point, camera, dt)
  }

  /** Chosen once a line; a walking guard is the same object all along, so the pill goes with them. */
  private speakerFor(id: StationId, at: Spot): Spot | null {
    const { people, stations } = this.o
    const list: readonly Spot[] = people ? people().filter((p) => ROLES[id].includes(p.role)) : (stations.find((s) => s.id === id)?.voices ?? [])
    let best: Spot | null = null
    let far = EARSHOT
    for (const p of list) {
      const d = Math.hypot(p.x - at.x, p.z - at.z)
      if (d < far) {
        far = d
        best = p
      }
    }
    return best
  }

  setVisible(on: boolean): void {
    this.overlay.setVisible(on)
  }

  dispose(): void {
    this.overlay.dispose()
  }
}

export const createStationCallouts = (o: StationCalloutsOptions): StationCallouts => new StationCallouts(o)

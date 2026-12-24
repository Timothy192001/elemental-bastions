import type * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { CityQaProfile, CityQaTier, CityQaViewport } from './config.ts'
import type { PictureStats } from './pixels.ts'

export interface CityQaRequest {
  faction: FactionId
  tier: CityQaTier
  seed: number
  profile: CityQaProfile
}

/** A city as the harness sees it, whichever module built it. */
export interface CityQaMount {
  root: THREE.Object3D
  /** Metres the host's ground must lie under the city's y = 0, for one that digs into it. 0 if left out. */
  sunk?: number
  /** Height of the walkable ground, for a city that climbs; null where there is none. Flat at 0 if left out. */
  floorAt?(x: number, z: number): number | null
  update?(dt: number, camera: THREE.Camera): void
  dispose(): void
}

/** A module that builds cities. `mount` gives null for a city it does not have: the report calls it missing. */
export interface CityQaSource {
  id: string
  mount(request: CityQaRequest): CityQaMount | null | Promise<CityQaMount | null>
}

export type CityQaViewId = 'aerial' | 'gate' | 'street'

export interface CityQaView {
  id: CityQaViewId
  from: readonly [number, number, number]
  to: readonly [number, number, number]
}

/** One drawn frame of one view; the empty stage is already taken off the counts. */
export interface CityQaShot {
  view: CityQaViewId
  drawCalls: number
  triangles: number
  picture: PictureStats
}

/** Where cities are drawn and measured. `createCityQaStage` makes the real one; tests hand in their own. */
export interface CityQaStage {
  readonly gpu: { name: string; software: boolean }
  setViewport(viewport: Readonly<CityQaViewport>): void
  show(mount: CityQaMount): void
  /** Metres across, on the ground's longer side. */
  span(): number
  shoot(view: CityQaViewId): CityQaShot
  /** Milliseconds of each whole frame (update, submit and the graphics card's own work), camera moving. */
  time(frames: number, warm: number): number[]
  /** Takes the city off the stage; its owner disposes of it. */
  clear(): void
  memory(): { geometries: number; textures: number }
  /** WebGL and shader errors since the last call. */
  errors(): string[]
  dispose(): void
}

export type CityQaVerdict = 'pass' | 'fail' | 'skip'

export interface CityQaCheck {
  id: string
  verdict: CityQaVerdict
  /** What was measured against what is allowed, in words. */
  detail: string
}

export interface CityQaCell {
  source: string
  faction: FactionId
  tier: CityQaTier
  viewport: string
  profile: CityQaProfile
  status: 'pass' | 'fail' | 'missing'
  /** The dearest view's. */
  drawCalls: number
  triangles: number
  frame: { median: number; p95: number; frames: number }
  buildMs: number
  span: number
  shots: readonly CityQaShot[]
  checks: readonly CityQaCheck[]
}

/** What needs more than one city to judge: growth, factions apart, the same city from the same seed, leaks. */
export interface CityQaCrossCheck extends CityQaCheck {
  source: string
  subject: string
}

export interface CityQaReport {
  seed: number
  gpu: { name: string; software: boolean }
  /** False on a software renderer: its frame times are shown and not judged. */
  timingJudged: boolean
  cells: readonly CityQaCell[]
  cross: readonly CityQaCrossCheck[]
  totals: { pass: number; fail: number; missing: number }
  /** `incomplete`: nothing failed, but a city is missing. */
  verdict: 'pass' | 'fail' | 'incomplete'
  /** True only for `pass`. */
  passed: boolean
}

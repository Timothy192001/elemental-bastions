// What every station has in common.
import type { Object3D } from 'three'
import type { Motes } from './motes.ts'
import type { Circle, Quality } from './site.ts'
import type { FactionId } from '../../core/index.ts'
import type { PersonShapes } from './figure.ts'

export interface Spot3 { x: number; y: number; z: number }

/** What a host can put a sound to. */
export interface StationEvent extends Spot3 {
  kind: 'anvil' | 'bellows' | 'hail' | 'kata' | 'spar'
  /** 0-1. */
  power: number
}

export interface StationKit {
  faction: FactionId
  quality: Quality
  /** Whether the anvil, the stalls and so on are drawn too, or only the people. */
  props: boolean
  shapes: PersonShapes
  motes: Motes
  ground: (x: number, z: number) => number
  say: (e: StationEvent) => void
}

export interface Station {
  readonly root: Object3D
  /** Its middle, and how far it reaches. */
  readonly at: Spot3
  readonly radius: number
  /** Time goes by; `player` is null while nobody walks there. */
  step(dt: number, player: Spot3 | null): void
  /** Puts everybody where they are now. */
  draw(): void
  /** What is seen from further off than the station is awake; `back` seconds of it at once, to begin with. */
  smoke?(dt: number, back?: number): void
  detail(near: boolean): void
  setQuality(q: Quality): void
  /** Everything a walker must go round, as it stands now. */
  colliders(out: Circle[]): void
  dispose(): void
}

/** How far somebody who looks along `yaw` turns their head toward a point, and how far down; neither beyond comfort. */
export function lookToward(from: Spot3, yaw: number, to: Spot3): { yaw: number; pitch: number; front: boolean } {
  const [dx, dz] = [to.x - from.x, to.z - from.z]
  const a = Math.atan2(dx, dz) - yaw
  const turn = Math.atan2(Math.sin(a), Math.cos(a))
  return { yaw: Math.max(-1, Math.min(1, turn)), pitch: Math.max(-0.3, Math.min(0.3, (from.y - to.y) / Math.max(1, Math.hypot(dx, dz)))), front: Math.abs(turn) < 1.9 }
}

/** `v` moves toward `to`, `rate` a second at the most of what is missing. */
export const settle = (v: number, to: number, rate: number, dt: number): number => v + (to - v) * (1 - Math.exp(-rate * dt))

// Plays a flight on a camera and gives the camera back as it was. `playLevelUpFlyover` is the whole of a level-up.
import * as THREE from 'three'
import { clamp, type FactionId } from '../../core/index.ts'
import { createCaption, type Caption, type CaptionOptions } from './caption.ts'
import { makeShot, planFlight, type Flight, type Shot } from './flight.ts'
import { bothSites, siteForTier, type CitySite } from './site.ts'
import { TIER_NAMES, type ShowcaseTier } from './types.ts'

export type FlyoverEnd = 'done' | 'skipped' | 'cancelled'

export interface FlyoverPlay {
  camera: THREE.PerspectiveCamera
  flight: Flight
  site: CitySite
  /** Where the city's root stands. */
  origin?: Readonly<{ x: number; y: number; z: number }>
  /** Seconds to ease from the camera's own place into the flight, and back out of it; 0 is a cut. */
  easeIn?: number
  easeOut?: number
  /** Give the camera back as it was; true if left out. False leaves it at the flight's last view. */
  restore?: boolean
  /** The moment for the city to grow, with the seconds it has. Called once, also when the flight is skipped before it. */
  onGrow?: (seconds: number) => void
  onBeat?: (label: string) => void
  onEnd?: (how: FlyoverEnd) => void
}

export interface Flyover {
  readonly active: boolean
  /** 0..1 */
  readonly share: number
  readonly label: string
  /** Settles when it is over, however that came. */
  readonly finished: Promise<FlyoverEnd>
  /** Call each frame, after anything else that moves the camera. */
  update(dt: number): void
  /** To the end at once. */
  skip(): void
  /** Stop with no growing: the base is being closed. */
  dispose(): void
}

/** Slow frames lose time instead of jumping along the flight. */
const MOST = 0.1
const ease = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10)

export interface HeldCamera {
  restore(): void
}

/** Remember a camera, and let it see a whole city. */
export function holdCamera(camera: THREE.PerspectiveCamera): HeldCamera {
  const { near, far, fov } = camera
  const position = camera.position.clone()
  const quaternion = camera.quaternion.clone()
  const up = camera.up.clone()
  camera.up.set(0, 1, 0)
  return {
    restore() {
      camera.position.copy(position)
      camera.quaternion.copy(quaternion)
      camera.up.copy(up)
      Object.assign(camera, { near, far, fov })
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
  }
}

/** Far enough to see across `half` metres of city from where flights go. */
export function seeAcross(camera: THREE.PerspectiveCamera, half: number): void {
  const far = Math.max(camera.far, half * 7)
  if (far === camera.far) return
  camera.far = far
  camera.updateProjectionMatrix()
}

const ZERO = { x: 0, y: 0, z: 0 } as const

export function aimCamera(camera: THREE.PerspectiveCamera, s: Shot, origin: Readonly<{ x: number; y: number; z: number }> = ZERO): void {
  camera.position.set(s.x + origin.x, s.y + origin.y, s.z + origin.z)
  camera.lookAt(s.tx + origin.x, s.ty + origin.y, s.tz + origin.z)
  if (s.roll !== 0) camera.rotateZ(s.roll)
  camera.updateMatrixWorld()
}

export function playFlight(o: FlyoverPlay): Flyover {
  const { camera, flight } = o
  const origin = o.origin ?? ZERO
  const restore = o.restore ?? true
  const easeIn = Math.max(0, o.easeIn ?? 0)
  const easeOut = restore ? Math.max(0, o.easeOut ?? 0) : 0
  const held = holdCamera(camera)
  const fromP = camera.position.clone()
  const fromQ = camera.quaternion.clone()
  const shot = makeShot()
  const p = new THREE.Vector3()
  const q = new THREE.Quaternion()
  seeAcross(camera, o.site.half)

  let time = 0
  let back = 0
  let phase: 'fly' | 'back' | 'over' = 'fly'
  let grown = flight.grow === null
  let label = ''
  let settle: (how: FlyoverEnd) => void = () => {}
  const finished = new Promise<FlyoverEnd>((r) => (settle = r))

  const grow = (seconds: number): void => {
    if (grown) return
    grown = true
    o.onGrow?.(seconds)
  }
  const end = (how: FlyoverEnd): void => {
    if (phase === 'over') return
    phase = 'over'
    if (restore) held.restore()
    settle(how)
    o.onEnd?.(how)
  }
  /** Between the camera's own place (0) and the flight's (1), above the roofs in between. */
  const blend = (k: number): void => {
    p.copy(camera.position)
    q.copy(camera.quaternion)
    camera.position.lerpVectors(fromP, p, k)
    camera.quaternion.slerpQuaternions(fromQ, q, k)
    const c = camera.position
    const roof = o.site.ceiling(c.x - origin.x, c.z - origin.z) + 3 + origin.y
    if (c.y < roof) c.y += (roof - c.y) * clamp(k * 4, 0, 1)
    camera.updateMatrixWorld()
  }
  const show = (): void => {
    aimCamera(camera, flight.at(time, shot), origin)
    if (phase === 'back') blend(1 - ease(clamp(back / easeOut, 0, 1)))
    else if (time < easeIn) blend(ease(time / easeIn))
  }

  return {
    get active() { return phase !== 'over' },
    get share() { return phase === 'fly' ? time / flight.duration : 1 },
    get label() { return label },
    finished,
    update(dt) {
      if (phase === 'over') return
      const d = clamp(dt, 0, MOST)
      if (phase === 'back') {
        back += d
        if (back >= easeOut) end('done')
        else show()
        return
      }
      time = Math.min(flight.duration, time + d)
      if (flight.grow && time >= flight.grow.at) grow(flight.grow.seconds)
      let now = label
      for (const b of flight.beats) if (time >= b.at) now = b.label
      if (now !== label) {
        label = now
        o.onBeat?.(label)
      }
      // A listener may have ended it.
      if (phase !== 'fly') return
      show()
      if (time < flight.duration) return
      if (easeOut > 0) phase = 'back'
      else end('done')
    },
    skip() {
      if (phase === 'over') return
      grow(0)
      if (!restore) aimCamera(camera, flight.at(flight.duration, shot), origin)
      end('skipped')
    },
    dispose: () => end('cancelled'),
  }
}

export interface LevelUpFlyover {
  camera: THREE.PerspectiveCamera
  faction: FactionId
  seed: number
  fromTier: ShowcaseTier
  toTier: ShowcaseTier
  /** The city now and as it will be; guessed from the tiers if left out. */
  fromSite?: CitySite
  toSite?: CitySite
  origin?: Readonly<{ x: number; y: number; z: number }>
  /** Seconds to ease out of the player's own view and back into it; 1.4 if left out. */
  ease?: number
  restore?: boolean
  reduceMotion?: boolean
  /** The city's name and tier with a Skip button. On if there is a page; false for none. */
  caption?: boolean | Partial<Pick<CaptionOptions, 'parent' | 'title'>>
  onGrow?: (seconds: number) => void
  onBeat?: (label: string) => void
  onEnd?: (how: FlyoverEnd) => void
}

/** The base levelled up: fly over it while it grows. Drive it with `update(dt)`; the city's own update goes on beside it. */
export function playLevelUpFlyover(o: LevelUpFlyover): Flyover {
  const site = bothSites(o.fromSite ?? siteForTier(o.fromTier), o.toSite ?? siteForTier(o.toTier))
  const stills = o.reduceMotion ?? false
  const flight = planFlight({
    kind: 'level-up', site, tier: o.toTier, faction: o.faction, seed: o.seed, fov: o.camera.fov, aspect: o.camera.aspect, stills,
  })
  const easing = stills ? 0 : o.ease ?? 1.4
  let caption: Caption | null = null
  const fly = playFlight({
    camera: o.camera, flight, site, origin: o.origin, restore: o.restore, easeIn: easing, easeOut: easing, onGrow: o.onGrow,
    onBeat(label) {
      caption?.say(label)
      o.onBeat?.(label)
    },
    onEnd(how) {
      caption?.dispose()
      o.onEnd?.(how)
    },
  })
  if (o.caption !== false && typeof document !== 'undefined') {
    const own: Partial<Pick<CaptionOptions, 'parent' | 'title'>> | null = typeof o.caption === 'object' ? o.caption : null
    caption = createCaption({
      parent: own?.parent, faction: o.faction, title: own?.title ?? TIER_NAMES[o.toTier], tier: o.toTier, onSkip: () => fly.skip(),
    })
  }
  return fly
}

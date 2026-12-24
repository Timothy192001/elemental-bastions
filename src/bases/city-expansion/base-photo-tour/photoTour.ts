// The photo mode: the player's camera is borrowed, the page cleared down to the picture, and either the tour flies it or
// the hand turns it. `exit` gives everything back in the same call.
import * as THREE from 'three'
import { FACTION_COLORS } from '../../core/index.ts'
import { createPhotoBar, type BarAct, type PhotoBar } from './photoBar.ts'
import { PhotoHands } from './photoHands.ts'
import { PhotoOrbit } from './photoOrbit.ts'
import { createHudToggle, type HudToggle } from './showcaseHudToggle.ts'
import { captureSnapshot, deliverSnapshot, snapshotName, type SnapshotEnd } from './snapshotCapture.ts'
import { makeShot, planTour, type Shot, type TourPath } from './tourCameraPath.ts'
import type { TourSite } from './tourSite.ts'

export type PhotoState = 'off' | 'free' | 'tour'

export interface PhotoTourOptions {
  camera: THREE.PerspectiveCamera
  /** The game's picture. Everything else on the page is hidden while the mode is up. */
  canvas: HTMLCanvasElement
  /** Draws one frame to the canvas, now. Used for pictures only: the host's own loop goes on drawing. */
  render: () => void
  /** Asked for each time the mode opens. */
  site: () => TourSite
  /** What to turn round at first, in the world: the hero's chest. Left out: what the camera looks at, 6 m off. */
  focus?: () => Readonly<{ x: number; y: number; z: number }> | null
  /** Page elements that stay up. */
  keep?: readonly HTMLElement[]
  reduceMotion?: () => boolean
  /** The host lets go of the player (the walkable hub's `suspend`). */
  onEnter?: () => void
  /** The camera and the page are as they were: the host takes the player up again (`resume`). */
  onExit?: () => void
  /** Takes the picture instead of the share sheet or a download. */
  onSnapshot?: (png: Blob, name: string) => void | Promise<void>
}

export interface PhotoTour {
  readonly state: PhotoState
  readonly active: boolean
  /** Open the mode, on the tour or with the camera where it is. */
  enter(o?: { tour?: boolean }): void
  /** Back to the player, at once. */
  exit(): void
  toggle(): void
  playTour(): void
  /** Leaves the camera where the tour has got to. */
  stopTour(): void
  /** Null when no picture could be taken, or the mode is off. */
  snapshot(): Promise<SnapshotEnd | 'handed over' | null>
  /** Each frame, after anything else that moves the camera and before drawing. */
  update(dt: number): void
  dispose(): void
}

/** The longest frame made up for (s): a slow one loses time and does not jump along the tour. */
const LONGEST = 0.1
/** How long the buttons stay up during a tour, untouched (s). */
const LINGER = 2.2

interface HeldCamera {
  restore(): void
}

function holdCamera(camera: THREE.PerspectiveCamera): HeldCamera {
  const { near, far, fov, zoom } = camera
  const position = camera.position.clone()
  const quaternion = camera.quaternion.clone()
  const up = camera.up.clone()
  return {
    restore() {
      camera.position.copy(position)
      camera.quaternion.copy(quaternion)
      camera.up.copy(up)
      // (not the picture's shape: the phone may have been turned meanwhile)
      Object.assign(camera, { near, far, fov, zoom })
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
  }
}

/** All that is there only while the mode is up. */
interface Session {
  site: TourSite
  held: HeldCamera
  hud: HudToggle
  bar: PhotoBar
  hands: PhotoHands
  orbit: PhotoOrbit
  focused: Element | null
  shot: Shot
  tour: { path: TourPath; time: number; stop: number } | null
  /** The player put the buttons away. */
  bare: boolean
  /** Seconds the buttons stay up during a tour. */
  linger: number
  taking: boolean
}

class PhotoTourController implements PhotoTour {
  private readonly o: PhotoTourOptions
  private s: Session | null = null
  private gone = false

  constructor(o: PhotoTourOptions) {
    this.o = o
  }

  get state(): PhotoState {
    return !this.s ? 'off' : this.s.tour ? 'tour' : 'free'
  }

  get active(): boolean {
    return this.s !== null
  }

  enter(o: { tour?: boolean } = {}): void {
    if (!this.s && !this.gone) this.open()
    if (o.tour) this.playTour()
  }

  toggle(): void {
    if (this.s) this.exit()
    else this.enter()
  }

  private open(): void {
    const { camera, canvas, keep = [] } = this.o
    const doc = canvas.ownerDocument
    const site = this.o.site()
    const focused = doc.activeElement
    if (doc.pointerLockElement) doc.exitPointerLock()
    this.o.onEnter?.()
    const held = holdCamera(camera)
    camera.up.set(0, 1, 0)
    const far = Math.max(camera.far, site.radius * 7)
    if (far !== camera.far) {
      camera.far = far
      camera.updateProjectionMatrix()
    }
    const bar = createPhotoBar(doc, site.faction, (a) => this.act(a))
    const hud = createHudToggle(canvas, [bar.root, ...keep])
    hud.hide()
    const hands = new PhotoHands(bar.root, bar.surface, {
      turn: (x, y) => this.steer((r) => r.turn(x, y)),
      slide: (x, y) => this.steer((r) => r.slide(x, y)),
      zoom: (k) => this.steer((r) => r.zoom(k)),
      tap: () => this.tap(),
      key: (a) => this.act(a),
    })
    const orbit = new PhotoOrbit(site)
    this.s = { site, held, hud, bar, hands, orbit, focused, shot: makeShot(), tour: null, bare: false, linger: 0, taking: false }
    orbit.startFrom(this.fromCamera(this.s.shot))
    bar.surface.focus({ preventScroll: true })
  }

  exit(): void {
    const s = this.s
    if (!s) return
    this.s = null
    s.hands.dispose()
    s.hud.restore()
    s.bar.dispose()
    s.held.restore()
    if (s.focused instanceof HTMLElement && s.focused.isConnected) s.focused.focus({ preventScroll: true })
    this.o.onExit?.()
  }

  dispose(): void {
    this.exit()
    this.gone = true
  }

  playTour(): void {
    const s = this.s
    if (!s) return
    const { camera } = this.o
    const path = planTour(s.site, { fov: camera.getEffectiveFOV(), aspect: camera.aspect, stills: this.still() })
    s.tour = { path, time: 0, stop: -1 }
    s.linger = LINGER
    s.bar.touring(true)
    s.bar.show(!s.bare)
    if (!this.still()) s.bar.veil('cut')
  }

  stopTour(): void {
    const s = this.s
    if (!s?.tour) return
    s.tour.path.at(s.tour.time, s.shot)
    s.tour = null
    s.orbit.startFrom(s.shot)
    s.bar.touring(false)
    s.bar.place('')
    s.bar.show(!s.bare)
  }

  update(dt: number): void {
    if (!this.s) return
    const time = Math.min(LONGEST, Math.max(0, dt))
    // (a key or a button may end the mode in here)
    this.s.hands.update(time)
    const s = this.s
    if (!s) return
    const { tour } = s
    if (tour) {
      tour.time += time
      if (tour.time >= tour.path.duration) this.stopTour()
      else {
        tour.path.at(tour.time, s.shot)
        while (tour.stop < tour.path.stops.length - 1 && tour.path.stops[tour.stop + 1].at <= tour.time) s.bar.place(tour.path.stops[++tour.stop].label)
        if (s.linger > 0 && (s.linger -= time) <= 0) s.bar.show(false)
      }
    }
    if (!s.tour) s.orbit.update(time, s.shot)
    this.aim(s.shot)
  }

  async snapshot(): Promise<SnapshotEnd | 'handed over' | null> {
    const s = this.s
    if (!s || s.taking) return null
    s.taking = true
    s.bar.busy(true)
    const { name: city, faction } = s.site
    // (the mode may be closed by the time the picture is there: it is delivered all the same)
    const tell = (text: string): void => {
      if (this.s === s) s.bar.say(text)
    }
    try {
      this.aim(s.shot)
      const taken = captureSnapshot({
        canvas: this.o.canvas, render: this.o.render, title: city, subtitle: 'Elemental Bastions',
        accent: `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`,
      })
      if (!this.still()) s.bar.veil('flash')
      const png = await taken
      const name = snapshotName(city, new Date())
      if (this.o.onSnapshot) {
        await this.o.onSnapshot(png, name)
        tell('Photo taken')
        return 'handed over'
      }
      const end = await deliverSnapshot(png, name, city)
      if (end !== 'cancelled') tell(end === 'shared' ? 'Photo shared' : 'Photo saved to your downloads')
      return end
    } catch (e) {
      console.warn('Photo mode: no picture', e)
      tell('The photo could not be taken. Try again.')
      return null
    } finally {
      s.taking = false
      s.bar.busy(false)
    }
  }

  // ---------- inside ----------

  private still(): boolean {
    return this.o.reduceMotion?.() ?? false
  }

  private act(a: BarAct): void {
    const s = this.s
    if (!s) return
    if (a === 'exit') this.exit()
    else if (a === 'snap') void this.snapshot()
    else if (a === 'tour') {
      if (s.tour) this.stopTour()
      else this.playTour()
    } else {
      s.bare = !s.bare
      s.linger = s.bare ? 0 : LINGER
      s.bar.show(!s.bare)
    }
  }

  /** The hand on the camera ends a tour and takes over from there. */
  private steer(turn: (r: PhotoOrbit) => void): void {
    if (!this.s) return
    this.stopTour()
    turn(this.s.orbit)
  }

  private tap(): void {
    const s = this.s
    if (!s) return
    s.bare = false
    s.linger = LINGER
    s.bar.show(true)
  }

  /** The player's view as a shot, looking at the hero or a little way ahead. */
  private fromCamera(out: Shot): Shot {
    const { camera } = this.o
    const at = camera.getWorldPosition(new THREE.Vector3())
    const ahead = camera.getWorldDirection(new THREE.Vector3())
    const f = this.o.focus?.()
    const d = f ? Math.max(1.5, (f.x - at.x) * ahead.x + (f.y - at.y) * ahead.y + (f.z - at.z) * ahead.z) : 6
    return Object.assign(out, { x: at.x, y: at.y, z: at.z, tx: at.x + ahead.x * d, ty: at.y + ahead.y * d, tz: at.z + ahead.z * d, roll: 0 })
  }

  private aim(s: Readonly<Shot>): void {
    const { camera } = this.o
    camera.position.set(s.x, s.y, s.z)
    camera.lookAt(s.tx, s.ty, s.tz)
    if (s.roll) camera.rotateZ(s.roll)
    camera.updateMatrixWorld()
  }
}

/** The city's photo mode. Nothing is on the page and nothing listens until `enter`. */
export function createPhotoTour(options: PhotoTourOptions): PhotoTour {
  return new PhotoTourController(options)
}

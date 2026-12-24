// The three together: the corner map with its toggle, the compass strip and the markers over the stations. Decides and
// stores nothing of the game's: it is told once a frame where the player is and what the siege looks like.
import * as THREE from 'three'
import type { CityPlan } from './cityPlan.ts'
import { CityMinimapCanvas, type MapView } from './cityMinimapCanvas.ts'
import { CompassBar } from './compassBar.ts'
import { MAP, mapSize, toPlan, type Origin, type SiegeSight } from './rules.ts'
import { StationWaypoints3d } from './stationWaypoints3d.ts'
import { CSS, MAP_SVG } from './styles.ts'

export type CompassMode = 'always' | 'siege' | 'off'

export interface WayfindingOptions {
  plan: CityPlan
  /** A positioned element over the picture. */
  parent: HTMLElement
  /** Where the plan stands in the world (left out: its numbers are the world's). */
  origin?: Partial<Origin>
  corner?: 'right' | 'left'
  /** Left out: 'always'. */
  compass?: CompassMode
  /** Is the map open to begin with (left out: yes)? `onToggle` tells the host what to remember. */
  open?: boolean
  onToggle?: (open: boolean) => void
  /** Left out: the device's own setting. */
  reduceMotion?: boolean
}

/** One frame, in the world's metres. */
export interface WayfindingFrame {
  x: number
  /** The player's feet. */
  y: number
  z: number
  yaw: number
  camYaw: number
  /** Null or left out: peace. */
  siege?: SiegeSight | null
}

let styled = 0

export class CityWayfinding {
  /** Add it to the scene. */
  readonly group = new THREE.Group()
  readonly waypoints: StationWaypoints3d
  private plan: CityPlan
  private readonly origin: Origin
  private readonly root = document.createElement('div')
  private readonly button = document.createElement('button')
  private readonly map: CityMinimapCanvas
  private readonly bar = new CompassBar()
  private readonly onToggle?: (open: boolean) => void
  private readonly watch: ResizeObserver
  private readonly view: MapView
  private mode: CompassMode
  private opened: boolean
  private visible = true
  private time = 0
  private wait = 0
  /** What the page was last told of the siege (a host may change its one object in place). */
  private sieged = false
  private alarm = false

  constructor(o: WayfindingOptions) {
    this.plan = o.plan
    this.origin = { x: 0, y: 0, z: 0, yaw: 0, ...o.origin }
    this.mode = o.compass ?? 'always'
    this.opened = o.open ?? true
    this.onToggle = o.onToggle
    this.view = { x: 0, z: 0, yaw: 0, camYaw: 0, siege: null, time: 0, still: o.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches }

    this.waypoints = new StationWaypoints3d(o.plan)
    this.group.add(this.waypoints.group)
    this.group.position.set(this.origin.x, this.origin.y, this.origin.z)
    this.group.rotation.y = this.origin.yaw

    if (!styled++) {
      const s = document.createElement('style')
      s.id = 'ebwm-css'
      s.textContent = CSS
      document.head.append(s)
    }
    this.map = new CityMinimapCanvas(o.plan)
    this.root.className = 'ebwm-root'
    this.root.dataset.corner = o.corner ?? 'right'
    const b = this.button
    b.type = 'button'
    b.className = 'ebwm-map'
    b.setAttribute('aria-label', 'City map')
    b.innerHTML = MAP_SVG
    b.append(this.map.canvas, document.createElement('i'))
    // a press on the map is the map's: it neither turns the view nor takes the keys away from the walker
    for (const e of ['pointerdown', 'touchstart', 'mousedown'] as const) {
      b.addEventListener(e, (v) => {
        v.stopPropagation()
        if (e === 'mousedown') v.preventDefault()
      }, { passive: e === 'touchstart' })
    }
    b.addEventListener('click', (v) => {
      v.stopPropagation()
      this.toggle()
    })
    this.root.append(this.bar.canvas, b)
    o.parent.append(this.root)
    this.watch = new ResizeObserver(() => this.fit())
    this.watch.observe(this.root)
    this.show()
    this.fit()
  }

  get isOpen(): boolean {
    return this.opened
  }

  toggle(open = !this.opened): void {
    if (open === this.opened) return
    this.opened = open
    this.show()
    this.onToggle?.(open)
  }

  setCompass(mode: CompassMode): void {
    this.mode = mode
    this.show()
  }

  /** The city grew, or it is another one. */
  setPlan(plan: CityPlan): void {
    this.plan = plan
    this.map.setPlan(plan)
    this.waypoints.setPlan(plan)
    this.wait = 0
  }

  /** For menus, scenes and full-screen panels. */
  setVisible(on: boolean): void {
    this.visible = on
    this.show()
  }

  private show(): void {
    this.root.hidden = !this.visible
    this.group.visible = this.visible
    this.button.setAttribute('aria-expanded', String(this.opened))
    this.button.toggleAttribute('data-alarm', this.alarm)
    this.bar.canvas.hidden = this.mode === 'off' || (this.mode === 'siege' && !this.sieged)
    this.wait = 0
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.root
    if (!w || !h) return
    const ratio = Math.min(2, Math.max(1, devicePixelRatio || 1))
    const size = mapSize(w, h, matchMedia('(pointer: coarse)').matches)
    this.root.style.setProperty('--ebwm-size', `${size}px`)
    this.map.resize(size, ratio)
    // it stays clear of the map in either corner, notch and all
    const wide = Math.round(Math.max(120, Math.min(300, w - 2 * (size + 20), w * 0.4)))
    this.bar.canvas.style.width = `${wide}px`
    this.bar.resize(wide, ratio)
    this.wait = 0
  }

  /** Every frame, after the player and the camera have moved. */
  update(dt: number, f: WayfindingFrame): void {
    if (!this.visible) return
    this.time += dt
    const v = this.view
    const o = this.origin
    Object.assign(v, toPlan(o, f.x, f.z))
    v.yaw = f.yaw - o.yaw
    v.camYaw = f.camYaw - o.yaw
    v.time = this.time
    const siege = f.siege ?? null
    v.siege = siege
    const alarm = !!siege?.waves.length
    if (this.sieged !== !!siege || this.alarm !== alarm) {
      this.sieged = !!siege
      this.alarm = alarm
      this.show()
    }
    this.waypoints.update(dt, this.time, { x: v.x, y: f.y - o.y, z: v.z }, !!siege, v.still)

    this.wait -= dt
    if (this.wait > 0) return
    this.wait = 1 / MAP.hz
    if (siege && (o.x || o.z || o.yaw)) {
      const local = <T extends { x: number; z: number }>(p: T): T => ({ ...p, ...toPlan(o, p.x, p.z) })
      v.siege = { waves: siege.waves.map(local), breaches: siege.breaches.map(local) }
    }
    if (this.opened) this.map.draw(v)
    if (!this.bar.canvas.hidden) this.bar.draw(this.plan, v)
  }

  dispose(): void {
    this.watch.disconnect()
    this.root.remove()
    this.waypoints.dispose()
    this.group.removeFromParent()
    if (!--styled) document.getElementById('ebwm-css')?.remove()
  }
}

export const createCityWayfinding = (o: WayfindingOptions): CityWayfinding => new CityWayfinding(o)

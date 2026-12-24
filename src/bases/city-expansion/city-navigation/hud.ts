// The navigation on the page: the dial (a compass ring round a live map), the waypoint under it, and the city map it
// opens. It shows what the navigator knows and passes taps back; it decides nothing itself.
import type { Point } from '../../layout/index.ts'
import { bearing, dialAngle, directionName, distanceText, easeView, toDial, viewRadius } from './compass.ts'
import { drawIcon, iconSvg, type IconId } from './icons.ts'
import { isKeyKind, type CityPlace } from './map.ts'
import type { CityNavigator, Waypoint } from './navigator.ts'
import { drawPlate, paintCity, type CityPlate } from './plate.ts'
import { holdStyles } from './styles.ts'
import { NAV_THEMES, css, type NavTheme } from './theme.ts'

export interface CityNavigationHudOptions {
  navigator: CityNavigator
  /** A positioned element; the page's body by default. */
  parent?: HTMLElement
  /** Travels to the waypoint at once. Left out: the map offers no such button. */
  onTravel?: () => void
  /** The map was opened or closed: hold the walker still meanwhile. */
  onOpen?: (open: boolean) => void
  /** The most pixels along the map plate's side. */
  platePixels?: number
  /** The key that opens the map (`KeyboardEvent.code`); null for none. */
  key?: string | null
}

export const HUD = {
  /** The dial is drawn at most this often (1/s). */
  rate: 30,
  /** The share of the dial's radius that is map; the rest is the compass ring. */
  face: 0.8,
  /** How near a pin on the big map a tap may miss it (css px). */
  tap: 26,
  /** The big map's near view, and how far a press may wander and still be a tap (px). */
  zoom: 2.6,
  slop: 8,
} as const

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}

function button(cls: string, icon: IconId | null, label: string, text: string, act: () => void): HTMLButtonElement {
  const b = make('button', cls, icon ? iconSvg(icon) : '')
  b.type = 'button'
  if (label) b.setAttribute('aria-label', label)
  if (text) b.append(text)
  b.addEventListener('click', act)
  return b
}

const context = (c: HTMLCanvasElement): CanvasRenderingContext2D => c.getContext('2d') as CanvasRenderingContext2D

/** Matches a canvas to its size on the page. False while it has none. */
function fit(c: HTMLCanvasElement): number {
  const w = c.clientWidth
  const h = c.clientHeight
  if (!w || !h) return 0
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const pw = Math.round(w * dpr)
  const ph = Math.round(h * dpr)
  if (c.width !== pw || c.height !== ph) {
    c.width = pw
    c.height = ph
  }
  return dpr
}

export class CityNavigationHUD {
  /** The dial and the waypoint. */
  readonly root: HTMLElement
  /** The big map over everything. */
  readonly sheet: HTMLElement
  private readonly nav: CityNavigator
  private readonly o: CityNavigationHudOptions
  private readonly dial: HTMLCanvasElement
  private readonly dialButton: HTMLButtonElement
  private readonly goal: HTMLElement
  private readonly goalMain: HTMLButtonElement
  private readonly goalName: HTMLElement
  private readonly goalFar: HTMLElement
  private readonly goalIcon: HTMLElement
  private readonly city: HTMLCanvasElement
  private readonly title: HTMLElement
  private readonly under: HTMLElement
  private readonly list: HTMLUListElement
  private readonly acts: HTMLElement
  private readonly hint: HTMLElement
  private readonly zoomButton: HTMLButtonElement
  private readonly rows = new Map<string, HTMLButtonElement>()
  private readonly freeStyles: () => void
  private theme!: NavTheme
  private plate!: CityPlate
  private ring: { rim: HTMLCanvasElement; rose: HTMLCanvasElement; size: number } | null = null
  private view = 0
  private version = -1
  private since = Infinity
  private drawn = ''
  private shown = true
  private near = false
  private readonly pan = { x: 0, z: 0 }
  private back: HTMLElement | null = null
  private gone = false

  constructor(options: CityNavigationHudOptions) {
    this.o = options
    this.nav = options.navigator
    this.freeStyles = holdStyles()

    this.root = make('div', 'ebnv-hud')
    this.dial = make('canvas')
    this.dialButton = button('ebnv-dial', null, 'Open the city map', '', () => this.open())
    this.dialButton.append(this.dial)
    this.goalIcon = make('span')
    this.goalName = make('span', 'ebnv-goal-name')
    this.goalFar = make('span', 'ebnv-goal-far')
    const text = make('span', 'ebnv-goal-text')
    text.append(this.goalName, this.goalFar)
    this.goalMain = button('ebnv-goal-main', null, '', '', () => this.toggleWalk())
    this.goalMain.append(this.goalIcon, text)
    this.goal = make('div', 'ebnv-goal')
    this.goal.append(this.goalMain, button('', 'close', 'Clear waypoint', '', () => this.nav.setWaypoint(null)))
    this.root.append(this.dialButton, this.goal)

    this.sheet = make('div', 'ebnv-map')
    this.sheet.hidden = true
    this.sheet.setAttribute('role', 'dialog')
    this.sheet.setAttribute('aria-modal', 'true')
    this.sheet.setAttribute('aria-label', 'City map')
    const panel = make('div', 'ebnv-panel')
    const sheet = make('div', 'ebnv-sheet')
    this.city = make('canvas')
    this.zoomButton = button('ebnv-zoom', null, '', '', () => this.setNear(!this.near))
    sheet.append(this.city, this.zoomButton)
    const head = make('div', 'ebnv-head')
    const title = make('div', 'ebnv-title')
    this.title = make('b')
    this.under = make('span')
    title.append(this.title, this.under)
    head.append(title, button('ebnv-close', 'close', 'Close the map', '', () => this.close()))
    this.list = make('ul', 'ebnv-list')
    this.acts = make('div', 'ebnv-acts')
    this.acts.append(button('ebnv-go', 'walk', '', 'Run there', () => {
      if (this.nav.startWalk()) this.close()
    }))
    if (options.onTravel) {
      this.acts.append(button('', 'travel', '', 'Travel', () => {
        this.close()
        options.onTravel?.()
      }))
    }
    this.acts.append(button('ebnv-drop', 'close', 'Clear waypoint', '', () => this.nav.setWaypoint(null)))
    this.hint = make('div', 'ebnv-hint')
    this.hint.textContent = 'Tap a place, or any spot on the map, to set your waypoint.'
    const foot = make('div')
    foot.append(this.acts, this.hint)
    panel.append(head, sheet, this.list, foot)
    this.sheet.append(panel)
    // Nothing pressed here reaches the walker behind it.
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart', 'touchmove', 'touchend', 'mousedown'] as const) {
      this.sheet.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    }
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.sheet.addEventListener('click', (e) => {
      if (e.target === this.sheet) this.close()
    })
    this.listenToMap()

    ;(options.parent ?? document.body).append(this.root, this.sheet)
    window.addEventListener('keydown', this.onKey, true)
    this.view = viewRadius(this.nav.map.half)
    this.cityChanged()
    this.waypointChanged()
  }

  get isOpen(): boolean {
    return !this.sheet.hidden
  }

  private onKey = (e: KeyboardEvent): void => {
    if (this.isOpen) {
      e.stopImmediatePropagation()
      if (e.code === 'Escape' || e.code === this.o.key) {
        e.preventDefault()
        if (!e.repeat) this.close()
      } else if (e.code === 'Tab') this.keepFocus(e)
      return
    }
    if (!this.o.key || e.code !== this.o.key || e.repeat || !this.shown || e.ctrlKey || e.metaKey || e.altKey) return
    // Not while somebody types, and not under another screen.
    const at = document.activeElement
    if (at instanceof HTMLElement && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName))) return
    if ([...document.querySelectorAll<HTMLElement>('[aria-modal=true]')].some((d) => d !== this.sheet && d.offsetParent !== null)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.open()
  }

  private keepFocus(e: KeyboardEvent): void {
    const all = [...this.sheet.querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.offsetParent !== null)
    const last = e.shiftKey ? all[0] : all[all.length - 1]
    const inside = this.sheet.contains(document.activeElement)
    if (inside && document.activeElement !== last) return
    e.preventDefault()
    ;(e.shiftKey ? all[all.length - 1] : all[0])?.focus()
  }

  open(): void {
    if (this.isOpen || this.gone) return
    if (document.pointerLockElement) document.exitPointerLock()
    this.nav.stopWalk()
    this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    this.sheet.hidden = false
    this.setNear(false)
    this.fillRows()
    this.rows.values().next().value?.focus({ preventScroll: true })
    this.o.onOpen?.(true)
  }

  close(): void {
    if (!this.isOpen) return
    this.sheet.hidden = true
    this.back?.focus({ preventScroll: true })
    // A focused dial would take the walker's next key as a press.
    if (document.activeElement === this.dialButton) this.dialButton.blur()
    this.back = null
    this.drawn = ''
    this.o.onOpen?.(false)
  }

  setVisible(on: boolean): void {
    this.shown = on
    this.root.hidden = !on
    if (!on) this.close()
    this.drawn = ''
  }

  /** The navigator's city changed: a new plate, new pins. */
  cityChanged(): void {
    const { map } = this.nav
    this.version = this.nav.version
    this.theme = NAV_THEMES[map.faction]
    this.plate = drawPlate(map, this.o.platePixels ?? 1024)
    this.ring = null
    for (const el of [this.root, this.sheet]) {
      el.style.setProperty('--ebnv-accent', css(this.theme.accent))
      el.style.setProperty('--ebnv-metal', css(this.theme.metal[1], 0.75))
      el.style.setProperty('--ebnv-bright', css(this.theme.metal[2]))
    }
    this.title.textContent = map.name
    this.under.textContent = `Level ${map.level} · ${this.nav.places.length} places`
    this.list.replaceChildren()
    this.rows.clear()
    for (const p of this.nav.places) {
      const row = button('', p.kind, '', '', () => this.nav.setWaypoint(p.id))
      const name = make('span', 'ebnv-place')
      name.textContent = p.name
      row.append(name, make('span', 'ebnv-far'))
      const li = make('li')
      li.append(row)
      this.list.append(li)
      this.rows.set(p.id, row)
    }
    if (this.isOpen) {
      this.setNear(false)
      this.fillRows()
    }
    this.drawn = ''
  }

  private fillRows(): void {
    for (const p of this.nav.places) {
      const far = this.rows.get(p.id)?.querySelector('.ebnv-far')
      const d = this.nav.distanceTo(p)
      if (far) far.textContent = d === Infinity ? 'No way' : d < 3 ? 'Here' : distanceText(d)
    }
  }

  /** The waypoint was set, moved or taken away, or the walk to it began or ended. */
  waypointChanged(): void {
    const to = this.nav.waypoint
    this.goal.hidden = !to
    this.acts.hidden = !to
    this.hint.hidden = to !== null
    if (to) {
      this.goalName.textContent = to.name
      this.goalIcon.innerHTML = iconSvg(this.nav.walking ? 'walk' : to.kind)
      this.goalMain.setAttribute('aria-label', this.nav.walking ? `Stop running to ${to.name}` : `Run to ${to.name}`)
    }
    for (const [id, row] of this.rows) row.setAttribute('aria-pressed', String(id === to?.placeId))
    this.drawn = ''
    if (this.isOpen) this.drawCity()
  }

  private toggleWalk(): void {
    if (this.nav.walking) this.nav.stopWalk()
    else this.nav.startWalk()
    this.goalMain.blur()
  }

  /** Once a frame. */
  update(dt: number): void {
    if (this.gone) return
    if (this.version !== this.nav.version) this.cityChanged()
    const want = viewRadius(this.nav.map.half)
    this.view = easeView(this.view, want, dt)
    this.since += dt
    if (!this.shown || this.since < 1 / HUD.rate) return
    const { pose, waypoint } = this.nav
    // Nothing moved: the picture is still right.
    const now = [pose.x.toFixed(2), pose.z.toFixed(2), pose.yaw.toFixed(3), pose.camYaw.toFixed(3), this.view.toFixed(2), this.dial.clientWidth, window.devicePixelRatio].join()
    if (now === this.drawn) return
    this.since = 0
    if (waypoint) {
      const go = this.nav.route.length > 1 ? this.nav.route[1] : waypoint
      this.goalFar.textContent = this.nav.walking ? `${distanceText(this.nav.distance)} · running` : `${distanceText(this.nav.distance)} · ${directionName(bearing(pose, go))}`
    }
    if (this.isOpen) this.drawCity()
    else this.drawDial()
    this.drawn = now
  }

  // ---------- the dial ----------

  /** The metal ring, and the rose that turns in it: letters and a mark every ten degrees. */
  private rings(size: number): { rim: HTMLCanvasElement; rose: HTMLCanvasElement; size: number } {
    if (this.ring?.size === size) return this.ring
    const t = this.theme
    const layer = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = make('canvas')
      c.width = c.height = size
      const g = context(c)
      g.translate(size / 2, size / 2)
      return [c, g]
    }
    const r = size / 2
    const face = r * HUD.face
    const [rim, g] = layer()
    const band = (outer: number, inner: number, stops: readonly (readonly [number, number])[]): void => {
      const lit = g.createLinearGradient(-outer * 0.6, -outer, outer * 0.6, outer)
      for (const [at, c] of stops) lit.addColorStop(at, css(c))
      g.beginPath()
      g.arc(0, 0, outer, 0, Math.PI * 2)
      g.arc(0, 0, inner, 0, Math.PI * 2, true)
      g.fillStyle = lit
      g.fill()
    }
    const [dark, mid, bright] = t.metal
    // A turned outer lip, the dark enamel channel the rose runs in, and an inner lip lit from the other side.
    band(r * 0.995, r * 0.93, [[0, bright], [0.35, mid], [0.6, dark], [0.85, mid], [1, dark]])
    band(r * 0.93, face, [[0, t.ink], [1, 0x000000]])
    band(face + r * 0.03, face - r * 0.012, [[0, dark], [0.4, mid], [0.75, bright], [1, mid]])
    // Glass: a soft shade at the rim of the face, a pale sheen at the top.
    const shade = g.createRadialGradient(0, 0, face * 0.72, 0, 0, face)
    shade.addColorStop(0, 'rgba(0,0,0,0)')
    shade.addColorStop(1, 'rgba(0,0,0,.5)')
    g.fillStyle = shade
    g.beginPath()
    g.arc(0, 0, face - r * 0.012, 0, Math.PI * 2)
    g.fill()
    const sheen = g.createLinearGradient(0, -face, 0, 0)
    sheen.addColorStop(0, 'rgba(255,255,255,.2)')
    sheen.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = sheen
    g.beginPath()
    g.ellipse(0, -face * 0.52, face * 0.72, face * 0.42, 0, 0, Math.PI * 2)
    g.fill()

    const [rose, q] = layer()
    const middle = (r * 0.93 + face + r * 0.03) / 2
    const wide = r * 0.93 - face - r * 0.03
    q.textAlign = 'center'
    q.textBaseline = 'middle'
    for (let d = 0; d < 360; d += 10) {
      q.save()
      q.rotate((d * Math.PI) / 180)
      if (d % 90 === 0) {
        q.font = `700 ${wide * 1.15}px Georgia,serif`
        q.fillStyle = d === 0 ? css(t.accent) : css(bright)
        q.fillText('NESW'[d / 90], 0, -middle + wide * 0.05)
      } else {
        const long = d % 45 === 0 ? 0.72 : d % 30 === 0 ? 0.5 : 0.3
        q.fillStyle = css(bright, d % 30 === 0 ? 0.95 : 0.6)
        q.fillRect(-size * 0.0035, -middle - (wide * long) / 2, size * 0.007, wide * long)
      }
      q.restore()
    }
    return (this.ring = { rim, rose, size })
  }

  private drawDial(): void {
    const dpr = fit(this.dial)
    if (!dpr) return
    const g = context(this.dial)
    const t = this.theme
    const { pose, waypoint, route, places, posts } = this.nav
    const size = this.dial.width
    const r = size / 2
    const face = r * HUD.face
    const k = face / this.view
    const look = pose.camYaw
    const spot = (p: Point): { x: number; y: number } => {
      const at = toDial(p.x - pose.x, p.z - pose.z, look)
      return { x: at.x * k, y: at.y * k }
    }
    g.setTransform(1, 0, 0, 1, r, r)
    g.clearRect(-r, -r, size, size)
    g.save()
    g.beginPath()
    g.arc(0, 0, face, 0, Math.PI * 2)
    g.clip()
    g.fillStyle = css(t.field)
    g.fillRect(-r, -r, size, size)
    g.save()
    g.rotate(look)
    const s = k / this.plate.scale
    const half = this.plate.canvas.width / 2
    g.imageSmoothingQuality = 'high'
    g.drawImage(this.plate.canvas, pose.x * k - half * s, pose.z * k - half * s, half * 2 * s, half * 2 * s)
    g.restore()
    this.drawRoute(g, route.map(spot), dpr)
    for (const p of posts) {
      const at = spot(p)
      if (Math.hypot(at.x, at.y) > face) continue
      g.fillStyle = css(t.metal[2])
      g.strokeStyle = css(t.ink)
      g.lineWidth = dpr
      g.beginPath()
      g.rect(at.x - 1.7 * dpr, at.y - 1.7 * dpr, 3.4 * dpr, 3.4 * dpr)
      g.fill()
      g.stroke()
    }
    // The key places are drawn last, over the rest.
    for (let i = places.length - 1; i >= 0; i--) {
      const p = places[i]
      if (p.kind === 'building' || p.id === waypoint?.placeId) continue
      const at = spot(p)
      if (Math.hypot(at.x, at.y) < face - 7 * dpr) this.drawPin(g, p, at.x, at.y, (isKeyKind(p.kind) ? 8 : 6) * dpr, false)
    }
    g.restore()

    const ring = this.rings(size)
    g.drawImage(ring.rim, -r, -r)
    g.save()
    g.rotate(look)
    g.drawImage(ring.rose, -r, -r)
    g.restore()

    if (waypoint) {
      const at = spot(waypoint)
      const d = Math.hypot(at.x, at.y)
      const rimAt = face - 5 * dpr
      if (d <= rimAt) this.drawPin(g, waypoint, at.x, at.y, 9.5 * dpr, true)
      else {
        // Off the map: the pin waits at the rim, where it lies.
        const a = dialAngle(look, bearing(pose, waypoint))
        g.save()
        g.rotate(a)
        g.fillStyle = css(t.accent)
        g.strokeStyle = css(t.ink)
        g.lineWidth = dpr
        g.beginPath()
        g.moveTo(0, -r * 0.985)
        g.lineTo(6.5 * dpr, -face - 1 * dpr)
        g.lineTo(-6.5 * dpr, -face - 1 * dpr)
        g.closePath()
        g.fill()
        g.stroke()
        g.restore()
        this.drawPin(g, waypoint, Math.sin(a) * (rimAt - 4 * dpr), -Math.cos(a) * (rimAt - 4 * dpr), 9.5 * dpr, true)
      }
    }
    this.drawArrow(g, 0, 0, dialAngle(look, pose.yaw), 8.5 * dpr)
  }

  private drawRoute(g: CanvasRenderingContext2D, pts: readonly { x: number; y: number }[], dpr: number): void {
    if (pts.length < 2) return
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
    g.lineJoin = g.lineCap = 'round'
    g.strokeStyle = css(this.theme.ink, 0.75)
    g.lineWidth = 5 * dpr
    g.stroke()
    g.strokeStyle = css(this.theme.accent)
    g.lineWidth = 2.4 * dpr
    g.stroke()
  }

  /** A struck metal token with the place's mark. */
  private drawPin(g: CanvasRenderingContext2D, p: CityPlace | Waypoint, x: number, y: number, r: number, chosen: boolean): void {
    const t = this.theme
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = chosen ? css(t.accent) : css(t.ink, 0.92)
    g.fill()
    g.lineWidth = r * 0.17
    g.strokeStyle = chosen ? css(t.ink) : css(t.metal[2])
    g.stroke()
    drawIcon(g, p.kind, x, y, r * 1.3, chosen ? css(t.ink) : css(t.metal[2]))
  }

  private drawArrow(g: CanvasRenderingContext2D, x: number, y: number, angle: number, r: number): void {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.beginPath()
    g.moveTo(0, -r)
    g.lineTo(r * 0.72, r * 0.8)
    g.lineTo(0, r * 0.42)
    g.lineTo(-r * 0.72, r * 0.8)
    g.closePath()
    g.lineJoin = 'round'
    g.lineWidth = r * 0.34
    g.strokeStyle = css(this.theme.ink)
    g.stroke()
    g.fillStyle = '#fffaf0'
    g.fill()
    g.restore()
  }

  // ---------- the big map ----------

  private setNear(near: boolean): void {
    this.near = near
    this.pan.x = near ? this.nav.pose.x : 0
    this.pan.z = near ? this.nav.pose.z : 0
    this.zoomButton.innerHTML = iconSvg(near ? 'all' : 'focus')
    this.zoomButton.setAttribute('aria-label', near ? 'Show the whole city' : 'Look closer round you')
    this.drawCity()
  }

  /** Css pixels a metre on the big map. */
  private get mapScale(): number {
    const whole = Math.min(this.city.clientWidth, this.city.clientHeight) / (this.plate.reach * 2)
    return this.near ? Math.max(whole, whole * HUD.zoom * Math.max(0.55, this.plate.reach / 200)) : whole
  }

  private keepPan(): void {
    const room = Math.max(0, this.plate.reach - Math.min(this.city.clientWidth, this.city.clientHeight) / 2 / this.mapScale)
    this.pan.x = Math.max(-room, Math.min(room, this.pan.x))
    this.pan.z = Math.max(-room, Math.min(room, this.pan.z))
  }

  private drawCity(): void {
    const dpr = fit(this.city)
    if (!dpr || !this.isOpen) return
    this.keepPan()
    const g = context(this.city)
    const { pose, waypoint, route, places, posts } = this.nav
    const t = this.theme
    const w = this.city.width
    const h = this.city.height
    const k = this.mapScale * dpr
    const spot = (p: Point): { x: number; y: number } => ({ x: -(p.x - this.pan.x) * k, y: -(p.z - this.pan.z) * k })
    g.setTransform(1, 0, 0, 1, w / 2, h / 2)
    g.fillStyle = css(t.field)
    g.fillRect(-w / 2, -h / 2, w, h)
    const o = spot({ x: 0, z: 0 })
    g.save()
    g.translate(o.x, o.y)
    paintCity(g, this.nav.map, k)
    g.restore()
    for (const p of posts) {
      const at = spot(p)
      g.fillStyle = css(t.metal[2])
      g.strokeStyle = css(t.ink)
      g.lineWidth = dpr
      g.beginPath()
      g.rect(at.x - 2 * dpr, at.y - 2 * dpr, 4 * dpr, 4 * dpr)
      g.fill()
      g.stroke()
    }
    this.drawRoute(g, route.map(spot), dpr)
    const r = 11 * dpr
    const taken: { x0: number; x1: number; y0: number; y1: number }[] = []
    const spots = places.map((p) => ({ p, at: spot(p), r: isKeyKind(p.kind) ? r : r * 0.8 }))
    for (const s of spots) taken.push({ x0: s.at.x - s.r, x1: s.at.x + s.r, y0: s.at.y - s.r, y1: s.at.y + s.r })
    for (let i = spots.length - 1; i >= 0; i--) {
      const s = spots[i]
      if (s.p.id !== waypoint?.placeId) this.drawPin(g, s.p, s.at.x, s.at.y, s.r, false)
    }
    if (waypoint) {
      const at = spot(waypoint.placeId ? (this.nav.place(waypoint.placeId) ?? waypoint) : waypoint)
      this.drawPin(g, waypoint, at.x, at.y, r * 1.2, true)
    }
    // Names where there is room for them, the key places first.
    g.font = `600 ${11.5 * dpr}px "Avenir Next","Segoe UI",system-ui,sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    for (const s of spots) {
      const wide = g.measureText(s.p.name).width / 2 + 3 * dpr
      for (const side of [1, -1]) {
        const y = s.at.y + side * (s.r + 9 * dpr)
        const box = { x0: s.at.x - wide, x1: s.at.x + wide, y0: y - 7 * dpr, y1: y + 7 * dpr }
        if (box.x0 < -w / 2 || box.x1 > w / 2 || box.y0 < -h / 2 || box.y1 > h / 2) continue
        if (taken.some((q) => q.x0 < box.x1 && q.x1 > box.x0 && q.y0 < box.y1 && q.y1 > box.y0)) continue
        taken.push(box)
        g.lineWidth = 3.4 * dpr
        g.strokeStyle = css(t.ink, 0.9)
        g.strokeText(s.p.name, s.at.x, y)
        g.fillStyle = '#fff8e6'
        g.fillText(s.p.name, s.at.x, y)
        break
      }
    }
    const me = spot(pose)
    this.drawArrow(g, me.x, me.y, dialAngle(0, pose.yaw), 10 * dpr)
    // North, at the top left.
    g.font = `700 ${15 * dpr}px Georgia,serif`
    const nx = -w / 2 + 18 * dpr
    const ny = -h / 2 + 30 * dpr
    g.lineWidth = 4 * dpr
    g.strokeStyle = css(t.ink, 0.9)
    g.fillStyle = css(t.accent)
    g.strokeText('N', nx, ny)
    g.fillText('N', nx, ny)
    g.beginPath()
    g.moveTo(nx, ny - 21 * dpr)
    g.lineTo(nx + 5 * dpr, ny - 10 * dpr)
    g.lineTo(nx - 5 * dpr, ny - 10 * dpr)
    g.closePath()
    g.stroke()
    g.fill()
  }

  private listenToMap(): void {
    const c = this.city
    let press: { id: number; x: number; y: number; px: number; pz: number; moved: boolean } | null = null
    c.addEventListener('pointerdown', (e) => {
      if (press || e.button !== 0) return
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, px: this.pan.x, pz: this.pan.z, moved: false }
      c.setPointerCapture(e.pointerId)
    })
    c.addEventListener('pointermove', (e) => {
      if (!press || e.pointerId !== press.id) return
      const dx = e.clientX - press.x
      const dy = e.clientY - press.y
      if (Math.hypot(dx, dy) > HUD.slop) press.moved = true
      if (!press.moved || !this.near) return
      this.pan.x = press.px + dx / this.mapScale
      this.pan.z = press.pz + dy / this.mapScale
      this.drawCity()
    })
    c.addEventListener('pointerup', (e) => {
      if (!press || e.pointerId !== press.id) return
      const tap = !press.moved
      press = null
      if (tap) this.tapMap(e.clientX, e.clientY)
    })
    c.addEventListener('pointercancel', () => (press = null))
  }

  private tapMap(clientX: number, clientY: number): void {
    const box = this.city.getBoundingClientRect()
    const k = this.mapScale
    // From page pixels to the canvas's own, should the page be scaled.
    const zoom = box.width / this.city.clientWidth || 1
    const x = this.pan.x - (clientX - box.left - box.width / 2) / zoom / k
    const z = this.pan.z - (clientY - box.top - box.height / 2) / zoom / k
    let best: CityPlace | null = null
    let bestD: number = HUD.tap
    for (const p of this.nav.places) {
      const d = Math.hypot(p.x - x, p.z - z) * k
      if (d < bestD) {
        best = p
        bestD = d
      }
    }
    this.nav.setWaypoint(best ? best.id : { x, z })
    if (best) this.rows.get(best.id)?.scrollIntoView({ block: 'nearest' })
  }

  dispose(): void {
    if (this.gone) return
    this.close()
    this.gone = true
    window.removeEventListener('keydown', this.onKey, true)
    this.root.remove()
    this.sheet.remove()
    // Phones keep a canvas's memory until it has no size.
    for (const c of [this.dial, this.city, this.plate.canvas, this.ring?.rim, this.ring?.rose]) if (c) c.width = c.height = 0
    this.freeStyles()
  }
}

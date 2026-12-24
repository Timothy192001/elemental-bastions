// The strip and the map on the page, for one walk through the city. They read the city's own navigation (where the player
// is, its places, the waypoint) and set its waypoint; the light over it, the way to it and "Run there" are the city's.
import type { CityNavigation } from '../../bases/city-expansion/city-navigation/index.ts'
import { CityMinimapCanvas, mapRange, planFromLayout, type CityPlan, type MapView } from '../../bases/city-expansion/city-minimap-waypoints/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { GUIDE } from '../../bases/onboarding/index.ts'
import { FOLDED, SIGNS, svg } from './icons.ts'
import { MAP, STRIP, aheadOf, facing, groundAt, guideKind, layMap, layStrip, marksOf, metres, objectiveOf, signAt, stripX, turnTo, type Mark, type Objective } from './rules.ts'
import { addCompassStyles } from './styles.ts'

/** Pictures a second, seconds between two looks at the guide, and how long a ping rings. */
const HUD = { rate: 30, guide: 1, ring: 1.2 } as const
const GOLD = '#ffd76a'
const INK = 'rgba(12,14,20,.92)'
const LETTERS = ['N', 'E', 'S', 'W'] as const

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}

function button(cls: string, label: string, html: string, act: (e: MouseEvent) => void): HTMLButtonElement {
  const b = make('button', cls, html)
  b.type = 'button'
  b.setAttribute('aria-label', label)
  b.addEventListener('click', (e) => {
    act(e)
    // (Enter and Space belong to the walk again)
    b.blur()
  })
  return b
}

export class CompassHud {
  private readonly nav: CityNavigation
  private readonly still: () => boolean
  private readonly city: HTMLElement
  private readonly strip = make('div', 'ebcx-strip')
  private readonly scale = make('canvas')
  private readonly line = make('p')
  private readonly map = make('div', 'ebcx-map')
  private readonly disc: HTMLButtonElement
  private readonly buttons = new Map<string, HTMLButtonElement>()
  private readonly watch: ResizeObserver
  private readonly unstyle: () => void
  private readonly signs = new Map<string, Path2D>()
  private picture: CityMinimapCanvas | null = null
  private plan!: CityPlan
  private marks: Mark[] = []
  private laid: { x: number; y: number }[] = []
  private version = -1
  private guide: ReturnType<typeof guideKind> = null
  private asked = Infinity
  private since = Infinity
  private rung = Infinity
  private width = 0
  private size = 0
  private ratio = 1
  private drawn = ''
  private readonly view: MapView = { x: 0, z: 0, yaw: 0, camYaw: 0, siege: null, time: 0, still: true }

  /** `city`: the walk's own layer, which holds the navigation. */
  constructor(nav: CityNavigation, layer: HTMLElement, city: HTMLElement, still: () => boolean) {
    this.nav = nav
    this.city = city
    this.still = still
    this.unstyle = addCompassStyles()
    this.disc = button('ebcx-disc', 'City minimap: tap a place to set your waypoint', '', (e) => this.tap(e))
    this.map.append(button('ebcx-whole', 'Open the city map', svg(FOLDED), () => nav.openMap()), this.disc)
    this.strip.setAttribute('role', 'group')
    this.strip.append(this.scale, this.line)
    // a press here is not one that walks, looks or reads a signpost
    for (const el of [this.map, this.strip]) for (const type of ['pointerdown', 'click'] as const) el.addEventListener(type, (e) => e.stopPropagation())
    layer.prepend(this.strip, this.map)
    city.classList.add('ebcx-on')
    this.watch = new ResizeObserver(() => this.fit())
    const top = city.querySelector('.ebct-top')
    for (const el of [top, this.strip, this.disc]) if (el) this.watch.observe(el)
    this.fit()
  }

  private fit(): void {
    const bar = [...this.city.querySelectorAll('.ebct-top > *')].reduce((y, e) => Math.max(y, e.getBoundingClientRect().bottom), 0)
    if (bar) this.city.style.setProperty('--ebcx-top', `${Math.ceil(bar)}px`)
    this.width = this.strip.clientWidth
    this.size = this.disc.clientWidth
    this.ratio = Math.min(2, Math.max(1, devicePixelRatio || 1))
    if (this.width) {
      this.scale.width = Math.round(this.width * this.ratio)
      this.scale.height = Math.round(44 * this.ratio)
    }
    if (this.size) this.picture?.resize(this.size, this.ratio)
    this.drawn = ''
  }

  /** The city as it stands in this view: its own map, without the module's signs (ours are drawn over it). */
  private survey(): void {
    const { map, version } = this.nav.navigator
    this.version = version
    const layout = starterBaseLayout(map.faction, map.seed)
    this.plan = {
      ...planFromLayout(layout), stations: [], half: map.half, walls: map.walls, blocks: map.blocks.map((b) => b.area),
      roads: [...map.courts, ...map.roads.flatMap((r) => (r.area ? [r.area] : []))],
    }
    if (this.picture) this.picture.setPlan(this.plan)
    else {
      this.picture = new CityMinimapCanvas(this.plan)
      this.disc.append(this.picture.canvas)
      if (this.size) this.picture.resize(this.size, this.ratio)
    }
    this.marks = marksOf(map.places, layout.interactions)
    for (const b of this.buttons.values()) b.remove()
    this.buttons.clear()
    for (const m of this.marks) {
      const b = button('', m.name, `<span>${svg(SIGNS[m.id])}</span>`, () => this.ping(m))
      b.dataset.mark = m.id
      b.title = m.name
      this.buttons.set(m.id, b)
      this.strip.append(b)
      if (!this.signs.has(m.id)) this.signs.set(m.id, new Path2D(SIGNS[m.id]))
    }
    this.drawn = ''
  }

  private objective(): Objective | null {
    return objectiveOf(this.nav.waypoint, this.guide, this.nav.places, this.marks)
  }

  /** One tap sets the waypoint there; a tap on the mark that has it takes it away again. */
  private ping(m: Mark): void {
    if (this.nav.waypoint && this.objective()?.mark === m.id) return void this.nav.setWaypoint(null)
    if (!this.nav.setWaypoint(m.place ?? m)) return
    const w = this.nav.waypoint
    if (w && !w.placeId) {
      // (to the city it is a spot on the ground: its chip is to say what is there)
      w.name = m.name
      this.nav.hud?.waypointChanged()
    }
    this.ring()
    const b = this.buttons.get(m.id)!
    b.classList.remove('ebcx-ping')
    if (this.still()) return
    void b.offsetWidth
    b.classList.add('ebcx-ping')
  }

  private ring(): void {
    this.rung = 0
    this.drawn = ''
  }

  private tap(e: MouseEvent): void {
    // (Enter on the focused map points at nothing)
    if (e.detail === 0 || !this.size) return this.nav.openMap()
    const r = this.disc.getBoundingClientRect()
    const x = e.clientX - r.left - r.width / 2
    const y = e.clientY - r.top - r.height / 2
    const hit = signAt(this.laid, x, y)
    if (hit >= 0) return this.ping(this.marks[hit])
    if (Math.hypot(x, y) > r.width / 2) return
    const { pose } = this.nav.navigator
    if (this.nav.setWaypoint(groundAt(pose, pose.camYaw, x, y, mapRange(this.plan.half), this.size / 2))) this.ring()
  }

  update(dt: number): void {
    const { nav } = this
    this.since += dt
    this.asked += dt
    this.rung += dt
    if (this.since < 1 / HUD.rate - 0.002 || nav.isOpen || !this.strip.offsetParent && !this.strip.getClientRects().length) return
    this.since = 0
    if (this.version !== nav.navigator.version) this.survey()
    if (this.asked > HUD.guide) {
      this.asked = 0
      try {
        this.guide = guideKind(localStorage.getItem(GUIDE.key))
      } catch {
        this.guide = null
      }
    }
    const { pose, waypoint } = nav.navigator
    const ringing = this.rung < HUD.ring && !this.still()
    const now = `${pose.x.toFixed(2)},${pose.z.toFixed(2)},${pose.yaw.toFixed(3)},${pose.camYaw.toFixed(3)},${this.guide},${waypoint ? `${waypoint.x},${waypoint.z}` : ''},${ringing ? this.rung : ''}`
    if (now === this.drawn) return
    this.drawn = now
    const goal = this.objective()
    this.drawStrip(goal)
    this.drawMap(goal, ringing)
  }

  private drawStrip(goal: Objective | null): void {
    const { pose } = this.nav.navigator
    const { width, marks } = this
    if (!width) return
    const turns = marks.map((m) => turnTo(pose, pose.camYaw, m))
    const at = layStrip(turns, width)
    marks.forEach((m, i) => {
      const b = this.buttons.get(m.id)!
      b.style.transform = `translateX(${at[i].toFixed(1)}px)`
      const mine = goal?.mark === m.id
      b.toggleAttribute('data-behind', Math.abs(turns[i]) > STRIP.half)
      b.toggleAttribute('data-goal', mine)
      b.setAttribute('aria-pressed', String(mine && !!this.nav.waypoint))
    })

    const g = this.scale.getContext('2d')
    if (g) {
      g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
      g.clearRect(0, 0, width, 44)
      const back = g.createLinearGradient(0, 0, width, 0)
      for (const [s, a] of [[0, 0.15], [0.15, 0.6], [0.85, 0.6], [1, 0.15]]) back.addColorStop(s, `rgba(12,14,20,${a})`)
      g.fillStyle = back
      g.fillRect(0, 30, width, 14)
      g.font = '700 12px "Avenir Next","Segoe UI",sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      for (let i = 0; i < 24; i++) {
        // clockwise from north: turning right lowers the yaw
        const t = Math.atan2(Math.sin(pose.camYaw + (i * Math.PI) / 12), Math.cos(pose.camYaw + (i * Math.PI) / 12))
        if (Math.abs(t) > STRIP.half) continue
        const x = stripX(t, width)
        g.fillStyle = i ? '#f3e6c8' : GOLD
        if (i % 6 === 0) g.fillText(LETTERS[i / 6], x, 37.5)
        else {
          g.globalAlpha = 0.65
          g.fillRect(x - 0.5, i % 3 ? 35 : 33, 1, i % 3 ? 5 : 9)
          g.globalAlpha = 1
        }
      }
      const notch = (x: number, r: number, color: string): void => {
        g.beginPath()
        g.moveTo(x - r, 30)
        g.lineTo(x + r, 30)
        g.lineTo(x, 30 + r * 1.3)
        g.closePath()
        g.fillStyle = color
        g.fill()
      }
      // straight ahead, and the objective's true bearing (its button may have been moved aside)
      notch(width / 2, 4.5, '#ffffff')
      if (goal) {
        const x = stripX(turnTo(pose, pose.camYaw, goal), width)
        g.save()
        g.translate(x, 37.5)
        g.rotate(Math.PI / 4)
        g.fillStyle = GOLD
        g.strokeStyle = INK
        g.lineWidth = 1.5
        g.fillRect(-4, -4, 8, 8)
        g.strokeRect(-4, -4, 8, 8)
        g.restore()
      }
    }

    // what is looked at, or else where to go
    const ahead = aheadOf(turns)
    const far = (p: { x: number; z: number }): number => Math.hypot(p.x - pose.x, p.z - pose.z)
    const seen = ahead >= 0 && goal?.mark !== marks[ahead].id ? marks[ahead] : null
    const text = seen ? `${seen.name} · ${metres(far(seen))}` : goal ? `◆ ${goal.name} · ${metres(this.nav.waypoint ? this.nav.navigator.distance : far(goal))}` : ''
    if (this.line.textContent !== text) this.line.textContent = text
    this.line.toggleAttribute('data-goal', !seen && !!goal)
    const label = `Compass: facing ${facing(pose.camYaw)}`
    if (this.strip.getAttribute('aria-label') !== label) this.strip.setAttribute('aria-label', label)
  }

  private drawMap(goal: Objective | null, ringing: boolean): void {
    const { picture, size, marks } = this
    const g = picture?.canvas.getContext('2d')
    if (!picture || !g || !size) return
    const { pose } = this.nav.navigator
    const R = size / 2
    const range = mapRange(this.plan.half)
    this.view.x = pose.x
    this.view.z = pose.z
    this.view.yaw = pose.yaw
    this.view.camYaw = pose.camYaw
    picture.draw(this.view)
    this.laid = layMap(pose, pose.camYaw, marks, range, R)
    g.setTransform(this.ratio, 0, 0, this.ratio, R * this.ratio, R * this.ratio)
    marks.forEach((m, i) => {
      const { x, y } = this.laid[i]
      const mine = goal?.mark === m.id
      g.beginPath()
      g.arc(x, y, MAP.sign, 0, Math.PI * 2)
      g.fillStyle = INK
      g.fill()
      g.lineWidth = mine ? 2 : 1
      g.strokeStyle = mine ? GOLD : 'rgba(243,230,200,.6)'
      g.stroke()
      g.save()
      g.translate(x - 5.5, y - 5.5)
      g.scale(11 / 24, 11 / 24)
      g.lineWidth = 2.8
      g.lineCap = g.lineJoin = 'round'
      g.strokeStyle = mine ? GOLD : '#ffffff'
      g.stroke(this.signs.get(m.id)!)
      g.restore()
    })
    if (goal) this.drawGoal(g, goal, ringing, range)

    // the player over it all, the way the body faces
    g.rotate(pose.camYaw - pose.yaw)
    g.beginPath()
    g.moveTo(0, -9)
    g.lineTo(6, 6)
    g.lineTo(0, 2.5)
    g.lineTo(-6, 6)
    g.closePath()
    g.lineWidth = 2.5
    g.lineJoin = 'round'
    g.strokeStyle = INK
    g.stroke()
    g.fillStyle = '#ffffff'
    g.fill()
  }

  private drawGoal(g: CanvasRenderingContext2D, goal: Objective, ringing: boolean, range: number): void {
    const { marks } = this
    const { pose } = this.nav.navigator
    const on = marks.findIndex((m) => m.id === goal.mark)
    const p = on >= 0 ? this.laid[on] : layMap(pose, pose.camYaw, [goal], range, this.size / 2)[0]
    if (on < 0) {
      g.save()
      g.translate(p.x, p.y)
      g.rotate(Math.PI / 4)
      g.fillStyle = GOLD
      g.strokeStyle = INK
      g.lineWidth = 1.5
      g.fillRect(-4.5, -4.5, 9, 9)
      g.strokeRect(-4.5, -4.5, 9, 9)
      g.restore()
    }
    if (ringing) {
      const t = this.rung / HUD.ring
      g.beginPath()
      g.arc(p.x, p.y, MAP.sign + t * 16, 0, Math.PI * 2)
      g.globalAlpha = 1 - t
      g.lineWidth = 2
      g.strokeStyle = GOLD
      g.stroke()
      g.globalAlpha = 1
    }
  }

  info() {
    return { marks: this.marks, signs: this.laid, objective: this.objective(), waypoint: this.nav.waypoint, pose: { ...this.nav.navigator.pose } }
  }

  dispose(): void {
    this.watch.disconnect()
    this.strip.remove()
    this.map.remove()
    this.city.classList.remove('ebcx-on')
    this.city.style.removeProperty('--ebcx-top')
    this.unstyle()
  }
}

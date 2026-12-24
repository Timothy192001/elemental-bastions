// The round corner map. The city is painted once per plan and size and only turned after that; what moves (stations on
// the rim, the player, the siege) is drawn over it. Turned with the camera: up is ahead, as on the match's radar.
import { worldToRadar } from '../../../game/minimap.ts'
import { FACTION_COLORS } from '../../core/index.ts'
import type { Point, Polygon } from '../../layout/index.ts'
import type { CityPlan, Station } from './cityPlan.ts'
import { INK, RED, cssColor, drawIcon } from './icons.ts'
import { MAP, inSiege, mapRange, nearestWaves, type SiegeSight } from './rules.ts'

export interface MapView {
  /** In the plan's own frame. */
  x: number
  z: number
  yaw: number
  camYaw: number
  siege: SiegeSight | null
  /** Seconds, for the pulse; held still with Reduce Motion. */
  time: number
  still: boolean
}

export class CityMinimapCanvas {
  readonly canvas = document.createElement('canvas')
  private readonly city = document.createElement('canvas')
  private plan: CityPlan
  private size = 0
  private ratio = 1
  /** CSS px a metre in peace, and now (it zooms out for a siege). */
  private base = 1
  private scale = 1
  private zoom = 1
  private last = 0

  constructor(plan: CityPlan) {
    this.plan = plan
    this.canvas.setAttribute('aria-hidden', 'true')
  }

  setPlan(plan: CityPlan): void {
    this.plan = plan
    if (this.size) this.paintCity()
  }

  /** `size` in CSS px. */
  resize(size: number, ratio: number): void {
    if (size === this.size && ratio === this.ratio) return
    this.size = size
    this.ratio = ratio
    this.canvas.width = this.canvas.height = Math.round(size * ratio)
    this.paintCity()
  }

  private paintCity(): void {
    const { plan } = this
    this.base = (this.size / 2 - 2) / mapRange(plan.half)
    const k = this.base * this.ratio
    const reach = plan.half + 4
    this.city.width = this.city.height = Math.ceil(reach * 2 * k)
    const g = this.city.getContext('2d')
    if (!g) return
    // the page's right is -x and its top +z, as in the view at yaw 0
    g.setTransform(-k, 0, 0, -k, (plan.center.x + reach) * k, (plan.center.z + reach) * k)
    const fill = (areas: readonly Polygon[], color: string): void => {
      g.beginPath()
      for (const a of areas) {
        a.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)))
        g.closePath()
      }
      g.fillStyle = color
      g.fill()
    }
    // (one by one: overlapping strips must not cut holes in each other)
    for (const r of plan.roads) fill([r], '#8a8474')
    for (const b of plan.blocks) fill([b], '#4a4a4e')
    // never thinner than a line one can see
    const line = (from: Point, to: Point, width: number, color: string): void => {
      g.beginPath()
      g.moveTo(from.x, from.z)
      g.lineTo(to.x, to.z)
      g.lineWidth = Math.max(width, 2.4 / this.base)
      g.strokeStyle = color
      g.stroke()
    }
    g.lineCap = 'butt'
    for (const w of plan.walls) line(w.from, w.to, w.thickness, '#e9dcc0')
    const accent = cssColor(FACTION_COLORS[plan.faction].accent)
    for (const gate of plan.gates) {
      const [ux, uz] = [Math.cos(gate.yaw) * gate.half, -Math.sin(gate.yaw) * gate.half]
      line({ x: gate.x - ux, z: gate.z - uz }, { x: gate.x + ux, z: gate.z + uz }, 1.6, accent)
    }
  }

  draw(v: MapView): void {
    const g = this.canvas.getContext('2d')
    if (!g || !this.size) return
    const R = this.size / 2
    const accent = cssColor(FACTION_COLORS[this.plan.faction].accent)
    const want = v.siege ? 1 / MAP.siege : 1
    this.zoom = v.still ? want : this.zoom + (want - this.zoom) * (1 - Math.exp(-MAP.zoom * Math.max(0, v.time - this.last)))
    this.last = v.time
    this.scale = this.base * this.zoom
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    g.clearRect(0, 0, this.size, this.size)
    g.save()
    g.beginPath()
    g.arc(R, R, R - 1, 0, Math.PI * 2)
    g.fillStyle = 'rgba(24, 27, 34, 0.62)'
    g.fill()
    g.clip()

    const { center, half } = this.plan
    const side = (half + 4) * 2 * this.scale
    g.save()
    g.globalAlpha = 0.85
    g.translate(R, R)
    // ahead has to end up on top: yaw falls as one turns right, so the picture turns with it
    g.rotate(v.camYaw)
    g.drawImage(this.city, -(center.x - v.x) * this.scale - side / 2, -(center.z - v.z) * this.scale - side / 2, side, side)
    g.restore()

    const place = (p: Point, inset: number): { x: number; y: number; clamped: boolean } => {
      const r = R - inset
      const q = worldToRadar(v.x, v.z, v.camYaw, p.x, p.z, r / this.scale, r, true)
      return { x: R + q.sx, y: R + q.sy, clamped: q.clamped }
    }

    // the gate first, then the nearest: on the rim one in the same direction as another gives way to it
    const r = this.size > 110 ? 9 : 7.5
    const far = (s: Station): number => (s.kind === 'war-gate' ? -1 : Math.hypot(s.x - v.x, s.z - v.z))
    const shown: { s: Station; q: ReturnType<typeof place> }[] = []
    for (const s of [...this.plan.stations].sort((a, b) => far(a) - far(b))) {
      if (v.siege && !inSiege(s.kind)) continue
      const q = place(s, r + 2)
      if (!q.clamped || shown.every((o) => Math.hypot(o.q.x - q.x, o.q.y - q.y) > r * 1.8)) shown.push({ s, q })
    }
    for (const { s, q } of shown.reverse()) {
      const rr = q.clamped ? r * 0.8 : r
      g.globalAlpha = q.clamped ? 0.7 : 1
      g.beginPath()
      g.arc(q.x, q.y, rr, 0, Math.PI * 2)
      g.fillStyle = INK
      g.fill()
      g.lineWidth = 1
      g.strokeStyle = accent
      g.stroke()
      drawIcon(g, s.kind, q.x, q.y, rr * 1.4, '#ffffff')
    }
    g.globalAlpha = 1

    if (v.siege) this.drawSiege(g, v, v.siege, place)

    // the player
    g.save()
    g.translate(R, R)
    g.rotate(v.camYaw - v.yaw)
    g.beginPath()
    g.moveTo(0, -8)
    g.lineTo(5.5, 6)
    g.lineTo(0, 3)
    g.lineTo(-5.5, 6)
    g.closePath()
    g.fillStyle = '#ffffff'
    g.strokeStyle = INK
    g.lineWidth = 1.5
    g.stroke()
    g.fill()
    g.restore()

    g.restore()
    g.beginPath()
    g.arc(R, R, R - 1, 0, Math.PI * 2)
    g.lineWidth = 1.5
    g.strokeStyle = v.siege?.waves.length ? RED : 'rgba(243, 230, 200, 0.45)'
    g.stroke()
  }

  private drawSiege(g: CanvasRenderingContext2D, v: MapView, siege: SiegeSight, place: (p: Point, inset: number) => { x: number; y: number; clamped: boolean }): void {
    const ring = (x: number, y: number, from: number, to: number, phase: number): void => {
      const t = v.still ? 0.4 : (v.time / MAP.every + phase) % 1
      g.beginPath()
      g.arc(x, y, from + (to - from) * t, 0, Math.PI * 2)
      g.globalAlpha = 1 - t
      g.lineWidth = 1.6
      g.strokeStyle = RED
      g.stroke()
      g.globalAlpha = 1
    }
    nearestWaves(siege.waves, v.x, v.z).forEach((w, i) => {
      const r = 2.6 + Math.min(2.4, Math.sqrt(w.count ?? 1) * 0.6)
      const q = place(w, 8)
      ring(q.x, q.y, r, r + 9, (i * 0.37) % 1)
      g.fillStyle = RED
      g.beginPath()
      if (q.clamped) {
        // out of the picture: a wedge on the rim that points the way
        const c = this.size / 2
        const a = Math.atan2(q.y - c, q.x - c)
        g.moveTo(q.x + Math.cos(a) * 6, q.y + Math.sin(a) * 6)
        g.lineTo(q.x + Math.cos(a + 2.4) * 6, q.y + Math.sin(a + 2.4) * 6)
        g.lineTo(q.x + Math.cos(a - 2.4) * 6, q.y + Math.sin(a - 2.4) * 6)
        g.closePath()
      } else g.arc(q.x, q.y, r, 0, Math.PI * 2)
      g.fill()
    })
    for (const b of siege.breaches) {
      const q = place(b, 9)
      ring(q.x, q.y, 6, 14, 0)
      g.beginPath()
      g.arc(q.x, q.y, 7.5, 0, Math.PI * 2)
      g.fillStyle = INK
      g.fill()
      drawIcon(g, 'breach', q.x, q.y - 0.5, 11, RED, 3)
    }
  }
}

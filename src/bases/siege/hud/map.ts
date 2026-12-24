// The siege map: your side at the bottom, the wall across, the three roads between. The roads are drawn once; only what
// moves is drawn again. Shapes tell the sides apart as well as colours: yours are discs, theirs are arrowheads.
import { fitMap, wallLook, type MapFit, type SiegeView, type WallLook } from './rules.ts'

export const MAP_COLORS = {
  own: '#7cc4ff', foe: '#ff9a5c', road: 'rgba(214,190,140,.42)', chosen: '#ffd76a', hero: '#ffffff', trap: '#d9a3ff',
}
export const WALL_COLORS: Readonly<Record<WallLook, string>> = { whole: '#e9dcc0', low: '#ffb03a', open: '#ff5c48' }

export class SiegeMap {
  readonly canvas = document.createElement('canvas')
  private readonly ground = document.createElement('canvas')
  private fit: MapFit | null = null
  /** What the ground was last drawn for. */
  private size = 0
  private ratio = 0
  private side = ''
  private lanes: SiegeView['lanes'] | null = null
  private minZ = 0
  private maxZ = 0

  constructor() {
    this.canvas.className = 'ebsg-map'
    this.canvas.setAttribute('role', 'img')
    this.canvas.setAttribute('aria-label', 'Siege map: roads, wall, turrets and squads')
  }

  /** `size` in CSS px, as the style sheet sets it. */
  draw(v: SiegeView, chosen: string | null, size: number): void {
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
    if (!this.fit || size !== this.size || ratio !== this.ratio || v.side !== this.side || v.lanes !== this.lanes
      || v.bounds.minZ !== this.minZ || v.bounds.maxZ !== this.maxZ) this.layOut(v, size, ratio)
    const g = this.canvas.getContext('2d')
    const f = this.fit
    if (!g || !f) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, this.canvas.width, this.canvas.height)
    g.drawImage(this.ground, 0, 0)
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    if (v.stage !== 'inner') {
      for (const l of v.lanes) {
        if (l.id === chosen) this.road(g, l.line, MAP_COLORS.chosen, 3)
        this.wall(g, l.line[l.line.length - 1], l.wall)
      }
    }
    for (const t of v.turrets) {
      const x = this.x(t.x, t.z)
      const y = this.y(t.x, t.z)
      const color = v.side === 'defend' ? MAP_COLORS.own : MAP_COLORS.foe
      if (t.up) {
        g.fillStyle = color
        g.fillRect(x - 2.5, y - 2.5, 5, 5)
      } else this.cross(g, x, y, 2, 'rgba(243,230,200,.45)')
    }
    for (const t of v.traps) this.cross(g, this.x(t.x, t.z), this.y(t.x, t.z), 2.5, MAP_COLORS.trap)
    g.lineWidth = 1
    g.strokeStyle = 'rgba(10,8,6,.9)'
    for (const s of v.foes) {
      if (s.soldiers <= 0) continue
      const x = this.x(s.x, s.z)
      const y = this.y(s.x, s.z)
      g.beginPath()
      g.moveTo(x, y + 4)
      g.lineTo(x + 4, y - 3)
      g.lineTo(x - 4, y - 3)
      g.closePath()
      g.fillStyle = MAP_COLORS.foe
      g.fill()
      g.stroke()
    }
    for (const s of v.squads) {
      if (s.soldiers <= 0) continue
      g.beginPath()
      g.arc(this.x(s.x, s.z), this.y(s.x, s.z), 3.5, 0, Math.PI * 2)
      g.fillStyle = MAP_COLORS.own
      g.fill()
      g.stroke()
    }
    if (v.hero?.up) this.hero(g, v.hero)
  }

  private x(x: number, z: number): number {
    return this.fit ? this.fit.ax * x + this.fit.az * z + this.fit.a0 : 0
  }

  private y(x: number, z: number): number {
    return this.fit ? this.fit.bx * x + this.fit.bz * z + this.fit.b0 : 0
  }

  private layOut(v: SiegeView, size: number, ratio: number): void {
    this.size = size
    this.ratio = ratio
    this.side = v.side
    this.lanes = v.lanes
    this.minZ = v.bounds.minZ
    this.maxZ = v.bounds.maxZ
    this.fit = fitMap(v.bounds, v.side, size, size)
    for (const c of [this.canvas, this.ground]) c.width = c.height = Math.round(size * ratio)
    const g = this.ground.getContext('2d')
    if (!g) return
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    for (const l of v.lanes) this.road(g, l.line, MAP_COLORS.road, 5)
    const end = v.lanes[0]?.line[v.lanes[0].line.length - 1]
    if (!end) return
    const y = this.y(end.x, end.z)
    g.fillStyle = 'rgba(233,220,192,.38)'
    g.fillRect(0, y - 1, size, 2)
  }

  private road(g: CanvasRenderingContext2D, line: SiegeView['lanes'][number]['line'], color: string, width: number): void {
    g.beginPath()
    for (let i = 0; i < line.length; i++) {
      const x = this.x(line[i].x, line[i].z)
      const y = this.y(line[i].x, line[i].z)
      if (i) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.lineWidth = width
    g.lineCap = g.lineJoin = 'round'
    g.strokeStyle = color
    g.stroke()
  }

  private wall(g: CanvasRenderingContext2D, at: { x: number; z: number } | undefined, wall: number): void {
    if (!at) return
    const x = this.x(at.x, at.z)
    const y = this.y(at.x, at.z)
    const look = wallLook(wall)
    g.fillStyle = WALL_COLORS[look]
    if (look === 'open') {
      // a gap between two stumps
      g.clearRect(x - 6, y - 2, 12, 4)
      g.fillRect(x - 9, y - 3, 3, 6)
      g.fillRect(x + 6, y - 3, 3, 6)
    } else g.fillRect(x - 8, y - 2.5, 16, 5)
  }

  private cross(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    g.beginPath()
    g.moveTo(x - r, y - r)
    g.lineTo(x + r, y + r)
    g.moveTo(x + r, y - r)
    g.lineTo(x - r, y + r)
    g.lineWidth = 1.5
    g.strokeStyle = color
    g.stroke()
  }

  private hero(g: CanvasRenderingContext2D, h: { x: number; z: number; yaw: number }): void {
    const f = this.fit
    if (!f) return
    const sx = Math.sin(h.yaw)
    const sz = Math.cos(h.yaw)
    const dx = (f.ax * sx + f.az * sz) / f.scale
    const dy = (f.bx * sx + f.bz * sz) / f.scale
    const x = this.x(h.x, h.z)
    const y = this.y(h.x, h.z)
    g.beginPath()
    g.moveTo(x + dx * 6, y + dy * 6)
    g.lineTo(x - dx * 4 - dy * 4, y - dy * 4 + dx * 4)
    g.lineTo(x - dx * 4 + dy * 4, y - dy * 4 - dx * 4)
    g.closePath()
    g.fillStyle = MAP_COLORS.hero
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = 'rgba(10,8,6,.9)'
    g.stroke()
  }
}

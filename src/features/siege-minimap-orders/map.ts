// The rally rings on the siege's own map: a second, clear canvas over it, drawn only when a ring has changed.
import { fitMap, type SiegeView } from '../../bases/siege/hud/rules.ts'
import type { Ring, RingKind } from './rules.ts'

const COLOR: Readonly<Record<RingKind, string>> = { hold: '#8fd0ff', push: '#ffb63d', flank: '#6fe0a0' }

export class MapRings {
  private readonly canvas = document.createElement('canvas')
  private readonly over: HTMLElement
  private readonly bounds: SiegeView['bounds']
  private readonly side: SiegeView['side']
  private was = ''

  constructor(over: HTMLElement, bounds: SiegeView['bounds'], side: SiegeView['side']) {
    this.over = over
    this.bounds = bounds
    this.side = side
    this.canvas.className = 'ebmo-map'
    this.canvas.setAttribute('aria-hidden', 'true')
    over.after(this.canvas)
  }

  /** `size`: the map's, in CSS px. */
  draw(rings: readonly Ring[]): void {
    const size = this.over.clientWidth
    let key = `${size}`
    for (const r of rings) key += `|${r.kind}${Math.round(r.x)},${Math.round(r.z)}${r.there ? 't' : ''}`
    if (key === this.was) return
    this.was = key
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
    this.canvas.width = this.canvas.height = Math.round(size * ratio)
    const g = this.canvas.getContext('2d')
    if (!g || !size) return
    const f = fitMap(this.bounds, this.side, size, size)
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    for (const r of rings) {
      g.beginPath()
      g.arc(f.ax * r.x + f.az * r.z + f.a0, f.bx * r.x + f.bz * r.z + f.b0, 6.5, 0, Math.PI * 2)
      g.setLineDash(r.there ? [] : [3, 2.4])
      g.lineWidth = 3.4
      g.strokeStyle = 'rgba(10,8,6,.75)'
      g.stroke()
      g.lineWidth = 1.8
      g.strokeStyle = COLOR[r.kind]
      g.stroke()
    }
  }

  dispose(): void {
    this.canvas.remove()
  }
}

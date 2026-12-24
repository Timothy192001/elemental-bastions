// The strip at the top: which way one looks (N is the War Gate's side of the city) and where the War Gate, or in a siege
// the nearest breach, lies. What is past an end waits there with an arrow.
import { FACTION_COLORS } from '../../core/index.ts'
import type { CityPlan } from './cityPlan.ts'
import type { MapView } from './cityMinimapCanvas.ts'
import { INK, RED, cssColor, drawIcon } from './icons.ts'
import { COMPASS, MAP, bearing, headingFor, onStrip } from './rules.ts'

const LETTERS = ['N', 'E', 'S', 'W'] as const
export const BAR_HEIGHT = 40
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif'

export class CompassBar {
  readonly canvas = document.createElement('canvas')
  private width = 0
  private ratio = 1

  constructor() {
    this.canvas.className = 'ebwm-bar'
    this.canvas.setAttribute('role', 'img')
  }

  /** `width` in CSS px. */
  resize(width: number, ratio: number): void {
    if (width === this.width && ratio === this.ratio) return
    this.width = width
    this.ratio = ratio
    this.canvas.width = Math.round(width * ratio)
    this.canvas.height = Math.round(BAR_HEIGHT * ratio)
  }

  draw(plan: CityPlan, v: MapView): void {
    const g = this.canvas.getContext('2d')
    if (!g || this.width < 40) return
    const mid = this.width / 2
    const reach = mid - 14
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    g.clearRect(0, 0, this.width, BAR_HEIGHT)

    const back = g.createLinearGradient(0, 0, this.width, 0)
    back.addColorStop(0, 'rgba(12, 15, 22, 0)')
    back.addColorStop(0.2, 'rgba(12, 15, 22, 0.5)')
    back.addColorStop(0.8, 'rgba(12, 15, 22, 0.5)')
    back.addColorStop(1, 'rgba(12, 15, 22, 0)')
    g.fillStyle = back
    g.fillRect(0, 0, this.width, 23)

    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#f3e6c8'
    for (let i = 0; i < 24; i++) {
      // clockwise from the gate's side: turning right lowers the yaw
      const s = onStrip(v.camYaw, plan.warGate.yaw - i * COMPASS.tick)
      if (s.off) continue
      const x = mid + s.at * reach
      g.globalAlpha = 1 - 0.75 * s.at * s.at
      if (i % 6 === 0) {
        g.font = `700 13px ${FONT}`
        g.fillText(LETTERS[i / 6], x, 12)
      } else g.fillRect(x - 0.5, i % 3 ? 10 : 7, 1, i % 3 ? 5 : 10)
    }
    g.globalAlpha = 1

    const to = headingFor(v, plan.warGate, v.siege)
    const s = onStrip(v.camYaw, bearing(v, to))
    const x = mid + s.at * reach
    const color = to.breach ? RED : cssColor(FACTION_COLORS[plan.faction].accent)
    const beat = to.breach && !v.still ? 0.5 + 0.5 * Math.cos((v.time / MAP.every) * Math.PI * 2) : 0
    g.beginPath()
    g.arc(x, 12, 10 + beat * 1.5, 0, Math.PI * 2)
    g.fillStyle = INK
    g.fill()
    g.lineWidth = 1.5
    g.strokeStyle = color
    g.stroke()
    drawIcon(g, to.breach ? 'breach' : 'war-gate', x, 11.5, 13, to.breach ? RED : '#ffffff')
    if (s.off) {
      // on the inner side, where there is room, pointing outward
      const d = Math.sign(s.at)
      g.beginPath()
      g.moveTo(x - d * 19, 7)
      g.lineTo(x - d * 14, 12)
      g.lineTo(x - d * 19, 17)
      g.lineWidth = 2
      g.stroke()
    }

    const name = to.breach ? 'Breach' : 'War Gate'
    const text = `${name} ${Math.round(to.distance)} m`
    g.font = `600 12px ${FONT}`
    const half = g.measureText(text).width / 2 + 2
    const tx = Math.max(half, Math.min(this.width - half, x))
    g.lineWidth = 3
    g.lineJoin = 'round'
    g.strokeStyle = INK
    g.strokeText(text, tx, 32)
    g.fillStyle = to.breach ? '#ffb3a8' : '#ffffff'
    g.fillText(text, tx, 32)
    if (this.canvas.getAttribute('aria-label') !== name) this.canvas.setAttribute('aria-label', name)
  }
}

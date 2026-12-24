// The picture of a run, on one 2D canvas: the piece in the coals, on the anvil or over the trough, the hammer, sparks and
// steam from one pool, and the gauge with its needle. What stands still is painted once for each size and part; a frame
// allocates nothing.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { JUDGE, type ForgeRun, type Mark, type Phase, type PieceKind } from './rules.ts'

type Station = Exclude<Phase, 'done'>

/** Colours of hot iron, from cold to white. */
const HEAT: readonly (readonly [at: number, r: number, g: number, b: number])[] = [
  [0, 92, 98, 108], [0.22, 96, 60, 58], [0.42, 158, 38, 22], [0.62, 226, 92, 26], [0.8, 255, 186, 66], [1, 255, 246, 214],
]
const SHADES = 48
const SHADE: readonly string[] = Array.from({ length: SHADES + 1 }, (_, i) => {
  const v = i / SHADES
  const k = Math.max(1, HEAT.findIndex(([at]) => at >= v))
  const [a, ...from] = HEAT[k - 1]
  const [b, ...to] = HEAT[k]
  const t = (v - a) / (b - a)
  return `rgb(${from.map((c, j) => Math.round(c + (to[j] - c) * t)).join(',')})`
})

/** Outlines about the piece's middle, 220 by about 70. */
const WEAPONS: Readonly<Record<FactionId, string>> = {
  stone: 'M-110-7H34V-34Q36-40 44-40H100Q108-40 109-32V32Q108 40 100 40H44Q36 40 34 34V7H-110Z',
  tide: 'M-108-6H-52Q-20-46 40-42Q92-36 110 6Q74-14 34-12Q-8-8-44 24L-60 8H-108Z',
  flame: 'M-110-6H-66V-18H-56V-8Q20-22 110-30Q60 8-56 10V20H-66V8H-110Z',
  gale: 'M-110-5H-8L28-38 48-36 66-27 80-13 86 0 80 13 66 27 48 36 28 38-8 5H-110Z',
}
const GAUNTLETS = 'M-104-26Q-50-34 14-26L28-34Q74-38 104-20Q110-10 104-4L70 2 98 10Q100 22 86 26L34 30 14 26Q-50 34-104 26Q-112 0-104-26Z'
const PLATES = 'M-70-29Q-62 0-70 29M-36-31Q-28 0-36 31M-4-28Q6 0-4 28M28-33Q38-2 34 29M58-34Q66-18 60 1'

const MOST = 110
const POINTS = { heat: [0, 6], strike: [0, -23], quench: [0, -22] } as const
const TAU = Math.PI * 2

/** The gauge, CSS pixels. */
const GAUGE = { most: 460, height: 22, under: 14 } as const

export class ForgeScene {
  readonly canvas = document.createElement('canvas')
  private readonly c = this.canvas.getContext('2d')!
  private readonly rng = makeRng(41)
  private readonly backs = new Map<Station, HTMLCanvasElement>()
  private readonly glowDot = document.createElement('canvas')
  private readonly piece: Path2D
  private readonly lines: Path2D | null
  private readonly accent: string
  private readonly calm: boolean
  private w = 0
  private h = 0
  private dpr = 1
  /** pixels a unit of the picture, and where its middle is */
  private u = 1
  private cx = 0
  private cy = 0
  private station: Station = 'heat'
  private time = 0
  /** s since the last blow, and where along the piece it fell */
  private since = 9
  private blowX = 0
  private lit = 0
  private shake = 0
  // the pool: x, y, vx, vy, life, whole life, size; `kind` 0 spark, 1 steam
  private readonly p = new Float32Array(MOST * 7)
  private readonly kind = new Uint8Array(MOST)
  private at = 0

  constructor(kind: PieceKind, faction: FactionId, accent: string, calm: boolean) {
    this.piece = new Path2D(kind === 'weapon' ? WEAPONS[faction] : GAUNTLETS)
    this.lines = kind === 'weapon' ? null : new Path2D(PLATES)
    this.accent = accent
    this.calm = calm
    this.canvas.setAttribute('aria-hidden', 'true')
    this.glowDot.width = this.glowDot.height = 128
    const g = this.glowDot.getContext('2d')!
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,170,70,.9)')
    r.addColorStop(0.35, 'rgba(255,110,30,.35)')
    r.addColorStop(1, 'rgba(255,80,20,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
  }

  /** The room there is, CSS pixels. */
  resize(w: number, h: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (w === this.w && h === this.h && dpr === this.dpr) return
    this.w = w
    this.h = h
    this.dpr = dpr
    this.canvas.width = Math.max(1, Math.round(w * dpr))
    this.canvas.height = Math.max(1, Math.round(h * dpr))
    const room = Math.max(40, h - GAUGE.height - GAUGE.under * 2)
    this.u = Math.min(w / 330, room / 220, 1.9)
    this.cx = w / 2
    this.cy = room / 2 + 10 * this.u
    this.backs.clear()
  }

  /** A tap was judged, or its moment let slip. */
  struck(part: Phase, m: Mark, value: number): void {
    if (part === 'strike') {
      this.since = 0
      this.blowX = (value - 0.5) * 200
      if (m !== 'miss') {
        this.lit = 1
        this.shake = this.calm ? 0 : m === 'perfect' ? 3 : 1.5
      }
      this.burst(0, m === 'perfect' ? 34 : m === 'good' ? 22 : 8, this.blowX, -20)
    } else this.burst(part === 'quench' ? 1 : 0, m === 'miss' ? 10 : 24, 0, part === 'quench' ? 34 : 10)
  }

  private burst(kind: 0 | 1, n: number, x: number, y: number): void {
    if (this.calm) n = Math.ceil(n / 3)
    for (let i = 0; i < n; i++) this.one(kind, x, y)
  }

  private one(kind: 0 | 1, x: number, y: number): void {
    const { p, rng } = this
    const i = this.at
    this.at = (i + 1) % MOST
    const o = i * 7
    this.kind[i] = kind
    const spread = kind ? 90 : 12
    p[o] = x + (rng() - 0.5) * spread
    p[o + 1] = y
    p[o + 2] = (rng() - 0.5) * (kind ? 26 : 420)
    p[o + 3] = kind ? -34 - rng() * 46 : -60 - rng() * 230
    p[o + 4] = p[o + 5] = kind ? 0.8 + rng() * 0.8 : 0.25 + rng() * 0.45
    p[o + 6] = kind ? 9 + rng() * 13 : 1.2 + rng() * 1.6
  }

  draw(run: ForgeRun, dt: number): void {
    const { c, u } = this
    if (this.w < 2 || this.h < 2) return
    if (!run.over) this.station = run.phase as Station
    this.time += dt
    this.since += dt
    this.lit = Math.max(0, this.lit - dt * 4)
    this.shake = Math.max(0, this.shake - dt * 14)
    // the steel hisses for as long as it is hot in the water
    if (this.station === 'quench' && run.rest <= 0 && !run.over && !this.calm && this.rng() < dt * 40 * run.glow) this.one(1, 0, 34)

    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
    c.drawImage(this.back(this.station), 0, 0, this.w, this.h)
    const bump = this.shake > 0 ? Math.sin(this.time * 90) * this.shake : 0
    const scale = this.dpr * u
    c.setTransform(scale, 0, 0, scale, this.dpr * this.cx, this.dpr * (this.cy + bump))
    if (this.station === 'heat') this.coals(run.value)
    this.drawPiece(run)
    if (this.station === 'quench') this.water()
    if (this.station === 'strike') this.hammer(run)
    this.particles(dt)
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.gauge(run)
  }

  private shine(x: number, y: number, r: number, alpha: number): void {
    const { c } = this
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = Math.min(1, alpha)
    c.drawImage(this.glowDot, x - r, y - r, r * 2, r * 2)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }

  private coals(heat: number): void {
    const flicker = this.calm ? 0 : Math.sin(this.time * 7) * 0.05 + Math.sin(this.time * 17.3) * 0.04
    this.shine(0, 34, 150, 0.45 + heat * 0.5 + flicker)
  }

  private drawPiece(run: ForgeRun): void {
    const { c } = this
    const [x, y] = POINTS[this.station]
    // (into the water it goes from above)
    const dip = this.station === 'quench' ? 44 * Math.min(1, (1 - run.value) * 5) : 0
    const heat = Math.min(1, run.glow)
    c.translate(x, y + dip)
    if (heat > 0.3) this.shine(0, 0, 150, (heat - 0.3) * 0.75 + this.lit * 0.25)
    c.fillStyle = SHADE[Math.round(heat * SHADES)]
    c.fill(this.piece)
    c.lineWidth = 2
    c.strokeStyle = heat > 0.55 ? 'rgba(255,240,200,.55)' : 'rgba(20,16,14,.65)'
    c.stroke(this.piece)
    if (this.lines) c.stroke(this.lines)
    c.translate(-x, -y - dip)
  }

  private water(): void {
    const { c } = this
    c.fillStyle = 'rgba(46,92,112,.72)'
    c.fillRect(-138, 40, 276, 44)
    c.fillStyle = 'rgba(190,226,236,.5)'
    for (let i = 0; i < 5; i++) c.fillRect(-120 + i * 52 + (this.calm ? 0 : Math.sin(this.time * 2 + i) * 7), 44 + (i % 2) * 8, 30, 2)
  }

  private hammer(run: ForgeRun): void {
    const { c } = this
    // over the needle's place while it waits; down in no time, and slowly up again
    const down = this.since < 0.05 ? this.since / 0.05 : Math.max(0, 1 - (this.since - 0.05) / 0.28)
    const x = down > 0 ? this.blowX : (run.value - 0.5) * 200
    c.translate(x, -84 + down * 44)
    c.rotate(-0.16 + down * 0.16)
    c.fillStyle = '#6b4a2c'
    c.fillRect(-4, -66, 8, 56)
    c.fillStyle = '#8d939c'
    c.fillRect(-24, -16, 48, 26)
    c.fillStyle = '#c9ced4'
    c.fillRect(-24, 5, 48, 5)
    c.fillStyle = this.accent
    c.fillRect(-6, -18, 12, 4)
    c.rotate(0.16 - down * 0.16)
    c.translate(-x, 84 - down * 44)
  }

  private particles(dt: number): void {
    const { c, p } = this
    for (let i = 0; i < MOST; i++) {
      const o = i * 7
      if (p[o + 4] <= 0) continue
      p[o + 4] -= dt
      if (p[o + 4] <= 0) continue
      const steam = this.kind[i] === 1
      p[o] += p[o + 2] * dt
      p[o + 1] += p[o + 3] * dt
      if (!steam) p[o + 3] += 620 * dt
      const left = p[o + 4] / p[o + 5]
      c.globalAlpha = steam ? left * 0.22 : left
      if (steam) {
        c.fillStyle = '#e6edf0'
        c.beginPath()
        c.arc(p[o], p[o + 1], p[o + 6] * (1.8 - left), 0, TAU)
        c.fill()
      } else {
        c.strokeStyle = left > 0.5 ? '#ffe9b0' : '#ff9a3c'
        c.lineWidth = p[o + 6]
        c.beginPath()
        c.moveTo(p[o], p[o + 1])
        c.lineTo(p[o] - p[o + 2] * 0.025, p[o + 1] - p[o + 3] * 0.025)
        c.stroke()
      }
    }
    c.globalAlpha = 1
  }

  private gauge(run: ForgeRun): void {
    const { c } = this
    const w = Math.min(GAUGE.most, this.w - 32)
    const x = (this.w - w) / 2
    const y = this.h - GAUGE.height - GAUGE.under
    const { height: h } = GAUGE
    c.fillStyle = 'rgba(10,8,7,.85)'
    c.fillRect(x - 3, y - 3, w + 6, h + 6)
    c.strokeStyle = 'rgba(243,230,200,.45)'
    c.lineWidth = 1
    c.strokeRect(x - 3.5, y - 3.5, w + 7, h + 7)
    if (run.over) return
    const { at, half } = run.band
    c.fillStyle = '#8a6a26'
    c.fillRect(x + (at - half) * w, y, 2 * half * w, h)
    c.fillStyle = '#ffd97a'
    c.fillRect(x + (at - half * JUDGE.perfect) * w, y, 2 * half * JUDGE.perfect * w, h)
    const n = x + run.value * w
    c.fillStyle = '#fff'
    c.fillRect(n - 2, y - 7, 4, h + 14)
    c.fillStyle = '#14110e'
    c.fillRect(n - 0.5, y - 5, 1, h + 10)
  }

  /** What stands still behind one part of the work. */
  private back(s: Station): HTMLCanvasElement {
    const had = this.backs.get(s)
    if (had) return had
    const b = document.createElement('canvas')
    b.width = this.canvas.width
    b.height = this.canvas.height
    const c = b.getContext('2d')!
    const { u, dpr } = this
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    const wall = c.createRadialGradient(this.cx, this.cy, 10, this.cx, this.cy, Math.max(this.w, this.h) * 0.7)
    wall.addColorStop(0, s === 'quench' ? '#24343a' : '#3a2417')
    wall.addColorStop(1, '#14110e')
    c.fillStyle = wall
    c.fillRect(0, 0, this.w, this.h)
    c.setTransform(dpr * u, 0, 0, dpr * u, dpr * this.cx, dpr * this.cy)
    const rng = makeRng(s === 'heat' ? 3 : 5)
    if (s === 'heat') {
      c.fillStyle = '#2a211c'
      c.fillRect(-150, 22, 300, 66)
      for (let i = 0; i < 130; i++) {
        const r = 7 + rng() * 9
        c.fillStyle = ['#1b1411', '#3a1a10', '#7a2a12', '#b8441a'][Math.floor(rng() * 4)]
        c.beginPath()
        c.ellipse(-138 + rng() * 276, 24 + rng() * 44, r, r * 0.7, rng() * 3, 0, TAU)
        c.fill()
      }
      c.fillStyle = '#4a3f38'
      for (let i = 0; i < 6; i++) c.fillRect(-153 + i * 51, 70, 48, 20)
    } else if (s === 'strike') {
      c.fillStyle = '#4d2f1b'
      c.fillRect(-44, 70, 88, 34)
      const iron = c.createLinearGradient(0, 14, 0, 72)
      iron.addColorStop(0, '#8b929b')
      iron.addColorStop(0.2, '#50565e')
      iron.addColorStop(1, '#2b2f34')
      c.fillStyle = iron
      c.fill(new Path2D('M-128 16H96V22Q140 24 150 18Q138 46 70 46Q40 48 44 58L60 74H-60L-44 58Q-40 48-70 46Q-112 44-128 16Z'))
    } else {
      c.fillStyle = '#1d2a30'
      c.fillRect(-140, 28, 280, 60)
      c.fillStyle = '#5b3d25'
      c.fillRect(-150, 20, 12, 78)
      c.fillRect(138, 20, 12, 78)
      c.fillRect(-150, 84, 300, 14)
    }
    this.backs.set(s, b)
    return b
  }
}

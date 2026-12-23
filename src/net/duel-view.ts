// Online 1v1: a plain picture of the duel, drawn from the server's snapshots on a 2D canvas: the ring from above and
// behind, both fighters, everything they have thrown or raised, and what just landed. It stands on its own on purpose:
// it needs nothing of the 3D game, and a 3D picture can take its place by reading the same `DuelView`.

import { COMBO_LAST, isKick } from '../game/combo.ts'
import type { ElementId } from '../game/elements.ts'
import { kitFor } from '../game/bending-moves.ts'
import { FIGHT } from '../game/bending-fight.ts'
import { SIM } from '../game/bending-sim.ts'
import type { NetElement, Seat, ThingSnap } from './protocol.ts'
import type { DuelView } from './interpolate.ts'

export const EL_COLOR: Record<NetElement, string> = { earth: '#b5894e', fire: '#f0703a', water: '#4aa3e0', air: '#cfe3dc' }
const LAID = 0.62 // how much the ground is laid back
const ICE = '#bfe9fb'

interface Pop {
  x: number
  z: number
  y: number
  text: string
  color: string
  t: number
}
interface Ring {
  x: number
  z: number
  r: number
  color: string
  t: number
}

/** a punch or a kick with its element behind it, flat */
interface Blow {
  by: Seat
  n: number
  el: ElementId
  t: number
}
const BLOW_COLOR: Record<ElementId, readonly [string, string]> = {
  earth: ['#b08a5c', '#e9d3ac'], water: ['#3aa7e6', '#e6fbff'], fire: ['#ff6a1c', '#ffe49a'], air: ['#a9dcd2', '#ffffff'],
}

/** World directions of the screen: `up` is where the player's foe starts. */
export function viewAxes(seat: Seat): { up: { x: number; z: number }; right: { x: number; z: number } } {
  const s = seat === 0 ? 1 : -1
  return { up: { x: s, z: 0 }, right: { x: 0, z: s } }
}

export class DuelCanvas {
  private readonly g: CanvasRenderingContext2D
  private readonly canvas: HTMLCanvasElement
  private cx = 0
  private cz = 0
  private scale = 0
  private pops: Pop[] = []
  private rings: Ring[] = []
  private blows: Blow[] = []
  private w = 0
  private h = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')!
  }

  clear(): void {
    this.pops = []
    this.rings = []
    this.blows = []
    this.scale = 0
  }

  draw(v: DuelView, seat: Seat, els: readonly [NetElement, NetElement], dt: number): void {
    const { g } = this
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    this.w = this.canvas.clientWidth
    this.h = this.canvas.clientHeight
    if (this.canvas.width !== Math.round(this.w * ratio) || this.canvas.height !== Math.round(this.h * ratio)) {
      this.canvas.width = Math.round(this.w * ratio)
      this.canvas.height = Math.round(this.h * ratio)
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.follow(v, seat, dt)
    this.note(v, seat, els)

    g.fillStyle = '#1b2119'
    g.fillRect(0, 0, this.w, this.h)
    this.ground(seat)
    for (const r of this.rings) {
      r.t += dt
      const u = Math.min(1, r.t / 0.45)
      g.globalAlpha = 1 - u
      g.strokeStyle = r.color
      g.lineWidth = 3
      this.disc(r.x, r.z, r.r * (0.3 + 0.7 * u), seat)
      g.stroke()
    }
    this.rings = this.rings.filter((r) => r.t < 0.45)
    g.globalAlpha = 1

    // from the back to the front
    const { up } = viewAxes(seat)
    const depth = (o: { x: number; z: number }): number => o.x * up.x + o.z * up.z
    const all: { d: number; draw: () => void }[] = v.th.map((t) => ({ d: depth(t), draw: () => this.thing(t, seat) }))
    for (const i of [0, 1] as const) all.push({ d: depth(v.f[i]), draw: () => this.fighter(v, i, seat, els[i]) })
    all.sort((a, b) => b.d - a.d)
    for (const o of all) o.draw()
    this.strikes(v, seat, dt)

    g.textAlign = 'center'
    for (const p of this.pops) {
      p.t += dt
      const at = this.at(p.x, p.z, p.y + p.t * 1.4, seat)
      g.globalAlpha = Math.max(0, 1 - p.t / 0.9)
      g.font = '700 17px system-ui, sans-serif'
      g.fillStyle = p.color
      g.fillText(p.text, at.x, at.y)
    }
    this.pops = this.pops.filter((p) => p.t < 0.9)
    g.globalAlpha = 1
  }

  /** Both in the picture, with room for the buttons below. */
  private follow(v: DuelView, seat: Seat, dt: number): void {
    const [a, b] = v.f
    const { up, right } = viewAxes(seat)
    const dx = Math.abs((a.x - b.x) * right.x + (a.z - b.z) * right.z)
    const dz = Math.abs((a.x - b.x) * up.x + (a.z - b.z) * up.z)
    const want = Math.max(11, Math.min(52, (this.w * 0.62) / (dx + 6), (this.h * 0.55) / (dz * LAID + 4)))
    const k = this.scale ? 1 - Math.exp(-4 * dt) : 1
    this.scale += (want - this.scale) * k
    this.cx += ((a.x + b.x) / 2 - this.cx) * k
    this.cz += ((a.z + b.z) / 2 - this.cz) * k
  }

  private at(x: number, z: number, y: number, seat: Seat): { x: number; y: number } {
    const { up, right } = viewAxes(seat)
    const dx = x - this.cx
    const dz = z - this.cz
    return {
      x: this.w / 2 + (dx * right.x + dz * right.z) * this.scale,
      y: this.h * 0.5 - (dx * up.x + dz * up.z) * this.scale * LAID - y * this.scale * 0.8,
    }
  }

  private disc(x: number, z: number, r: number, seat: Seat, y = 0): void {
    const c = this.at(x, z, y, seat)
    this.g.beginPath()
    this.g.ellipse(c.x, c.y, r * this.scale, r * this.scale * LAID, 0, 0, Math.PI * 2)
  }

  private ground(seat: Seat): void {
    const { g } = this
    g.fillStyle = '#3f5231'
    this.disc(0, 0, SIM.ring + 0.6, seat)
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#d9c48f'
    g.stroke()
    g.lineWidth = 1
    g.strokeStyle = 'rgba(255,244,210,.13)'
    for (const r of [FIGHT.start, FIGHT.start * 2]) {
      this.disc(0, 0, r, seat)
      g.stroke()
    }
    for (let a = 0; a < 8; a++) {
      const c = Math.cos((a * Math.PI) / 4)
      const s = Math.sin((a * Math.PI) / 4)
      const p = this.at(c * 2, s * 2, 0, seat)
      const q = this.at(c * SIM.ring, s * SIM.ring, 0, seat)
      g.beginPath()
      g.moveTo(p.x, p.y)
      g.lineTo(q.x, q.y)
      g.stroke()
    }
  }

  private fighter(v: DuelView, i: Seat, seat: Seat, el: NetElement): void {
    const { g } = this
    const f = v.f[i]
    const s = this.scale
    g.fillStyle = 'rgba(0,0,0,.35)'
    this.disc(f.x, f.z, 0.55, seat)
    g.fill()
    // whose is whose: a ring under each, and which way they face
    g.lineWidth = 2.5
    g.strokeStyle = i === seat ? '#ffe9a8' : '#ff7b6b'
    this.disc(f.x, f.z, 0.75, seat)
    g.stroke()
    const nose = this.at(f.x + Math.sin(f.yaw) * 1.25, f.z + Math.cos(f.yaw) * 1.25, 0, seat)
    const foot = this.at(f.x, f.z, 0, seat)
    g.beginPath()
    g.moveTo(foot.x, foot.y)
    g.lineTo(nose.x, nose.y)
    g.stroke()

    const base = this.at(f.x, f.z, f.y, seat)
    const tall = 1.5 * s
    const wide = 0.42 * s
    const down = f.hp <= 0
    g.save()
    g.translate(base.x, base.y)
    if (down) g.rotate(Math.PI / 2)
    else if (f.stun > 0) g.rotate(0.18)
    g.fillStyle = EL_COLOR[el]
    g.strokeStyle = '#17130d'
    g.lineWidth = 2
    g.beginPath()
    g.roundRect(-wide, -tall * 0.74, wide * 2, tall * 0.74, wide * 0.7)
    g.fill()
    g.stroke()
    g.fillStyle = '#e8c9a4'
    g.beginPath()
    g.arc(0, -tall * 0.88, wide * 0.62, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    if (f.ice > 0) {
      g.fillStyle = 'rgba(191,233,251,.6)'
      g.fillRect(-wide * 1.5, -tall * 1.1, wide * 3, tall * 1.15)
      g.strokeRect(-wide * 1.5, -tall * 1.1, wide * 3, tall * 1.15)
    }
    g.restore()
    if (f.g) {
      // Block: an arc in front of them
      g.strokeStyle = EL_COLOR[el]
      g.lineWidth = 5
      g.beginPath()
      for (let a = -6; a <= 6; a++) {
        const yaw = f.yaw + (a / 6) * 1.15
        const p = this.at(f.x + Math.sin(yaw) * 1.05, f.z + Math.cos(yaw) * 1.05, f.y + 0.8, seat)
        if (a === -6) g.moveTo(p.x, p.y)
        else g.lineTo(p.x, p.y)
      }
      g.stroke()
    }
  }

  private thing(t: ThingSnap, seat: Seat): void {
    const { g } = this
    const icy = t.k === 'icewall' || t.k === 'iceline' || t.k === 'prison'
    const color = icy ? ICE : EL_COLOR[t.el]
    g.globalAlpha = t.ph === 'end' ? 0.3 : t.ph === 'rise' ? 0.7 : 0.95
    g.fillStyle = color
    g.strokeStyle = 'rgba(20,16,10,.7)'
    g.lineWidth = 1.5
    if (t.k === 'jet' || t.k === 'whip' || t.k === 'stream') {
      const a = this.at(t.x, t.z, Math.max(0.9, t.y), seat)
      const b = this.at(t.x + Math.sin(t.yaw) * t.len, t.z + Math.cos(t.yaw) * t.len, Math.max(0.7, t.y), seat)
      g.strokeStyle = color
      g.lineCap = 'round'
      g.lineWidth = Math.max(4, Math.max(t.r, 0.18) * 2 * this.scale)
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.lineTo(b.x, b.y)
      g.stroke()
    } else if (t.k === 'iceline') {
      for (let d = 0.4; d <= t.len; d += 0.9) this.box(t.x + Math.sin(t.yaw) * d, t.z + Math.cos(t.yaw) * d, t.yaw + 0.7, 0.2, 0.2, 0, t.high, seat)
    } else if (t.r > 0 && t.half <= t.r) {
      const c = this.at(t.x, t.z, Math.max(t.y, t.r * 0.5), seat)
      g.beginPath()
      g.arc(c.x, c.y, Math.max(3, t.r * this.scale), 0, Math.PI * 2)
      g.fill()
      g.stroke()
    } else if (t.k === 'whirl' || t.k === 'twister' || t.k === 'spout') {
      for (let n = 0; n < 4; n++) {
        this.disc(t.x, t.z, Math.max(0.4, t.half) * (0.6 + n * 0.14), seat, (Math.max(t.high, 1.2) * n) / 4)
        g.strokeStyle = color
        g.lineWidth = 4
        g.stroke()
      }
    } else this.box(t.x, t.z, t.yaw, Math.max(0.15, t.half), Math.max(0.12, t.deep), Math.max(0, t.k === 'slab' ? t.y - t.high / 2 : 0), Math.max(0.2, t.high * (t.ph === 'end' ? 0.4 : 1)), seat)
    g.globalAlpha = 1
  }

  /** A block standing on the ground: its near side and its top. */
  private box(x: number, z: number, yaw: number, half: number, deep: number, low: number, high: number, seat: Seat): void {
    const { g } = this
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const corner = (a: number, d: number, y: number): { x: number; y: number } => this.at(x + fz * a + fx * d, z - fx * a + fz * d, y, seat)
    const shape = (p: { x: number; y: number }[]): void => {
      g.beginPath()
      p.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))
      g.closePath()
      g.fill()
      g.stroke()
    }
    const ring = [[-half, -deep], [half, -deep], [half, deep], [-half, deep]] as const
    // (sides from the far one to the near one)
    ring
      .map((c, i) => [c, ring[(i + 1) % 4]] as const)
      .map(([a, b]) => [corner(a[0], a[1], low), corner(b[0], b[1], low), corner(b[0], b[1], low + high), corner(a[0], a[1], low + high)])
      .sort((a, b) => a[0].y + a[1].y - (b[0].y + b[1].y))
      .forEach(shape)
    shape(ring.map((c) => corner(c[0], c[1], low + high)))
  }

  /** Every punch and kick: a sweep of its element out in front of the fighter, chips, drops, sparks or streaks flying off it. */
  private strikes(v: DuelView, seat: Seat, dt: number): void {
    const g = this.g
    for (const b of this.blows) {
      b.t += dt
      const f = v.f[b.by]
      const u = Math.min(1, b.t / 0.26)
      const kick = isKick(b.el, b.n)
      const last = b.n >= COMBO_LAST
      const r = (kick ? 1.35 : 1.05) * (last ? 1.4 : 1) * (0.75 + 0.35 * u)
      const half = last ? 1.5 : kick ? 1.15 : 0.7
      const way = b.n % 2 ? -1 : 1
      const [body, core] = BLOW_COLOR[b.el]
      // (it sweeps across, the way it turns from blow to blow)
      const from = -half * way
      const to = from + 2 * half * way * Math.min(1, u * 2.2)
      const line = (rad: number, width: number, color: string, y: number): void => {
        g.beginPath()
        for (let i = 0; i <= 12; i++) {
          const a = f.yaw + from + ((to - from) * i) / 12
          const p = this.at(f.x + Math.sin(a) * rad, f.z + Math.cos(a) * rad, f.y + y, seat)
          if (i) g.lineTo(p.x, p.y)
          else g.moveTo(p.x, p.y)
        }
        g.strokeStyle = color
        g.lineWidth = Math.max(1, width * this.scale * (1 - u * 0.6))
        g.stroke()
      }
      g.lineCap = 'round'
      g.globalAlpha = (1 - u) * 0.85
      const y = kick ? 0.8 : 1.2
      line(r, 0.24, body, y)
      line(r + 0.06, 0.08, core, y)
      if (b.el === 'air') line(r * 1.25, 0.05, core, y)
      for (let i = 0; i < (last ? 9 : 6); i++) {
        const a = f.yaw + ((i * 2.4) % 2 - 1) * half
        const d = r + u * (0.5 + (i % 3) * 0.3)
        const p = this.at(f.x + Math.sin(a) * d, f.z + Math.cos(a) * d, f.y + y + u * (0.5 - u) * (i % 2 ? 2 : 1), seat)
        const s = Math.max(1.5, this.scale * (b.el === 'earth' ? 0.09 : 0.06))
        g.fillStyle = i % 2 ? body : core
        if (b.el === 'earth') g.fillRect(p.x - s, p.y - s, s * 2, s * 2)
        else {
          g.beginPath()
          g.arc(p.x, p.y, s, 0, 7)
          g.fill()
        }
      }
    }
    g.globalAlpha = 1
    this.blows = this.blows.filter((b) => b.t < 0.26)
  }

  /** What just happened, as numbers and rings. */
  private note(v: DuelView, seat: Seat, els: readonly [NetElement, NetElement]): void {
    for (const e of v.ev) {
      if (e.k === 'hit') {
        const text = e.guard === 'parry' ? 'Parry!' : e.guard === 'block' ? `Block ${Math.round(e.dmg)}` : e.froze ? 'Frozen!' : String(Math.max(1, Math.round(e.dmg)))
        this.pops.push({ x: e.x, z: e.z, y: e.y + 0.6, text, color: e.guard ? '#dfe8ff' : e.to === seat ? '#ff8d7a' : '#ffe9a8', t: 0 })
        this.rings.push({ x: e.x, z: e.z, r: 1, color: e.guard ? '#dfe8ff' : '#fff2c4', t: 0 })
      } else if (e.k === 'punch') {
        const el = kitFor(els[e.by])
        this.blows.push({ by: e.by, n: e.n, el, t: 0 })
        // the finisher runs out over the ground
        if (e.n >= COMBO_LAST) this.rings.push({ x: v.f[e.by].x, z: v.f[e.by].z, r: 2.4, color: BLOW_COLOR[el][1], t: 0 })
      } else if (e.k === 'pound') this.rings.push({ x: v.f[e.by].x, z: v.f[e.by].z, r: 5.2, color: '#ffd9a0', t: 0 })
      else if (e.k === 'boost') this.rings.push({ x: v.f[e.by].x, z: v.f[e.by].z, r: 0.9, color: '#d8c8a0', t: 0 })
      else if (e.k === 'flip') this.rings.push({ x: v.f[e.by].x, z: v.f[e.by].z, r: 1.3, color: '#ffffff', t: 0 })
    }
    if (this.pops.length > 30) this.pops.splice(0, this.pops.length - 30)
  }
}

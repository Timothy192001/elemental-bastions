// Names over heads: the faction's badge, the name, and a mark for the owner of the base (`ebvp-` CSS). Plates are kept
// and used again; the page is only touched where something changed.
import type * as THREE from 'three'
import { FACTION_COLORS, FACTION_NAMES, clamp, type FactionId } from '../../core/index.ts'
import type { Visitor } from './client.ts'

export const PLATES = {
  /** over the feet (m) */
  height: 2.15,
  /** fading from here, gone there (m) */
  near: 20,
  far: 32,
  /** size close by and far off */
  big: 1,
  small: 0.72,
} as const

/** One mark a faction, 16 x 16: told apart by shape as well as by colour. */
export const FACTION_BADGES: Readonly<Record<FactionId, string>> = {
  stone: '<path d="M8 1.8 13.6 5v6L8 14.2 2.4 11V5Z"/><path d="M2.4 5 8 8.2 13.6 5M8 8.2v6"/>',
  tide: '<path d="M1.8 6.2c2-2.6 4.1-2.6 6.2 0s4.2 2.6 6.2 0M1.8 11c2-2.6 4.1-2.6 6.2 0s4.2 2.6 6.2 0"/>',
  flame: '<path d="M8.4 1.6c.4 3 4.4 4.6 4.4 8.3A4.6 4.6 0 0 1 8 14.4a4.6 4.6 0 0 1-4.8-4.5c0-2 1.2-3.2 2-4.6.5 1 .9 1.5 1.6 1.8.6-1.8.9-3.5 1.6-5.5Z"/>',
  gale: '<path d="M1.8 6h8.3a2.2 2.2 0 1 0-2.2-2.2M1.8 9h10.4a2.2 2.2 0 1 1-2.2 2.2M1.8 12h4.4"/>',
}

/** The badge as markup, for lists and menus too. */
export function factionBadge(f: FactionId, px = 16): string {
  const c = `#${FACTION_COLORS[f].accent.toString(16).padStart(6, '0')}`
  return `<svg width="${px}" height="${px}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${FACTION_NAMES[f]}">${FACTION_BADGES[f]}</svg>`
}

export interface PlateSpot {
  x: number
  y: number
  scale: number
  /** 0 = not to be seen */
  alpha: number
  /** ahead of the camera (m) */
  far: number
}

/** Where on a page of `w` x `h` a point in the world is, and how a plate there looks. Matrices as three.js keeps them. */
export function plateSpot(view: ArrayLike<number>, proj: ArrayLike<number>, x: number, y: number, z: number, w: number, h: number, out: PlateSpot): PlateSpot {
  const vx = view[0] * x + view[4] * y + view[8] * z + view[12]
  const vy = view[1] * x + view[5] * y + view[9] * z + view[13]
  const vz = view[2] * x + view[6] * y + view[10] * z + view[14]
  const far = (out.far = -vz)
  out.alpha = far < 0.6 ? 0 : clamp((PLATES.far - far) / (PLATES.far - PLATES.near), 0, 1)
  out.scale = PLATES.big + (PLATES.small - PLATES.big) * clamp((far - 6) / (PLATES.near - 6), 0, 1)
  if (out.alpha === 0) return out
  const nx = (proj[0] * vx + proj[8] * vz) / far
  const ny = (proj[5] * vy + proj[9] * vz) / far
  if (Math.abs(nx) > 1.15 || Math.abs(ny) > 1.15) out.alpha = 0
  out.x = (nx * 0.5 + 0.5) * w
  out.y = (0.5 - ny * 0.5) * h
  return out
}

const CSS = `
.ebvp-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict}
.ebvp-plate{position:absolute;left:0;top:0;display:flex;align-items:center;gap:5px;padding:3px 9px 3px 6px;border-radius:12px;
  background:rgba(12,14,20,.8);color:#f6f1e4;font:600 13px/1.25 system-ui,sans-serif;white-space:nowrap;will-change:transform;
  transform-origin:50% 100%;user-select:none;-webkit-user-select:none}
.ebvp-plate[hidden]{display:none}
.ebvp-plate svg{flex:none;display:block}
.ebvp-host{margin-left:2px;padding:0 5px;border-radius:6px;background:#e7c26a;color:#231a08;font-size:10px;line-height:15px}
`

interface Plate {
  el: HTMLElement
  visitor: Visitor | null
  used: boolean
  x: number
  y: number
  scale: number
  alpha: number
  /** nearer plates lie on top */
  over: number
}

export class Nameplates {
  private readonly layer: HTMLElement
  private readonly style: HTMLStyleElement
  private readonly plates: Plate[] = []
  private readonly spot: PlateSpot = { x: 0, y: 0, scale: 1, alpha: 0, far: 0 }

  /** The parent covers the canvas and is positioned. */
  constructor(parent: HTMLElement) {
    this.style = document.createElement('style')
    this.style.textContent = CSS
    document.head.append(this.style)
    this.layer = document.createElement('div')
    this.layer.className = 'ebvp-layer'
    parent.append(this.layer)
  }

  /** Once a frame, when the camera stands where it will be drawn from. `w`, `h`: the canvas on the page (CSS pixels). */
  update(visitors: readonly Visitor[], camera: THREE.Camera, w: number, h: number, groundAt?: (x: number, z: number) => number): void {
    camera.updateMatrixWorld()
    const view = camera.matrixWorldInverse.elements
    const proj = camera.projectionMatrix.elements
    for (const p of this.plates) p.used = false
    for (const v of visitors) {
      const s = plateSpot(view, proj, v.x, (groundAt?.(v.x, v.z) ?? 0) + PLATES.height, v.z, w, h, this.spot)
      this.put(this.plateOf(v), s)
    }
    for (const p of this.plates) {
      if (p.used || !p.visitor) continue
      p.visitor = null
      this.fade(p, 0)
    }
  }

  dispose(): void {
    this.layer.remove()
    this.style.remove()
    this.plates.length = 0
  }

  private plateOf(v: Visitor): Plate {
    let free: Plate | null = null
    for (const p of this.plates) {
      if (p.visitor === v) return p
      if (!p.visitor && !free) free = p
    }
    if (!free) {
      const el = document.createElement('div')
      el.className = 'ebvp-plate'
      el.hidden = true
      this.layer.append(el)
      free = { el, visitor: null, used: false, x: NaN, y: NaN, scale: NaN, alpha: 0, over: -1 }
      this.plates.push(free)
    }
    free.visitor = v
    free.el.innerHTML = factionBadge(v.faction)
    const name = document.createElement('span')
    name.textContent = v.name
    free.el.append(name)
    if (v.host) {
      const host = document.createElement('span')
      host.className = 'ebvp-host'
      host.textContent = 'HOST'
      free.el.append(host)
    }
    return free
  }

  private put(p: Plate, s: PlateSpot): void {
    p.used = true
    this.fade(p, Math.round(s.alpha * 20) / 20)
    if (p.alpha === 0) return
    const over = Math.max(0, Math.round((PLATES.far - s.far) * 2))
    if (over !== p.over) p.el.style.zIndex = String((p.over = over))
    const x = Math.round(s.x * 2) / 2
    const y = Math.round(s.y * 2) / 2
    const k = Math.round(s.scale * 100) / 100
    if (x === p.x && y === p.y && k === p.scale) return
    p.x = x
    p.y = y
    p.scale = k
    p.el.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-100%) scale(${k})`
  }

  private fade(p: Plate, alpha: number): void {
    if (alpha === p.alpha) return
    if ((alpha === 0) !== (p.alpha === 0)) p.el.hidden = alpha === 0
    p.alpha = alpha
    p.el.style.opacity = String(alpha)
  }
}

export type ElementId = 'fire' | 'water' | 'earth' | 'air'

export interface MapUnit {
  id: number
  faction: ElementId
  x: number
  z: number
  alive: boolean
  isPlayer?: boolean
}

export interface MapStructure {
  id: number
  faction: ElementId
  kind: 'wall' | 'tower' | 'core' | 'gate' | 'breach'
  x: number
  z: number
  alive: boolean
}

export interface MinimapOptions {
  colors?: Partial<Record<ElementId, string>>
  playerFaction: ElementId
  range?: number
  size?: number
  rotateWithCamera?: boolean
}

export function worldToRadar(
  px: number,
  pz: number,
  yaw: number,
  x: number,
  z: number,
  range: number,
  radiusPx: number,
  rotate: boolean,
): { sx: number; sy: number; clamped: boolean } {
  const dx = x - px
  const dz = z - pz
  let sx: number
  let sy: number
  if (rotate) {
    const sinYaw = Math.sin(yaw)
    const cosYaw = Math.cos(yaw)
    // Game camera looks along (sin yaw, cos yaw); screen-right is (-cos yaw, sin yaw).
    sx = dz * sinYaw - dx * cosYaw
    sy = -(dx * sinYaw + dz * cosYaw)
  } else {
    // North-up (+Z up): screen-right is -X, matching the 3D view at yaw 0.
    sx = -dx
    sy = -dz
  }
  const safeRange = Number.isFinite(range) && range > 0 ? range : 1
  sx = (sx / safeRange) * radiusPx
  sy = (sy / safeRange) * radiusPx
  const distance = Math.hypot(sx, sy)
  const clamped = distance > radiusPx
  if (clamped && distance > 0) {
    const scale = radiusPx / distance
    sx *= scale
    sy *= scale
  }
  return { sx, sy, clamped }
}

/** A circle and a path in the world (m), for the radar's water layer. */
export interface Circle2 {
  x: number
  z: number
  r: number
}
export interface Path2 {
  x1: number
  z1: number
  x2: number
  z2: number
  w: number
}

function defaultRadarSize(): number {
  if (window.innerHeight <= 500) return 92
  return window.innerWidth < 420 ? 108 : 132
}

let sharedStyle: HTMLStyleElement | undefined
let minimapCount = 0

function acquireStyle(): void {
  if (sharedStyle?.isConnected) {
    minimapCount += 1
    return
  }
  const existing = document.getElementById('ebm-minimap-css')
  if (existing instanceof HTMLStyleElement) {
    sharedStyle = existing
    minimapCount += 1
    return
  }
  const style = document.createElement('style')
  style.id = 'ebm-minimap-css'
  style.textContent = `
    .ebm-minimap {
      position: fixed;
      top: calc(env(safe-area-inset-top) + 10px);
      right: calc(env(safe-area-inset-right) + 10px);
      z-index: 30;
      display: block;
      pointer-events: none;
    }
  `
  document.head.append(style)
  sharedStyle = style
  minimapCount = 1
}

function releaseStyle(): void {
  minimapCount = Math.max(0, minimapCount - 1)
  if (minimapCount !== 0) return
  sharedStyle?.remove()
  sharedStyle = undefined
}

export class Minimap {
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private colors: Record<ElementId, string>
  private readonly playerFaction: ElementId
  /** Allied bastions (team modes): drawn like the player's own soldiers. */
  private allies = new Set<ElementId>()
  private readonly rotateWithCamera: boolean
  private readonly onResize: () => void

  private range: number
  private size: number
  private visible = true
  private disposed = false
  private lastDrawTime = -Infinity

  private readonly pingX = new Float64Array(6)
  private readonly pingZ = new Float64Array(6)
  private readonly pingStartedAt = new Float64Array(6)
  private readonly pingColors: string[] = ['', '', '', '', '', '']
  private pingCount = 0

  private projectedX = 0
  private projectedY = 0
  private projectedClamped = false

  /** Bastions on the player's side (empty in a free-for-all). */
  /** New team colours (the colour-blind setting); redraws at the next update. */
  setColors(colors: Record<ElementId, string>): void {
    this.colors = { ...colors }
    this.lastDrawTime = -Infinity
  }

  setAllies(factions: readonly ElementId[]): void {
    this.allies = new Set(factions)
  }

  constructor(parent: HTMLElement, opts: MinimapOptions) {
    acquireStyle()
    this.playerFaction = opts.playerFaction
    this.rotateWithCamera = opts.rotateWithCamera ?? true
    this.range =
      typeof opts.range === 'number' && Number.isFinite(opts.range) && opts.range > 0
        ? opts.range
        : 45
    const defaultSize = defaultRadarSize()
    this.size =
      typeof opts.size === 'number' && Number.isFinite(opts.size) && opts.size > 0
        ? opts.size
        : defaultSize
    this.colors = {
      fire: opts.colors?.fire ?? '#ff5a36',
      water: opts.colors?.water ?? '#3aa8ff',
      earth: opts.colors?.earth ?? '#8bc34a',
      air: opts.colors?.air ?? '#e8e8ff',
    }
    const canvas = document.createElement('canvas')
    canvas.className = 'ebm-minimap'
    canvas.setAttribute('aria-label', 'Battle minimap')
    canvas.setAttribute('role', 'img')
    this.canvas = canvas
    const context = canvas.getContext('2d')
    if (!context) {
      releaseStyle()
      throw new Error('Unable to create minimap canvas context')
    }
    this.context = context
    this.resize()
    parent.append(canvas)
    this.onResize = () => {
      if (this.disposed) return
      const nextSize = opts.size === undefined ? defaultRadarSize() : this.size
      if (nextSize !== this.size) this.size = nextSize
      this.resize()
    }
    window.addEventListener('resize', this.onResize, { passive: true })
  }

  update(
    player: { x: number; z: number; yaw: number },
    units: readonly MapUnit[],
    structures: readonly MapStructure[],
  ): void {
    if (this.disposed || !this.visible) return
    const now = performance.now()
    if (now - this.lastDrawTime < 1000 / 15) return
    this.lastDrawTime = now
    const ctx = this.context
    const center = this.size / 2
    const radius = center - 1
    ctx.setTransform(this.pixelRatio(), 0, 0, this.pixelRatio(), 0, 0)
    ctx.clearRect(0, 0, this.size, this.size)
    ctx.beginPath()
    ctx.arc(center, center, radius, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(235,235,235,0.7)'
    ctx.stroke()
    ctx.save()
    ctx.beginPath()
    ctx.arc(center, center, radius - 1, 0, Math.PI * 2)
    ctx.clip()
    this.drawWater(ctx, player.x, player.z, player.yaw, center, radius)
    this.drawRadarGuides(ctx, center, radius)
    for (let i = 0; i < structures.length; i += 1) {
      const structure = structures[i]
      if (!structure.alive) continue
      this.project(player.x, player.z, player.yaw, structure.x, structure.z, radius)
      if (structure.kind !== 'core' && this.projectedClamped) continue
      const x = center + this.projectedX
      const y = center + this.projectedY
      const color = this.colors[structure.faction]
      if (structure.kind === 'core') {
        this.drawDiamond(ctx, x, y, 5, color)
      } else if (structure.kind === 'tower') {
        ctx.fillStyle = color
        ctx.fillRect(x - 3, y - 3, 6, 6)
      } else {
        ctx.globalAlpha = 0.55
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x, y, 1.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
    for (let i = 0; i < units.length; i += 1) {
      const unit = units[i]
      if (!unit.alive || unit.isPlayer) continue
      this.project(player.x, player.z, player.yaw, unit.x, unit.z, radius)
      if (this.projectedClamped) continue
      const x = center + this.projectedX
      const y = center + this.projectedY
      const ally = unit.faction === this.playerFaction || this.allies.has(unit.faction)
      ctx.beginPath()
      ctx.arc(x, y, ally ? 2.2 : 1.5, 0, Math.PI * 2)
      ctx.fillStyle = this.colors[unit.faction]
      ctx.fill()
      if (ally) {
        ctx.lineWidth = 1
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'
        ctx.stroke()
      }
    }
    this.drawPings(ctx, player.x, player.z, player.yaw, center, radius, now)
    this.drawPlayer(ctx, center, player.yaw)
    ctx.restore()
  }

  /**
   * Look plan Step 95.3: water to draw under everything (circles), dry land on it (circles: an island) and paths
   * across it (causeways). Empty lists clear it.
   */
  setWater(water: readonly Circle2[], land: readonly Circle2[] = [], paths: readonly Path2[] = []): void {
    this.water = water
    this.land = land
    this.paths = paths
  }

  private water: readonly Circle2[] = []
  private land: readonly Circle2[] = []
  private paths: readonly Path2[] = []

  private drawWater(ctx: CanvasRenderingContext2D, px: number, pz: number, yaw: number, center: number, radius: number): void {
    if (!this.water.length) return
    const k = radius / this.range
    const at = (x: number, z: number): [number, number] => {
      const r = worldToRadar(px, pz, yaw, x, z, 1e9, 1e9, this.rotateWithCamera)
      return [center + r.sx * k, center + r.sy * k]
    }
    ctx.fillStyle = 'rgba(70,140,170,0.55)'
    for (const c of this.water) {
      const [x, y] = at(c.x, c.z)
      ctx.beginPath()
      ctx.arc(x, y, c.r * k, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(150,150,110,0.7)'
    for (const c of this.land) {
      const [x, y] = at(c.x, c.z)
      ctx.beginPath()
      ctx.arc(x, y, c.r * k, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(205,185,140,0.8)'
    for (const p of this.paths) {
      const [x1, y1] = at(p.x1, p.z1)
      const [x2, y2] = at(p.x2, p.z2)
      ctx.lineWidth = Math.max(1, p.w * k)
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
  }

  ping(x: number, z: number, color = '#ffffff'): void {
    if (this.disposed) return
    if (this.pingCount === 6) {
      for (let i = 1; i < 6; i += 1) {
        this.pingX[i - 1] = this.pingX[i]
        this.pingZ[i - 1] = this.pingZ[i]
        this.pingStartedAt[i - 1] = this.pingStartedAt[i]
        this.pingColors[i - 1] = this.pingColors[i]
      }
      this.pingCount = 5
    }
    const index = this.pingCount
    this.pingX[index] = x
    this.pingZ[index] = z
    this.pingStartedAt[index] = performance.now()
    this.pingColors[index] = color
    this.pingCount += 1
  }

  setVisible(visible: boolean): void {
    if (this.disposed) return
    this.visible = visible
    this.canvas.hidden = !visible
  }

  setRange(range: number): void {
    if (!Number.isFinite(range) || range <= 0) return
    this.range = range
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    window.removeEventListener('resize', this.onResize)
    this.canvas.remove()
    this.pingCount = 0
    releaseStyle()
  }

  private pixelRatio(): number {
    const ratio = window.devicePixelRatio || 1
    return Math.min(2, Math.max(1, ratio))
  }

  private resize(): void {
    const ratio = this.pixelRatio()
    const pixels = Math.round(this.size * ratio)
    this.canvas.style.width = `${this.size}px`
    this.canvas.style.height = `${this.size}px`
    this.canvas.width = pixels
    this.canvas.height = pixels
  }

  private project(px: number, pz: number, yaw: number, x: number, z: number, radiusPx: number): void {
    const dx = x - px
    const dz = z - pz
    if (this.rotateWithCamera) {
      const sinYaw = Math.sin(yaw)
      const cosYaw = Math.cos(yaw)
      this.projectedX = (dz * sinYaw - dx * cosYaw) / this.range
      this.projectedY = -(dx * sinYaw + dz * cosYaw) / this.range
    } else {
      this.projectedX = -dx / this.range
      this.projectedY = -dz / this.range
    }
    this.projectedX *= radiusPx
    this.projectedY *= radiusPx
    const distance = Math.hypot(this.projectedX, this.projectedY)
    this.projectedClamped = distance > radiusPx
    if (this.projectedClamped && distance > 0) {
      const scale = radiusPx / distance
      this.projectedX *= scale
      this.projectedY *= scale
    }
  }

  private drawRadarGuides(ctx: CanvasRenderingContext2D, center: number, radius: number): void {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(center, center, radius * 0.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(center - radius, center)
    ctx.lineTo(center + radius, center)
    ctx.moveTo(center, center - radius)
    ctx.lineTo(center, center + radius)
    ctx.stroke()
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, center: number, yaw: number): void {
    ctx.save()
    ctx.translate(center, center)
    if (!this.rotateWithCamera) ctx.rotate(-yaw)
    ctx.beginPath()
    ctx.moveTo(0, -7)
    ctx.lineTo(5, 5)
    ctx.lineTo(0, 3)
    ctx.lineTo(-5, 5)
    ctx.closePath()
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.restore()
  }

  private drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
    ctx.beginPath()
    ctx.moveTo(x, y - radius)
    ctx.lineTo(x + radius, y)
    ctx.lineTo(x, y + radius)
    ctx.lineTo(x - radius, y)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

  private drawPings(
    ctx: CanvasRenderingContext2D,
    px: number,
    pz: number,
    yaw: number,
    center: number,
    radius: number,
    now: number,
  ): void {
    let writeIndex = 0
    for (let i = 0; i < this.pingCount; i += 1) {
      const age = now - this.pingStartedAt[i]
      if (age >= 1200) continue
      if (writeIndex !== i) {
        this.pingX[writeIndex] = this.pingX[i]
        this.pingZ[writeIndex] = this.pingZ[i]
        this.pingStartedAt[writeIndex] = this.pingStartedAt[i]
        this.pingColors[writeIndex] = this.pingColors[i]
      }
      this.project(px, pz, yaw, this.pingX[i], this.pingZ[i], radius)
      const progress = age / 1200
      const ringRadius = 2 + progress * 12
      const alpha = 1 - progress
      ctx.beginPath()
      ctx.arc(center + this.projectedX, center + this.projectedY, ringRadius, 0, Math.PI * 2)
      ctx.globalAlpha = alpha
      ctx.strokeStyle = this.pingColors[i]
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.globalAlpha = 1
      writeIndex += 1
    }
    this.pingCount = writeIndex
  }
}

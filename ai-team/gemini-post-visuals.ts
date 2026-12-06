import * as THREE from 'three'

export type Owner = 0 | 1 | -1

export interface PostView {
  id: string
  name: string
  x: number
  z: number
  radius: number
  owner: Owner
  progress: number // -1..1 (negative toward team 1 / red, positive toward team 0 / blue)
  contested: boolean
}

const COLOR_BLUE = 0x3b9eff
const COLOR_RED = 0xff4757
const COLOR_NEUTRAL = 0x9aa5b4
const COLOR_CONTESTED = 0xffd43b
const COLOR_FLASH = 0xffffff

const RING_SEGMENTS = 32
const STYLE_ID = 'ebp-ticket-hud-style'

export function ownerColor(owner: Owner): number {
  if (owner === 0) return COLOR_BLUE
  if (owner === 1) return COLOR_RED
  return COLOR_NEUTRAL
}

export function progressColor(progress: number): number {
  if (!Number.isFinite(progress) || Math.abs(progress) < 0.001) {
    return COLOR_NEUTRAL
  }
  return progress > 0 ? COLOR_BLUE : COLOR_RED
}

export function ringFillFraction(progress: number, owner: Owner): number {
  const clamped = Math.max(-1, Math.min(1, Number.isFinite(progress) ? progress : 0))
  const mag = Math.abs(clamped)
  if (mag > 0.001) return mag
  return owner === 0 || owner === 1 ? 1 : 0
}

interface PostRig {
  group: THREE.Group
  beacon: THREE.Mesh
  beaconMat: THREE.MeshBasicMaterial
  cap: THREE.Mesh
  capMat: THREE.MeshBasicMaterial
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  lastOwner: Owner
  flashTimer: number
  pulsePhase: number
}

function buildArcRingGeometry(segments: number, innerRatio: number): THREE.BufferGeometry {
  const segs = Math.max(8, Math.floor(segments))
  const positions: number[] = []
  const indices: number[] = []

  // Unit ring in XZ plane (radius = 1) built from quad strips around perimeter:
  // 2 * segs triangles total (e.g. 32 segs -> 64 triangles).
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const angle = t * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    positions.push(cos * innerRatio, 0, sin * innerRatio)
    positions.push(cos * 1.0, 0, sin * 1.0)
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    indices.push(a, b, c)
    indices.push(b, d, c)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export class PostVisuals {
  private readonly scene: THREE.Scene
  private readonly rigs = new Map<string, PostRig>()

  // Shared geometries (~164 triangles per post: pole 12 + beacon 16 + cap 12 + ring 64 = 104 tris)
  private readonly poleGeo: THREE.CylinderGeometry
  private readonly beaconGeo: THREE.CylinderGeometry
  private readonly capGeo: THREE.OctahedronGeometry
  private readonly ringGeo: THREE.BufferGeometry

  // Shared base pole material (no shadows, lightweight)
  private readonly poleMat: THREE.MeshBasicMaterial
  private readonly tmpColor = new THREE.Color()
  private readonly flashColor = new THREE.Color(COLOR_FLASH)
  private readonly contestedColor = new THREE.Color(COLOR_CONTESTED)

  constructor(scene: THREE.Scene) {
    this.scene = scene

    this.poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 3.2, 6, 1)
    this.poleGeo.translate(0, 1.6, 0)

    this.beaconGeo = new THREE.CylinderGeometry(0.42, 0.42, 2.2, 8, 1, true)
    this.beaconGeo.translate(0, 1.65, 0)

    this.capGeo = new THREE.OctahedronGeometry(0.45, 0)
    this.capGeo.translate(0, 3.45, 0)

    this.ringGeo = buildArcRingGeometry(RING_SEGMENTS, 0.92)

    this.poleMat = new THREE.MeshBasicMaterial({
      color: 0xdbe4ee,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  }

  sync(posts: PostView[], dt: number): void {
    const step = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.25) : 0
    const seen = new Set<string>()

    for (const post of posts) {
      seen.add(post.id)
      let rig = this.rigs.get(post.id)
      if (!rig) {
        rig = this.createRig(post)
        this.rigs.set(post.id, rig)
        this.scene.add(rig.group)
      }

      if (rig.lastOwner !== post.owner) {
        if (post.owner === 0 || post.owner === 1) {
          rig.flashTimer = 0.35
        }
        rig.lastOwner = post.owner
      }

      if (rig.flashTimer > 0) {
        rig.flashTimer = Math.max(0, rig.flashTimer - step)
      }

      rig.pulsePhase += step * 8

      rig.group.position.set(post.x, 0, post.z)
      const safeRadius = Math.max(0.5, post.radius)
      rig.ring.scale.set(safeRadius, 1, safeRadius)

      // Cap bob & gentle spin
      rig.cap.position.y = Math.sin(rig.pulsePhase * 0.45) * 0.14
      rig.cap.rotation.y += step * 1.4

      const fill = ringFillFraction(post.progress, post.owner)
      const activeIndices = Math.max(
        3, // keep at least 1 segment (3 index entries) so draw range is non-empty
        Math.min(RING_SEGMENTS * 6, Math.round(fill * RING_SEGMENTS) * 6),
      )
      rig.ringGeo.setDrawRange(0, activeIndices)

      const baseHex =
        Math.abs(post.progress) > 0.001
          ? progressColor(post.progress)
          : ownerColor(post.owner)
      this.tmpColor.setHex(baseHex)

      if (post.contested) {
        const pulse = 0.5 + 0.5 * Math.sin(rig.pulsePhase)
        this.tmpColor.lerp(this.contestedColor, pulse * 0.85)
        rig.ringMat.opacity = 0.55 + pulse * 0.4
      } else {
        rig.ringMat.opacity = 0.78
      }

      if (rig.flashTimer > 0) {
        const flashMix = Math.min(1, rig.flashTimer / 0.35)
        this.tmpColor.lerp(this.flashColor, flashMix * 0.85)
        rig.beaconMat.opacity = 0.65 + flashMix * 0.35
        rig.capMat.opacity = 0.95
        rig.ringMat.opacity = 0.95
      } else {
        rig.beaconMat.opacity = 0.34
        rig.capMat.opacity = 0.86
      }

      rig.beaconMat.color.copy(this.tmpColor)
      rig.capMat.color.copy(this.tmpColor)
      rig.ringMat.color.copy(this.tmpColor)
    }

    for (const [id, rig] of this.rigs.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(rig.group)
        rig.beaconMat.dispose()
        rig.capMat.dispose()
        rig.ringMat.dispose()
        this.rigs.delete(id)
      }
    }
  }

  dispose(): void {
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.group)
      rig.beaconMat.dispose()
      rig.capMat.dispose()
      rig.ringMat.dispose()
    }
    this.rigs.clear()

    this.poleGeo.dispose()
    this.beaconGeo.dispose()
    this.capGeo.dispose()
    this.ringGeo.dispose()
    this.poleMat.dispose()
  }

  private createRig(post: PostView): PostRig {
    const group = new THREE.Group()
    group.position.set(post.x, 0, post.z)

    const initialHex = ownerColor(post.owner)

    const pole = new THREE.Mesh(this.poleGeo, this.poleMat)
    pole.castShadow = false
    pole.receiveShadow = false
    group.add(pole)

    const beaconMat = new THREE.MeshBasicMaterial({
      color: initialHex,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const beacon = new THREE.Mesh(this.beaconGeo, beaconMat)
    beacon.castShadow = false
    beacon.receiveShadow = false
    group.add(beacon)

    const capMat = new THREE.MeshBasicMaterial({
      color: initialHex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    })
    const cap = new THREE.Mesh(this.capGeo, capMat)
    cap.castShadow = false
    cap.receiveShadow = false
    group.add(cap)

    const ringMat = new THREE.MeshBasicMaterial({
      color: initialHex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring = new THREE.Mesh(this.ringGeo, ringMat)
    ring.position.y = 0.06
    const safeRadius = Math.max(0.5, post.radius)
    ring.scale.set(safeRadius, 1, safeRadius)
    ring.castShadow = false
    ring.receiveShadow = false
    group.add(ring)

    return {
      group,
      beacon,
      beaconMat,
      cap,
      capMat,
      ring,
      ringMat,
      lastOwner: post.owner,
      flashTimer: 0,
      pulsePhase: 0,
    }
  }
}

function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`
}

function ensureHudStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.ebp-hud {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  max-width: calc(100vw - 188px);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  user-select: none;
  -webkit-user-select: none;
}
.ebp-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(11, 16, 26, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(4px);
}
.ebp-count {
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  min-width: 22px;
  text-align: center;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
  transition: transform 0.18s ease-out, filter 0.18s ease-out;
}
.ebp-count--blue {
  color: #5ab0ff;
}
.ebp-count--red {
  color: #ff6b78;
}
.ebp-count--pulse {
  transform: scale(1.24);
  filter: brightness(1.45);
}
.ebp-meter-wrap {
  display: flex;
  width: 68px;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.12);
}
.ebp-meter-blue {
  height: 100%;
  background: #3b9eff;
  transition: width 0.16s ease-out;
}
.ebp-meter-red {
  height: 100%;
  background: #ff4757;
  margin-left: auto;
  transition: width 0.16s ease-out;
}
.ebp-posts {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 2px;
}
.ebp-pip {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  transform: rotate(45deg);
  border: 1px solid rgba(255, 255, 255, 0.45);
  transition: background-color 0.15s ease-out, transform 0.15s ease-out;
}
.ebp-pip--contested {
  transform: rotate(45deg) scale(1.22);
  border-color: #ffd43b;
}
.ebp-flash {
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(15, 20, 32, 0.88);
  border: 1px solid rgba(255, 212, 59, 0.55);
  color: #fff6c8;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0;
  transform: translateY(-2px);
  transition: opacity 0.18s ease-out, transform 0.18s ease-out;
}
.ebp-flash--visible {
  opacity: 1;
  transform: translateY(0);
}
@media (max-width: 480px) {
  .ebp-hud {
    max-width: calc(100vw - 148px);
    gap: 4px;
  }
  .ebp-bar {
    padding: 3px 6px;
    gap: 4px;
  }
  .ebp-count {
    font-size: 12px;
    min-width: 18px;
  }
  .ebp-meter-wrap {
    width: 44px;
    height: 5px;
  }
  .ebp-pip {
    width: 7px;
    height: 7px;
  }
}
`
  doc.head.appendChild(style)
}

export class TicketHud {
  private readonly root: HTMLElement
  private readonly container: HTMLDivElement
  private readonly blueCountEl: HTMLSpanElement
  private readonly redCountEl: HTMLSpanElement
  private readonly blueBarEl: HTMLDivElement
  private readonly redBarEl: HTMLDivElement
  private readonly postsEl: HTMLDivElement
  private readonly flashEl: HTMLDivElement

  private prevBlue: number | null = null
  private prevRed: number | null = null
  private bluePulseTimer: ReturnType<typeof setTimeout> | null = null
  private redPulseTimer: ReturnType<typeof setTimeout> | null = null
  private flashTimer: ReturnType<typeof setTimeout> | null = null

  constructor(root: HTMLElement) {
    this.root = root
    const doc = root.ownerDocument || document
    ensureHudStyles(doc)

    this.container = doc.createElement('div')
    this.container.className = 'ebp-hud'

    const bar = doc.createElement('div')
    bar.className = 'ebp-bar'

    this.blueCountEl = doc.createElement('span')
    this.blueCountEl.className = 'ebp-count ebp-count--blue'
    this.blueCountEl.textContent = '0'

    const meterWrap = doc.createElement('div')
    meterWrap.className = 'ebp-meter-wrap'

    this.blueBarEl = doc.createElement('div')
    this.blueBarEl.className = 'ebp-meter-blue'
    this.blueBarEl.style.width = '50%'

    this.redBarEl = doc.createElement('div')
    this.redBarEl.className = 'ebp-meter-red'
    this.redBarEl.style.width = '50%'

    meterWrap.appendChild(this.blueBarEl)
    meterWrap.appendChild(this.redBarEl)

    this.redCountEl = doc.createElement('span')
    this.redCountEl.className = 'ebp-count ebp-count--red'
    this.redCountEl.textContent = '0'

    bar.appendChild(this.blueCountEl)
    bar.appendChild(meterWrap)
    bar.appendChild(this.redCountEl)

    this.postsEl = doc.createElement('div')
    this.postsEl.className = 'ebp-posts'

    this.flashEl = doc.createElement('div')
    this.flashEl.className = 'ebp-flash'

    this.container.appendChild(bar)
    this.container.appendChild(this.postsEl)
    this.container.appendChild(this.flashEl)
    this.root.appendChild(this.container)
  }

  update(tickets: [number, number], startTickets: number, posts: PostView[]): void {
    const blue = Math.max(0, Math.round(tickets[0]))
    const red = Math.max(0, Math.round(tickets[1]))
    const denom = Math.max(1, startTickets)

    this.blueCountEl.textContent = String(blue)
    this.redCountEl.textContent = String(red)

    if (this.prevBlue !== null && blue < this.prevBlue) {
      this.triggerPulse(this.blueCountEl, 'blue')
    }
    if (this.prevRed !== null && red < this.prevRed) {
      this.triggerPulse(this.redCountEl, 'red')
    }
    this.prevBlue = blue
    this.prevRed = red

    const bluePct = Math.max(0, Math.min(100, (blue / denom) * 100))
    const redPct = Math.max(0, Math.min(100, (red / denom) * 100))
    this.blueBarEl.style.width = `${bluePct.toFixed(1)}%`
    this.redBarEl.style.width = `${redPct.toFixed(1)}%`

    const doc = this.root.ownerDocument || document
    while (this.postsEl.children.length > posts.length) {
      this.postsEl.lastElementChild?.remove()
    }
    while (this.postsEl.children.length < posts.length) {
      const pip = doc.createElement('span')
      pip.className = 'ebp-pip'
      this.postsEl.appendChild(pip)
    }

    for (let i = 0; i < posts.length; i++) {
      const post = posts[i]
      const pip = this.postsEl.children[i] as HTMLElement
      pip.title = post.name
      pip.style.backgroundColor = post.contested
        ? hexToCss(COLOR_CONTESTED)
        : hexToCss(ownerColor(post.owner))
      pip.classList.toggle('ebp-pip--contested', post.contested)
    }
  }

  flash(text: string): void {
    this.flashEl.textContent = text
    this.flashEl.classList.add('ebp-flash--visible')
    if (this.flashTimer !== null) {
      clearTimeout(this.flashTimer)
    }
    this.flashTimer = setTimeout(() => {
      this.flashEl.classList.remove('ebp-flash--visible')
      this.flashTimer = null
    }, 2200)
  }

  dispose(): void {
    if (this.bluePulseTimer !== null) clearTimeout(this.bluePulseTimer)
    if (this.redPulseTimer !== null) clearTimeout(this.redPulseTimer)
    if (this.flashTimer !== null) clearTimeout(this.flashTimer)
    this.container.remove()
  }

  private triggerPulse(el: HTMLElement, side: 'blue' | 'red'): void {
    el.classList.remove('ebp-count--pulse')
    // Force reflow so rapid ticket drops re-trigger the pulse cleanly
    void el.offsetWidth
    el.classList.add('ebp-count--pulse')

    const prevTimer = side === 'blue' ? this.bluePulseTimer : this.redPulseTimer
    if (prevTimer !== null) clearTimeout(prevTimer)

    const nextTimer = setTimeout(() => {
      el.classList.remove('ebp-count--pulse')
      if (side === 'blue') this.bluePulseTimer = null
      else this.redPulseTimer = null
    }, 200)

    if (side === 'blue') this.bluePulseTimer = nextTimer
    else this.redPulseTimer = nextTimer
  }
}

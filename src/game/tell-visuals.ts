// Combat depth Step 30: the attack glints (tells.ts decides which and when). 16 pooled additive sprites, one
// material each (same program), a four-point star drawn once on a canvas. Placed every frame at the striking
// side of the attacker's chest by game.ts.

import * as THREE from 'three'
import { TELL, tellAlpha, tellColor, tellDelay, tellLife, type TellKind } from './tells.ts'

function starTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const rad = g.createRadialGradient(32, 32, 0, 32, 32, 30)
  rad.addColorStop(0, 'rgba(255,255,255,1)')
  rad.addColorStop(0.2, 'rgba(255,255,255,0.55)')
  rad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = rad
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = 'rgba(255,255,255,0.95)'
  for (const [w, h] of [[3, 30], [30, 3]]) {
    g.beginPath()
    g.ellipse(32, 32, w, h, 0, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Glint {
  id: number
  kind: TellKind
  at: number // game time it shows
  life: number
  sprite: THREE.Sprite
  mat: THREE.SpriteMaterial
}

export class TellVisuals {
  private free: Glint[] = []
  private live: Glint[] = []
  made = 0

  constructor(scene: THREE.Scene) {
    const map = starTexture()
    for (let i = 0; i < TELL.pool; i++) {
      const mat = new THREE.SpriteMaterial({ map, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
      const sprite = new THREE.Sprite(mat)
      sprite.visible = false
      sprite.renderOrder = 4
      scene.add(sprite)
      this.free.push({ id: -1, kind: 'light', at: 0, life: 0, sprite, mat })
    }
  }

  /** A glint for fighter `id`: contact in `hitIn` s (now = game time `time`). A newer tell on the same fighter replaces the old. */
  add(id: number, kind: TellKind, element: 'fire' | 'water' | 'earth' | 'air', hitIn: number, time: number): void {
    let g = this.live.find((o) => o.id === id)
    if (!g) {
      g = this.free.pop() ?? this.live.shift()
      if (!g) return
      this.live.push(g)
    }
    g.id = id
    g.kind = kind
    g.at = time + (kind === 'feint' ? 0 : tellDelay(kind, hitIn))
    g.life = tellLife(kind, hitIn)
    g.mat.color.setHex(tellColor(kind, element))
    this.made++
  }

  /** A heavy turned into a feint: its glint flickers and dies. */
  feint(id: number, time: number): void {
    const g = this.live.find((o) => o.id === id)
    if (!g) return
    g.kind = 'feint'
    g.at = time
    g.life = TELL.feintLife
  }

  /** `place(id, out)` puts the glint's spot in `out` and says if it should show (alive, in range); false drops it. */
  update(time: number, place: (id: number, out: THREE.Vector3) => boolean): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i]
      const t = time - g.at
      const a = tellAlpha(g.kind, t, g.life)
      const done = t >= g.life || (g.kind === 'feint' && t >= TELL.feintLife)
      if (done || !place(g.id, g.sprite.position)) {
        g.sprite.visible = false
        if (done || t >= 0) {
          this.live.splice(i, 1)
          this.free.push(g)
        }
        continue
      }
      g.sprite.visible = a > 0.01
      g.mat.opacity = a
      g.sprite.scale.setScalar(TELL.size[g.kind] * (0.8 + 0.4 * a))
    }
  }

  clear(): void {
    for (const g of this.live) {
      g.sprite.visible = false
      this.free.push(g)
    }
    this.live.length = 0
  }

  info(): { live: number; made: number } {
    return { live: this.live.length, made: this.made }
  }
}

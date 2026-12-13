// Combat depth Step 5: the Ending mark (Step 28: a red-gold diamond at chest height) on a broken fighter, so you can see who can be finished (D9). Eight pooled sprites, one material, drawn on every tier (a sprite
// is one tiny quad). Placed every frame by game.ts from the runner's broken list.

import * as THREE from 'three'

export const MARKS = {
  pool: 8,
  /** metres above the ground: chest height (D9) */
  height: 1.35,
  size: 0.55,
  /** a slow pulse */
  pulse: 5,
}

function markTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.translate(32, 32)
  // combat-depth 28 (D9): a thin red-gold diamond (a shape, not only a colour, for colour-blind players)
  g.shadowColor = '#ff5a2a'
  g.shadowBlur = 8
  g.lineWidth = 5
  g.strokeStyle = '#ffd56a'
  g.beginPath()
  g.moveTo(0, -24)
  g.lineTo(18, 0)
  g.lineTo(0, 24)
  g.lineTo(-18, 0)
  g.closePath()
  g.stroke()
  g.lineWidth = 3
  g.strokeStyle = '#ff4a3a'
  g.beginPath()
  g.moveTo(0, -12)
  g.lineTo(9, 0)
  g.lineTo(0, 12)
  g.lineTo(-9, 0)
  g.closePath()
  g.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class EndingMarks {
  private sprites: THREE.Sprite[] = []
  private used = 0
  private time = 0

  constructor(scene: THREE.Scene) {
    const mat = new THREE.SpriteMaterial({ map: markTexture(), transparent: true, depthWrite: false, depthTest: false, fog: false })
    for (let i = 0; i < MARKS.pool; i++) {
      const s = new THREE.Sprite(mat)
      s.visible = false
      s.renderOrder = 5
      s.scale.setScalar(MARKS.size)
      scene.add(s)
      this.sprites.push(s)
    }
  }

  /** Start a frame's list. */
  begin(dt: number): void {
    this.time += dt
    this.used = 0
  }

  /** A mark over a broken fighter standing at (x, y, z) (y = the ground). Past the pool, nothing. */
  add(x: number, y: number, z: number): void {
    if (this.used >= this.sprites.length) return
    const s = this.sprites[this.used++]
    s.visible = true
    s.position.set(x, y + MARKS.height, z)
    s.scale.setScalar(MARKS.size * (1 + 0.12 * Math.sin(this.time * MARKS.pulse)))
  }

  /** Hide the ones not used this frame. */
  end(): void {
    for (let i = this.used; i < this.sprites.length; i++) this.sprites[i].visible = false
  }

  get shown(): number {
    return this.used
  }
}

// Combat depth Step 19: the reaction's word (D6 "Read"): STEAM, FREEZE, SHATTER ... floating up from the target in
// the reaction's colour for a second. Pooled page labels (`ebb-` CSS), placed each frame by projecting the world
// point with the game's camera. Hidden when damage numbers are off (same setting).

import * as THREE from 'three'

const WORD = { pool: 6, life: 1.1, rise: 60, size: 20 }

interface Slot { el: HTMLDivElement; x: number; y: number; z: number; t: number; on: boolean }

export class ReactionWords {
  private slots: Slot[] = []
  private v = new THREE.Vector3()
  private enabled = true

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebb-word-css')) {
      const st = document.createElement('style')
      st.id = 'ebb-word-css'
      st.textContent = `.ebb-word{position:absolute;left:0;top:0;pointer-events:none;font:800 ${WORD.size}px/1 system-ui,sans-serif;letter-spacing:.08em;text-shadow:0 2px 3px #000,0 0 8px #000;white-space:nowrap;z-index:6;will-change:transform,opacity}
body.eb-phone .ebb-word{font-size:${Math.round(WORD.size * 0.8)}px}`
      document.head.append(st)
    }
    for (let i = 0; i < WORD.pool; i++) {
      const el = document.createElement('div')
      el.className = 'ebb-word'
      el.style.display = 'none'
      parent.append(el)
      this.slots.push({ el, x: 0, y: 0, z: 0, t: 0, on: false })
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (!on) this.clear()
  }

  show(word: string, colour: number, x: number, y: number, z: number): void {
    if (!this.enabled) return
    let s = this.slots.find((o) => !o.on)
    if (!s) s = this.slots.reduce((a, b) => (a.t > b.t ? a : b))
    s.on = true
    s.t = 0
    s.x = x
    s.y = y
    s.z = z
    s.el.textContent = word
    s.el.style.color = '#' + colour.toString(16).padStart(6, '0')
    s.el.style.display = 'block'
  }

  update(dt: number, camera: THREE.Camera, w: number, h: number): void {
    for (const s of this.slots) {
      if (!s.on) continue
      s.t += dt
      if (s.t >= WORD.life) {
        s.on = false
        s.el.style.display = 'none'
        continue
      }
      this.v.set(s.x, s.y, s.z).project(camera)
      if (this.v.z < -1 || this.v.z > 1) {
        s.el.style.opacity = '0'
        continue
      }
      const k = s.t / WORD.life
      const sx = (this.v.x * 0.5 + 0.5) * w
      const sy = (-this.v.y * 0.5 + 0.5) * h - k * WORD.rise
      s.el.style.opacity = String(Math.min(1, (1 - k) * 2.5))
      s.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) scale(${(1 + 0.25 * Math.max(0, 0.2 - s.t) * 5).toFixed(2)})`
    }
  }

  clear(): void {
    for (const s of this.slots) {
      s.on = false
      s.el.style.display = 'none'
    }
  }

  info(): { shown: number } {
    return { shown: this.slots.filter((s) => s.on).length }
  }
}

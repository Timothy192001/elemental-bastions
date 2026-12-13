// Combat depth Steps 25-27: the Ultimate's own looks (the rest reuses the element visuals: fire rings and
// craters, water waves and shards, rock spikes, gusts). `UltimateVisuals` (`ultVis` in game.ts):
// - the startup flash: a white-gold ring that grows at the caster's feet (red for Last Breath), everyone sees it;
// - the Maelstrom's whirl: a flat spiral disc of water turning over the area, fading out at the burst.
// Two meshes, one additive material each, built once (no shader changes mid-match).

import * as THREE from 'three'

const FLASH = { grow: 3.2, base: 0.6, alpha: 0.9 }

export class UltimateVisuals {
  private flash: THREE.Mesh
  private flashMat: THREE.MeshBasicMaterial
  private flashT = -1
  private flashLen = 0.25
  private whirl: THREE.Mesh
  private whirlMat: THREE.MeshBasicMaterial
  private whirlT = -1
  private whirlLen = 0
  private whirlR = 8

  constructor(private scene: THREE.Scene) {
    this.flashMat = new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    this.flash = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), this.flashMat)
    this.flash.rotation.x = -Math.PI / 2
    this.flash.visible = false
    this.flash.renderOrder = 3
    scene.add(this.flash)
    // the whirl: a spiral of arms drawn into a canvas texture
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    if (g) {
      g.translate(64, 64)
      for (let arm = 0; arm < 4; arm++) {
        g.beginPath()
        for (let i = 0; i <= 60; i++) {
          const r = (i / 60) * 62
          const a = arm * (Math.PI / 2) + (i / 60) * Math.PI * 1.6
          if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r)
          else g.lineTo(Math.cos(a) * r, Math.sin(a) * r)
        }
        g.strokeStyle = 'rgba(190,235,255,0.9)'
        g.lineWidth = 7
        g.stroke()
      }
    }
    const tex = new THREE.CanvasTexture(c)
    this.whirlMat = new THREE.MeshBasicMaterial({ map: tex, color: 0x9fdcff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    this.whirl = new THREE.Mesh(new THREE.CircleGeometry(1, 40), this.whirlMat)
    this.whirl.rotation.x = -Math.PI / 2
    this.whirl.visible = false
    this.whirl.renderOrder = 3
    scene.add(this.whirl)
  }

  /** the startup flash at the caster's feet (`red` for Last Breath) */
  startFlash(x: number, y: number, z: number, len: number, red: boolean): void {
    this.flash.position.set(x, y + 0.08, z)
    this.flashMat.color.setHex(red ? 0xff6a4a : 0xfff0b8)
    this.flashT = 0
    this.flashLen = len
    this.flash.visible = true
  }

  /** the Maelstrom's whirl over radius `r` for `len` s */
  startWhirl(x: number, y: number, z: number, r: number, len: number): void {
    this.whirl.position.set(x, y + 0.12, z)
    this.whirlR = r
    this.whirlT = 0
    this.whirlLen = len
    this.whirl.visible = true
  }

  update(dt: number): void {
    if (this.flashT >= 0) {
      this.flashT += dt
      const k = this.flashT / Math.max(0.05, this.flashLen + 0.2)
      if (k >= 1) {
        this.flashT = -1
        this.flash.visible = false
      } else {
        const s = FLASH.base + FLASH.grow * Math.sqrt(k)
        this.flash.scale.set(s, s, s)
        this.flashMat.opacity = FLASH.alpha * (1 - k)
      }
    }
    if (this.whirlT >= 0) {
      this.whirlT += dt
      const k = this.whirlT / Math.max(0.05, this.whirlLen)
      if (k >= 1) {
        this.whirlT = -1
        this.whirl.visible = false
      } else {
        const s = this.whirlR * (1 - 0.55 * k)
        this.whirl.scale.set(s, s, s)
        this.whirl.rotation.z += dt * (3 + 6 * k)
        this.whirlMat.opacity = 0.75 * Math.min(1, this.whirlT * 4) * (k > 0.8 ? (1 - k) / 0.2 : 1)
      }
    }
  }

  clear(): void {
    this.flashT = -1
    this.whirlT = -1
    this.flash.visible = false
    this.whirl.visible = false
  }

  dispose(): void {
    this.scene.remove(this.flash, this.whirl)
  }
}

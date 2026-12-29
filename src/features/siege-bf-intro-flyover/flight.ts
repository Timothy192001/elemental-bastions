import { Vector3 } from 'three'
import type { CutsceneOptions } from '../../bases/siege/cutscene/index.ts'
import { STANCE } from '../../character/stances/machine.ts'

export const SECONDS = 11.6
export const RETURN = 0.84
export const timing = () => ({
  total: SECONDS, halt: 6.45,
  at: { march: 0, banners: 2.4, walls: 8, stance: SECONDS * RETURN, behind: SECONDS * RETURN + STANCE.intro },
})

export function smooth(x: number): number {
  const k = Math.min(1, Math.max(0, x))
  return k * k * (3 - 2 * k)
}

// Survey stations in world metres. Pitch and heading are independent of
// forward speed so the horizon doesn't bob on the way over a parapet.
// time, x, elevation, z, pitch, heading, lens, focus
type Station = [number, number, number, number, number, number, number, number]
const RAD = Math.PI / 180
function sample(points: Station[], i: number, t: number, axis: number): number {
  const a = points[i], b = points[i + 1]
  const prev = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 2)]
  const dt = b[0] - a[0]
  const u = (t - a[0]) / dt
  const v = 1 - u
  const m = (b[axis] - prev[axis]) * dt / (b[0] - prev[0])
  const n = (next[axis] - a[axis]) * dt / (next[0] - a[0])
  return a[axis] + (b[axis] - a[axis]) * u * u * (3 - 2 * u) + v * u * (v * m - u * n)
}

export class Flight {
  readonly eye = new Vector3()
  readonly aim = new Vector3()
  readonly endEye = new Vector3()
  readonly endLook = new Vector3()
  focus = 80
  weight = 1
  fov = 46
  private readonly keys: Station[]
  private readonly o: CutsceneOptions
  private readonly gameFov: number
  private endAspect = 0

  constructor(o: CutsceneOptions, gameFov: number, back: number, keep: boolean) {
    this.o = o
    this.gameFov = gameFov
    const hero = o.stage.hero.z
    const gate = o.stage.gate.z
    const span = gate - hero
    const gap = gate - 78
    this.keys = [
      [0, 12, 29, back - 29, -20, -6, 59, 110],
      [0.11, 8, 19, back - 12, -18, -6, 50, 44],
      [0.20, 2, 8, hero - 13, -12, -4, 51, 16],
      [0.25, -0.6, 4.6, hero - 3, -9, -1, 50, 12],
      [0.32, -1.6, 3.9, hero + span * 0.1, -6, 7, 49, 10],
      [0.41, 2.8, 5.6, (hero + gap) * 0.5, -13, 15, 48, 16],
      [0.5, 8.4, 6.1, gap - 10, -19, 13, 49, 11],
      [0.59, 9.8, 4.9, gap + 7, -7, -14, 48, 16],
      [0.67, 4, 5.6, gate - 43, -2, -7, 45, 22],
      [0.75, 6, 12.6, gate - 29, -3, -8, 40, 36],
      [RETURN, 5, 19, gate - 13, keep ? -6 : -12, -6, 38, 56],
    ]
  }

  frame(share: number, high: boolean): void {
    const o = this.o, camera = o.camera
    const still = o.reduceMotion
    const p = still ? (share < 0.19 ? 0 : share < 0.37 ? 0.25 : share < 0.63 ? 0.5 : share < RETURN ? 0.75 : 1) : share
    const portrait = smooth((1.55 - camera.aspect) / 1.1)
    const eye = this.eye, aim = this.aim
    if (p >= RETURN) {
      // One cut back across the field, then a short dolly to the host's
      // collision-aware camera. Sample it once the hero is at rest.
      if (this.endAspect !== camera.aspect) {
        this.endAspect = camera.aspect
        o.gameCamera!(this.endEye, this.endLook)
      }
      const k = smooth((p - RETURN) / (1 - RETURN))
      this.weight = 1 - k
      const h = o.stage.hero
      const y = o.ground(h.x, h.z)
      eye.set(h.x + 1.7, y + 5.8, h.z - 11).lerp(this.endEye, k)
      aim.set(h.x, y + 1.9, h.z + 3).lerp(this.endLook, k)
      this.fov = (46 + 15 * portrait) * this.weight + this.gameFov * k
      this.focus = 9
    } else {
      const keys = this.keys
      let i = 0
      while (keys[i + 1][0] < p) i++
      const x = sample(keys, i, p, 1), z = sample(keys, i, p, 3)
      const y = Math.max(sample(keys, i, p, 2), o.ground(x, z) + 3.45)
      const noise = high && !still ? Math.sin(p * 137) * 0.017 + Math.sin(p * 251) * 0.008 : 0
      const pitch = sample(keys, i, p, 4) * RAD
      const yaw = sample(keys, i, p, 5) * RAD
      eye.set(x, y + noise, z)
      aim.set(x + 30 * Math.tan(yaw), y + 30 * Math.tan(pitch), z + 30)
      this.weight = 1
      this.fov = sample(keys, i, p, 6) + portrait * 20 * smooth(p / 0.22)
      this.focus = sample(keys, i, p, 7)
    }
    if (camera.fov !== this.fov) {
      camera.fov = this.fov
      camera.updateProjectionMatrix()
    }
    camera.position.copy(eye)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
  }
}

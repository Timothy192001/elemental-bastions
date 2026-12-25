import { Quaternion, type Object3D } from 'three'
import { phase } from './rules.ts'

const rate = 20
const stride = 7

// Capture local transforms after the hero's gait, contact and cloth layers have all run.
// Both guards use the same drill, starting at different points in the cycle.
export function joints(root: Object3D) {
  const nodes = [root]
  root.traverse(o => {
    if (o !== root && (o as Object3D & { isBone?: boolean }).isBone) nodes.push(o)
  })
  return nodes
}

export class Cycle {
  readonly count: number
  private readonly data: Float32Array
  private readonly size: number
  private readonly from = new Quaternion()
  private readonly to = new Quaternion()

  constructor(nodes: Object3D[], i: number) {
    this.count = Math.round(rate * (i === 0 ? 20 : i === 1 ? 8 : 3.6))
    this.size = nodes.length * stride
    this.data = new Float32Array(this.size * (this.count + 6))
  }

  record(nodes: Object3D[], frame: number) {
    let at = frame * this.size
    for (const node of nodes) {
      node.position.toArray(this.data, at)
      node.quaternion.toArray(this.data, at + 3)
      at += stride
    }
  }

  // The walk clock need not complete a whole stride on the last frame.
  // Ease back into the six lead-in poses before crossing the loop seam.
  closeLoop() {
    for (let k = 0; k < 6; k++) {
      const t = (k + 1) / 6
      const end = (this.count - 6 + k) * this.size
      const start = (this.count + k) * this.size
      for (let i = 0; i < this.size; i += stride) {
        for (let axis = 0; axis < 3; axis++) {
          this.data[end + i + axis] += (this.data[start + i + axis] - this.data[end + i + axis]) * t
        }
        this.from.fromArray(this.data, end + i + 3).slerp(this.to.fromArray(this.data, start + i + 3), t)
        this.from.toArray(this.data, end + i + 3)
      }
    }
  }

  play(nodes: Object3D[], i: number, time: number) {
    const frame = ((time + phase(i)) * rate) % this.count
    const k = Math.floor(frame), t = frame - k
    const data = this.data
    let a = k * this.size, b = (k + 1) % this.count * this.size
    for (let n = 0; n < nodes.length; n++, a += stride, b += stride) {
      const node = nodes[n]
      node.position.set(
        data[a] + t * (data[b] - data[a]),
        data[a + 1] + t * (data[b + 1] - data[a + 1]),
        data[a + 2] + t * (data[b + 2] - data[a + 2]))
      this.from.fromArray(data, a + 3).slerp(this.to.fromArray(data, b + 3), t)
      node.quaternion.copy(this.from)
    }
  }
}

export const interval = 1 / rate

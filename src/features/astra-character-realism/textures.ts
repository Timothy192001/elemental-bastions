import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Texture } from 'three'
import { makeRng } from '../../bases/core/index.ts'

const size = 512
const at = (x: number, y: number) => (x & 511) + (y & 511) * size

/** A seamless linear tile. RG holds the tangent slope, B the correlated
 * roughness and diffuse variation. Opaque pixels avoid premultiplication. */
export function detailMap(woven: boolean): Texture {
  const rng = makeRng(woven ? 729 : 413)
  const heights = new Float32Array(size * size)
  const pixels = new Uint8ClampedArray(size * size * 4)
  const yarn = Float32Array.from({ length: size }, (_, i) => Math.cos(i * Math.PI / 4) * 0.5)
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const i = at(x, y)
      const noise = rng() - 0.5
      if (woven) {
        const over = ((x + 4) ^ (y + 4)) & 8
        heights[i] = (over ? yarn[x] : yarn[y]) + 0.25 * (yarn[x] + yarn[y]) + noise * 0.26
      } else {
        // Shallow, uneven dimples with a raised lip.
        heights[i] += noise * 0.2
        if (noise > 0.477) {
          heights[i] -= 0.76
          heights[at(x + 1, y)] -= 0.36
          heights[at(x, y + 1)] -= 0.31
          heights[at(x - 1, y)] += 0.17
          heights[at(x, y - 1)] += 0.19
        }
      }
    }
  }
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const i = at(x, y)
      pixels[4 * i] = 127.5 + 100 * (heights[at(x - 1, y)] - heights[at(x + 1, y)])
      pixels[4 * i + 1] = 127.5 + 100 * (heights[at(x, y - 1)] - heights[at(x, y + 1)])
      pixels[4 * i + 2] = 128 + 128 * heights[i]
      pixels[4 * i + 3] = 255
    }
  }
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
  if (canvas) canvas.width = canvas.height = size
  const ctx = canvas?.getContext('2d')
  if (ctx) ctx.putImageData(new ImageData(pixels, size, size), 0, 0)
  const map = canvas && ctx ? new CanvasTexture(canvas) : new DataTexture(new Uint8Array(pixels.buffer), size, size)
  map.flipY = false
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

// The picture that is saved. The photo tour copies whatever canvas it is given; it is given this one, which takes the
// game's frame and develops it with the filter that is on. Off the page, and only there while photo mode is open.
import { developPixels, type Look } from './looks.ts'

export class Film {
  readonly canvas = document.createElement('canvas')
  private readonly source: HTMLCanvasElement

  constructor(source: HTMLCanvasElement) {
    this.source = source
    this.canvas.className = 'ebsn-film'
    source.after(this.canvas)
    this.fit()
  }

  /** As large as the game's picture, which changes with the phone turned and with a slow device. */
  fit(): void {
    const { width, height } = this.source
    if (this.canvas.width !== width) this.canvas.width = width
    if (this.canvas.height !== height) this.canvas.height = height
  }

  /** `draw` puts a frame on the game's canvas, which keeps nothing once this call is over. */
  expose(draw: () => void, look: Look): void {
    draw()
    const { width: w, height: h } = this.canvas
    const c = this.canvas.getContext('2d', { alpha: false, willReadFrequently: true })
    if (!c) throw new Error('No picture to take')
    c.drawImage(this.source, 0, 0, w, h)
    if (look.id === 'none') return
    const picture = c.getImageData(0, 0, w, h)
    developPixels(picture.data, w, h, look)
    c.putImageData(picture, 0, 0)
  }

  dispose(): void {
    // (phones count canvases against a small allowance: give this one back now)
    this.canvas.width = this.canvas.height = 0
    this.canvas.remove()
  }
}

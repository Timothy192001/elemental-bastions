// One-tap pictures: draws the scene, copies the canvas in the same breath (the game's canvas keeps nothing once the
// frame is over), writes the city's name into the corner, and hands the PNG to the phone's share sheet or saves it.

export interface SnapshotOptions {
  canvas: HTMLCanvasElement
  /** Draws one frame to the canvas, now. */
  render: () => void
  /** Written small in the bottom left corner; left out, the picture is bare. */
  title?: string
  subtitle?: string
  /** Its colour, as CSS. */
  accent?: string
}

/** The picture as a PNG of the canvas's own size. Rejects if the page could not make one. */
export function captureSnapshot(o: SnapshotOptions): Promise<Blob> {
  return new Promise((done, fail) => {
    const { canvas } = o
    const copy = canvas.ownerDocument.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const c = copy.getContext('2d', { alpha: false })
    if (!c || !copy.width || !copy.height) return fail(new Error('No picture to take'))
    o.render()
    c.drawImage(canvas, 0, 0)
    if (o.title) stamp(c, o.title, o.subtitle, o.accent)
    copy.toBlob((b) => {
      // (phones count canvases against a small allowance: give this one back now)
      copy.width = copy.height = 0
      if (b) done(b)
      else fail(new Error('The picture could not be made'))
    }, 'image/png')
  })
}

function stamp(c: CanvasRenderingContext2D, title: string, subtitle = '', accent = '#d9b45b'): void {
  const { width: w, height: h } = c.canvas
  const u = Math.min(w, h) / 100
  const x = u * 5
  const y = h - u * 5
  const face = '"Avenir Next","Segoe UI",system-ui,sans-serif'
  const most = w - x * 2
  const shade = c.createLinearGradient(0, h - u * 24, 0, h)
  shade.addColorStop(0, 'rgba(12,10,8,0)')
  shade.addColorStop(1, 'rgba(12,10,8,.55)')
  c.fillStyle = shade
  c.fillRect(0, h - u * 24, w, u * 24)
  c.textBaseline = 'alphabetic'
  c.fillStyle = accent
  c.fillRect(x, y - u * 8.6, u * 0.5, u * 8.9)
  c.fillStyle = '#f7eed8'
  c.font = `600 ${u * 4.6}px ${face}`
  c.fillText(title, x + u * 2, y - u * 4.2, most)
  if (!subtitle) return
  c.fillStyle = 'rgba(247,238,216,.82)'
  c.font = `500 ${u * 2.8}px ${face}`
  c.fillText(subtitle, x + u * 2, y, most)
}

/** `Flame Bastion` on 3 May 2027 at 14:05:09: `flame-bastion-20270503-140509.png`. */
export function snapshotName(city: string, now: Date): string {
  const two = (v: number): string => String(v).padStart(2, '0')
  const slug = city.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`
  return `${slug || 'city'}-${day}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.png`
}

export type SnapshotEnd = 'shared' | 'saved' | 'cancelled'

/** Gives the picture to the player: the share sheet on a touch device that takes files, a download everywhere else. */
export async function deliverSnapshot(blob: Blob, name: string, title: string): Promise<SnapshotEnd> {
  const file = new File([blob], name, { type: 'image/png' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // refused (the tap was too long ago): save it instead
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  // (in the page for older browsers; the click must not reach the game)
  a.style.display = 'none'
  a.addEventListener('click', (e) => e.stopPropagation())
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return 'saved'
}

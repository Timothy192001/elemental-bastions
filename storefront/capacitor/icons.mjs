// The icon (the game's own gold star, public/icons) at every size the stores and systems want, drawn from its corners,
// so nothing is scaled up and no picture tool is needed. app.mjs calls it; for the stores' own forms:
//   node storefront/capacitor/icons.mjs store [folder]      icon-1024.png, icon-512.png
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

const DARK = [0x14, 0x11, 0x0e]
const GOLD = [0xe2, 0xb8, 0x4a]
// the star's corners in public/icons/icon-512.png, from its middle, as shares of the width
const STAR = [[256, 102], [297, 211], [412, 215], [322, 288], [353, 398], [256, 336], [159, 398], [190, 288], [100, 215], [215, 211]]
  .map(([x, y]) => [(x - 256) / 512, (y - 256) / 512])

function inStar(x, y) {
  let inside = false
  for (let i = 0, j = STAR.length - 1; i < STAR.length; j = i++) {
    const [ax, ay] = STAR[i]
    const [bx, by] = STAR[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

/**
 * A .png. `star`: how wide the icon's square is, as a share of the shorter side. `ground`: 'square', 'round' or 'none'
 * (see-through). Without see-through parts it has no alpha channel, as Apple asks for.
 */
export function png(w, h, { star = 1, ground = 'square' } = {}) {
  const alpha = ground !== 'square'
  const n = alpha ? 4 : 3
  const rows = Buffer.alloc(h * (1 + w * n))
  const side = Math.min(w, h)
  const S = 4 // samples a side of each pixel
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = (x + 0.5 - w / 2) / (side * star)
      const cy = (y + 0.5 - h / 2) / (side * star)
      let gold = 0
      let on = 0
      const near = Math.abs(cx) < 0.33 && Math.abs(cy) < 0.33
      if (near || ground === 'round') {
        for (let s = 0; s < S * S; s++) {
          const px = (x + ((s % S) + 0.5) / S - w / 2) / side
          const py = (y + (Math.floor(s / S) + 0.5) / S - h / 2) / side
          if (near && inStar(px / star, py / star)) gold++
          if (px * px + py * py < 0.25) on++
        }
      }
      const g = gold / (S * S)
      const at = y * (1 + w * n) + 1 + x * n
      for (let c = 0; c < 3; c++) rows[at + c] = Math.round(ground === 'none' ? GOLD[c] : DARK[c] + (GOLD[c] - DARK[c]) * g)
      if (alpha) rows[at + 3] = Math.round(255 * (ground === 'none' ? g : on / (S * S)))
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0)
  head.writeUInt32BE(h, 4)
  head.set([8, alpha ? 6 : 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

const sizeOf = (file, read) => ((b) => [b.readUInt32BE(16), b.readUInt32BE(20)])(read(file))

/** Draw over every icon and splash picture of the native projects, each at the size it has. */
export function drawInto(platform, root, read) {
  const base = platform === 'ios' ? join(root, 'ios/App/App/Assets.xcassets') : join(root, 'android/app/src/main/res')
  let n = 0
  const made = new Map()
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const at = join(dir, f)
      if (statSync(at).isDirectory()) walk(at)
      else if (f.endsWith('.png')) {
        const [w, h] = sizeOf(at, read)
        // (Android cuts an adaptive icon to its middle two thirds; a splash shows a small star)
        const how = /splash/i.test(f) ? { star: 0.4 } : /foreground/.test(f) ? { star: 0.72, ground: 'none' } : /round/.test(f) ? { ground: 'round' } : {}
        const key = JSON.stringify([w, h, how])
        if (!made.has(key)) made.set(key, png(w, h, how))
        writeFileSync(at, made.get(key))
        n++
      }
    }
  }
  if (existsSync(base)) walk(base)
  return n
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = resolve(process.argv[3] ?? 'store-icons')
  mkdirSync(dir, { recursive: true })
  for (const s of [1024, 512]) writeFileSync(join(dir, `icon-${s}.png`), png(s, s))
  console.log(`icon-1024.png and icon-512.png are in ${dir}`)
}

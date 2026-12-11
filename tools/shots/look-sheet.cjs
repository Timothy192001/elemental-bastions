// Contact sheet for look spots (look-and-move plan, Step 2.4): lays pictures out in a grid with their names, in a
// blank browser page's canvas (no new npm dependencies), and saves one JPG under the size cap.
// As a script: node look-sheet.cjs <out.jpg> <title> <picture.jpg>...
const fs = require('fs')
const path = require('path')

const MAX_KB = 390

async function sheet(browser, pictures, out, title) {
  const page = await browser.newPage()
  const items = pictures.map((p) => ({ name: p.name, src: 'data:image/jpeg;base64,' + fs.readFileSync(p.file).toString('base64') }))
  const dataUrl = await page.evaluate(async ({ items, title, maxBytes }) => {
    const imgs = await Promise.all(items.map((it) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = it.src })))
    const cols = Math.min(4, items.length)
    const rows = Math.ceil(items.length / cols)
    const cellW = 480
    const cellH = Math.round(cellW * (imgs[0].height / imgs[0].width))
    const pad = 6
    const top = 34
    const lab = 20
    const c = document.createElement('canvas')
    c.width = cols * (cellW + pad) + pad
    c.height = top + rows * (cellH + lab + pad) + pad
    const g = c.getContext('2d')
    g.fillStyle = '#1b1b1b'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#eee'
    g.font = '600 18px sans-serif'
    g.fillText(title, pad + 2, 23)
    g.font = '14px sans-serif'
    imgs.forEach((img, k) => {
      const x = pad + (k % cols) * (cellW + pad)
      const y = top + Math.floor(k / cols) * (cellH + lab + pad)
      g.fillStyle = '#ccc'
      g.fillText(items[k].name, x + 2, y + 15)
      g.drawImage(img, x, y + lab, cellW, cellH)
    })
    // lower the JPG quality until the sheet fits the size cap (base64 is 4/3 of the bytes)
    let q = 0.86
    let url = c.toDataURL('image/jpeg', q)
    while (url.length * 0.75 > maxBytes && q > 0.35) {
      q -= 0.08
      url = c.toDataURL('image/jpeg', q)
    }
    return url
  }, { items, title, maxBytes: MAX_KB * 1024 })
  await page.close()
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, buf)
  return Math.round(buf.length / 1024)
}

module.exports = { sheet }

if (require.main === module) {
  const [out, title, ...files] = process.argv.slice(2)
  const { chromium } = require('playwright')
  ;(async () => {
    const b = await chromium.launch()
    const kb = await sheet(b, files.map((f) => ({ name: path.basename(f, path.extname(f)), file: f })), out, title || '')
    console.log(out, kb, 'KB')
    await b.close()
  })()
}

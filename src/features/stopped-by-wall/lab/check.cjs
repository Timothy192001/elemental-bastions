// Is a sprint into a wall at home caught in the built game (npm run build first)? PASS / FAIL, about a minute, most of it loading.
//   node src/features/stopped-by-wall/lab/check.cjs
// env: OWN (flame | stone | tide | gale), ROOT=<folder> (dist; a build from before shows what it was),
// OUT=<folder> for a film strip from the side and the page as it is played at 844x390 and 390x844.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', ROOT = 'dist', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 300, height: 300 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the hero's bones are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** how far each palm is off the wall at x = `face` (m) */
    window.__palms = (face) => {
      for (const s of scenes) {
        const hero = s.children.find((o) => o.name.startsWith('base-hero-'))
        if (hero) return ['middle_01_l', 'middle_01_r'].map((n) => { const b = hero.getObjectByName(n); b.updateWorldMatrix(true, false); return +(b.matrixWorld.elements[12] - face).toFixed(3) })
      }
      return null
    }
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.openCity())
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await B(() => {
    const H = window.__bastions
    for (const b of document.querySelectorAll('button')) if (/Skip guide/.test(b.textContent)) b.click()
    H.cityHold(true)
    /** `n` steps of 1/30 s, a picture from the side every `every`th */
    window.__steps = (n, every = 0) => {
      const c = document.querySelector('.ebct-root > canvas')
      const w = 260
      const sheet = document.createElement('canvas')
      sheet.width = w * (every ? Math.ceil(n / every) : 1)
      sheet.height = w
      const rows = []
      for (let i = 0; i < n; i++) {
        const a = H.cityInfo().at
        const look = every > 0 && i % every === 0
        if (look) H.cityView([a.x + 0.15, a.y + 1.3, a.z + 2.2], [a.x - 0.05, a.y + 0.95, a.z])
        H.cityRun(1 / 30 - 1e-6, look)
        if (look) {
          const q = Math.min(c.width, c.height)
          sheet.getContext('2d').drawImage(c, (c.width - q) / 2, (c.height - q) / 2, q, q, (i / every) * w, 0, w - 2, w)
          H.cityView(null)
        }
        const b = H.cityInfo().at
        rows.push({ v: +(Math.hypot(b.x - a.x, b.z - a.z) * 30).toFixed(2), x: b.x, palms: window.__palms(-37.26) })
      }
      return { rows, strip: every ? sheet.toDataURL('image/jpeg', 0.92) : '' }
    }
  })
  // west, over open ground, to the wall: its foot stops them at x = -37 (the walker is 0.4 m wide), its face is 0.26 m further back
  const go = async (keys, x = -28) => {
    for (const k of ['w', 'Shift']) await page.keyboard.up(k)
    await B((x) => { window.__bastions.cityWarp(x, 23.6, -Math.PI / 2); window.__bastions.cityRun(0.6, false) }, x)
    for (const k of keys) await page.keyboard.down(k)
  }
  await go(['w', 'Shift'])
  const { rows } = await B(() => window.__steps(75))
  const top = Math.max(...rows.map((r) => r.v))
  const met = rows.findIndex((r, i) => i > 30 && r.v < 0.3)
  const on = rows.slice(met, met + 10)
  const off = rows[74]
  say('the sprint is as fast as ever', Math.abs(top - 7.2) < 0.1, `${top} m/s`)
  say('they brake before the stone', rows[met - 2].v < 4.5, rows.slice(met - 8, met + 2).map((r) => r.v).join(' '))
  say('they end where they did', Math.abs(off.x + 36.6) < 0.02, off.x.toFixed(3))
  say('both palms are on it', on.some((r) => r.palms.every((p) => p > 0 && p < 0.12)), JSON.stringify(on.map((r) => r.palms)))
  say('and come off again', off.palms.every((p) => p > 0.2), JSON.stringify(off.palms))
  // a walk into it is as it was: nobody puts their hands up
  await go(['w'], -35.6)
  const slow = await B(() => window.__steps(50))
  say('a walk is 1.60 m/s and just stops', Math.abs(slow.rows[8].v - 1.6) < 0.03 && slow.rows.slice(30).every((r) => r.palms.every((p) => p > 0.2)), `${slow.rows[8].v} m/s`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await go(['w', 'Shift'])
    const strip = await B((n) => { window.__steps(n); return window.__steps(24, 2).strip }, met - 7)
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await go(['w', 'Shift'])
      await B((n) => { window.__steps(n); window.__bastions.cityRun(0, true) }, met + 4)
      await page.screenshot({ path: path.join(OUT, `page-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

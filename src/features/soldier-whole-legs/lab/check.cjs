// Do the soldiers of the built game stand on whole legs, near and far (npm run build first)? PASS / FAIL, half a minute.
// env: ROOT=<folder> (dist; an older build fails), OUT=<folder> for a picture of an Attack siege as it is played (a minute more):
// OWN=flame FOE=stone SIZE=390x844. Run no more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { ROOT = 'dist', OUT, OWN = 'flame', FOE = 'stone', SIZE = '390x844' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 105, height: 49 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript((own) => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.crowdInfo().baked.length === 4, null, { polling: 300 })
  // how much surface each soldier has at the shins, 20 to 40 cm up, in the stance
  const shins = await page.evaluate(() => {
    const crowd = window.__bastions.debug().scene.children.find((o) => o.name === 'crowd')
    const half = (v) => (v >> 15 ? -1 : 1) * (v & 0x7c00 ? 2 ** (((v >> 10) & 31) - 15) * (1 + (v & 1023) / 1024) : (2 ** -14 * (v & 1023)) / 1024)
    const out = {}
    for (const m of crowd.children) {
      const vid = m.geometry.attributes.aVid
      if (!vid || m.material.name === 'coat') continue
      const { data } = m.material.userData.vat.uVatPos.value.image
      const at = (i) => [0, 1, 2].map((k) => half(data[vid.getX(i) * 4 + k]))
      const ix = m.geometry.index.array
      const who = m.name.split('-').slice(1, 3).join(' ')
      out[who] ??= 0
      for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [at(ix[i]), at(ix[i + 1]), at(ix[i + 2])]
        const y = (a[1] + b[1] + c[1]) / 3
        if (y < 0.2 || y > 0.4) continue
        const [u, v] = [b.map((n, k) => n - a[k]), c.map((n, k) => n - a[k])]
        out[who] += 5000 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
      }
    }
    return out
  })
  for (const el of ['fire', 'water', 'earth', 'air']) say(`${el}: a far soldier has the shins of a near one`, shins[`${el} far`] > 0.98 * shins[`${el} near`], `${Math.round(shins[`${el} far`])} of ${Math.round(shins[`${el} near`])} cm2`)
  if (OUT) {
    await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [OWN, FOE])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    await page.evaluate(() => { const H = window.__bastions; H.freezeSim(true); H.setHealth(1); H.playOut(9, 1 / 20); H.setHealth(1) })
    const [width, height] = SIZE.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)) })
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `siege-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

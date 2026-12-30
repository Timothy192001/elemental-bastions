// Does a sprint at home run out in the built game (npm run build first)? PASS / FAIL, about a minute, most of it loading.
//   node src/features/sprint-run-out/lab/check.cjs
// env: OWN (stone | flame | tide | gale), ROOT=<folder> (dist; a build from before shows what it was),
// OUT=<folder> for a film strip from the side and the page as it is played at 844x390 and 390x844.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'stone', ROOT = 'dist', OUT } = process.env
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
  const page = await browser.newPage({ viewport: { width: 240, height: 240 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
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
    window.__run = (s) => H.cityRun(s, false)
    /** 1/30 s steps from here on: the metres of each (`film`: with a look from the side at every other one) */
    window.__steps = (n, film) => {
      const c = document.querySelector('.ebct-root > canvas')
      const sheet = document.createElement('canvas')
      const w = 220
      sheet.width = w * 12
      sheet.height = w
      const way = []
      for (let i = 0; i < n; i++) {
        const a = H.cityInfo().at
        // (a pinned look is taken up in a step, and seen in the picture after it)
        const look = film && i % 2 === 0 && i < 24
        if (look) H.cityView([a.x + 2.6, a.y + 1.1, a.z], [a.x, a.y + 0.9, a.z])
        H.cityRun(1 / 30 - 1e-6, look)
        if (look) {
          const q = Math.min(c.width, c.height)
          sheet.getContext('2d').drawImage(c, (c.width - q) / 2, (c.height - q) / 2, q, q, (i / 2) * w, 0, w - 2, w)
          H.cityView(null)
        }
        const b = H.cityInfo().at
        way.push(+Math.hypot(b.x - a.x, b.z - a.z).toFixed(3))
      }
      return { way, strip: film ? sheet.toDataURL('image/jpeg', 0.92) : '' }
    }
  })
  /** away from the gate up the middle of the yard */
  const go = async (keys, seconds) => {
    await B(() => { window.__bastions.cityWarp(0, 14, Math.PI); window.__run(0.6) })
    for (const k of keys) await page.keyboard.down(k)
    await B((s) => window.__run(s), seconds)
  }
  const stop = async (keys, film) => {
    for (const k of keys) await page.keyboard.up(k)
    return B((f) => window.__steps(40, f), film)
  }
  const sum = (l) => l.reduce((a, b) => a + b, 0)
  const time = (l) => l.filter((d) => d > 0.004).length / 30

  await go(['w', 'Shift'], 1.9)
  const top = (await B(() => window.__steps(1, false))).way[0] * 30
  const ran = await stop(['w', 'Shift'], !!OUT)
  say('the sprint is as fast as ever', Math.abs(top - 7.2) < 0.15, `${top.toFixed(2)} m/s`)
  say('it runs out over some steps', sum(ran.way) > 2 && sum(ran.way) < 3, `${sum(ran.way).toFixed(2)} m in ${time(ran.way).toFixed(2)} s`)
  say('it only ever slows down', ran.way.every((d, i) => i === 0 || d <= ran.way[i - 1] + 0.004), JSON.stringify(ran.way.slice(0, 24)))

  await go(['w'], 1.5)
  const pace = (await B(() => window.__steps(1, false))).way[0] * 30
  const walked = await stop(['w'], false)
  say('the walk is 1.60 m/s and stops at once', Math.abs(pace - 1.6) < 0.03 && sum(walked.way) < 0.12, `${pace.toFixed(2)} m/s, ${sum(walked.way).toFixed(2)} m in ${time(walked.way).toFixed(2)} s`)

  // the stick has them back in the middle of it
  await go(['w', 'Shift'], 1.9)
  for (const k of ['w', 'Shift']) await page.keyboard.up(k)
  await B(() => window.__run(0.2))
  const z = await B(() => window.__bastions.cityInfo().at.z)
  await page.keyboard.down('s')
  await B(() => window.__run(0.5))
  const back = (await B(() => window.__bastions.cityInfo().at.z)) - z
  await page.keyboard.up('s')
  say('the stick turns them round at once', back > 0, `${back.toFixed(2)} m the other way half a second later`)

  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(ran.strip.split(',')[1], 'base64'))
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await go(['w', 'Shift'], 1.9)
      for (const k of ['w', 'Shift']) await page.keyboard.up(k)
      await B(() => { window.__run(0.3); window.__bastions.cityRun(0, true) })
      await page.screenshot({ path: path.join(OUT, `page-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

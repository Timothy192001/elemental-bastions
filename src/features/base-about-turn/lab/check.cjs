// Turning round at home in the built game (npm run build first): PASS / FAIL, about a minute, most of it loading.
//   node src/features/base-about-turn/lab/check.cjs
// env: OWN (flame | stone | tide | gale), ROOT=<folder> (dist; a build from before shows what it was),
// OUT=<folder> for film strips from the side and the page as it is played at 844x390 and 390x844. Run no more than two at once.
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN}:`, what, more) }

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
    // (three.js tells its developer tools of each scene that is made: that is how the drawn hero is found)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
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
    const STEP = 1 / 30 - 1e-6
    const find = () => {
      const a = H.cityInfo().at
      for (const s of window.__scenes) {
        let hero = null
        s.traverse((o) => { if (/^base-hero-/.test(o.name) && Math.hypot(o.position.x - a.x, o.position.z - a.z) < 0.05) hero = o })
        if (hero) return hero
      }
      return null
    }
    window.__run = (s) => H.cityRun(s, false)
    /** `n` steps of 1/30 s from here on, a picture (`film`) of each of the first twelve */
    window.__steps = (n, film) => {
      const hero = find()
      if (!hero) return null
      const boots = ['ball_l', 'ball_r'].map((b) => hero.getObjectByName(b))
      const at = () => boots.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13] - hero.position.y, e[14]] })
      const c = document.querySelector('.ebct-root > canvas')
      const sheet = document.createElement('canvas')
      const w = 220
      sheet.width = w * 12
      sheet.height = w
      let [askew, slid, sum] = [0, 0, 0]
      let was = at()
      const speeds = []
      for (let i = 0; i < n; i++) {
        const a = H.cityInfo().at
        const look = film && i < 12
        if (look) H.cityView([a.x + 2.6, a.y + 1.1, a.z], [a.x, a.y + 0.9, a.z])
        H.cityRun(STEP, look)
        if (look) {
          const q = Math.min(c.width, c.height)
          sheet.getContext('2d').drawImage(c, (c.width - q) / 2, (c.height - q) / 2, q, q, i * w, 0, w - 2, w)
          H.cityView(null)
        }
        const b = H.cityInfo().at
        const [mx, mz] = [b.x - a.x, b.z - a.z]
        const far = Math.hypot(mx, mz)
        const off = Math.atan2(mx, mz) - hero.rotation.y
        if (far > 1e-3 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > 0.6) askew += far
        const now = at()
        const by = now.map((p, k) => Math.hypot(p[0] - was[k][0], p[2] - was[k][2]))
        const low = now[0][1] < now[1][1] ? 0 : 1
        if (now[low][1] < 0.1) slid += by[low]
        was = now
        speeds.push(far * 30)
        sum += far
      }
      const back = Math.abs(Math.atan2(Math.sin(hero.rotation.y), Math.cos(hero.rotation.y)))
      return { askew, slid, sum, speeds, back, strip: film ? sheet.toDataURL('image/jpeg', 0.92) : '' }
    }
  })
  /** Up the yard with these keys (none: standing), then with those. The camera looks along the way they set out. */
  const turn = async (before, after, seconds, film) => {
    await B(() => { window.__bastions.cityWarp(0, 14, Math.PI); window.__run(0.6) })
    for (const k of before) await page.keyboard.down(k)
    await B((s) => window.__run(s), seconds)
    for (const k of before) if (!after.includes(k)) await page.keyboard.up(k)
    for (const k of after) if (!before.includes(k)) await page.keyboard.down(k)
    const got = await B((f) => window.__steps(30, f), film)
    for (const k of after) await page.keyboard.up(k)
    return got
  }
  const cases = [['a walk', ['w'], ['s'], 1.6, 0.8], ['standing', [], ['s'], 1.6, 0.6], ['a sprint', ['w', 'Shift'], ['s', 'Shift'], 7.2, 1.1]]
  for (const [name, a, b, pace, most] of cases) {
    // (where in the stride it begins is chance: four of them)
    const all = []
    for (let i = 0; i < 4; i++) all.push(await turn(a, b, 1.5 + i * 0.13, !!OUT && i === 0))
    if (all.some((r) => !r)) { say(`the hero is found`, false); continue }
    const mean = (k) => all.reduce((n, r) => n + r[k], 0) / all.length
    say(`out of ${name} they go the way they face`, mean('askew') < 0.05, `${(mean('askew') * 100).toFixed(0)} cm askew`)
    say(`out of ${name} the boots stand`, mean('slid') < most, `${(mean('slid') * 100).toFixed(0)} cm slid`)
    say(`out of ${name} they come round to full speed`, all.every((r) => Math.abs(r.speeds.at(-1) - pace) < 0.1 && r.back < 0.1), `${all[0].speeds.at(-1).toFixed(2)} m/s`)
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, `strip-${OWN}-${name.split(' ').pop()}.jpg`), Buffer.from(all[0].strip.split(',')[1], 'base64'))
    }
  }
  if (OUT) for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await B(() => { window.__bastions.cityWarp(0, 14, Math.PI); window.__run(0.6) })
    await page.keyboard.down('w')
    await B(() => window.__run(1.5))
    await page.keyboard.up('w')
    await page.keyboard.down('s')
    await B(() => { window.__run(0.17); window.__bastions.cityRun(0, true) })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    await page.keyboard.up('s')
  }
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

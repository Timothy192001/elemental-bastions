// The hero's face in the Base's emotes, in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the
// game loading. Each emote is picked in the page's own menu, and the vertices of the drawn head are compared with the calm
// face: how far mouth and brows move, how far the lashes come down, and that all of it goes back.
//   node src/features/emote-faces/lab/check.cjs
// env: OWN=flame|tide|stone|gale, ONLY=<number on the wheel>, SIZE=844x390 (or 390x844) for the page, OUT=<folder> for pictures
//   (the page, and the face close up), ROOT=dist (a build from before fails)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', SIZE = '844x390', ROOT = 'dist', ONLY, OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
/** [on the wheel, its name, the seconds looked at] */
const LOOKS = [[1, 'bow', [1.2, 2.35]], [2, 'salute', [0.6, 1.4, 2.35]], [4, 'flex', [0.9, 1.3, 2.6]],
  [5, 'own', OWN === 'tide' ? [0.7, 1.7, 2.9] : OWN === 'gale' ? [0.6, 1.8, 2.8] : [0.75, 1.32, 2.2]]].filter((l) => !ONLY || l[0] === +ONLY)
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
const say = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${OWN} ${SIZE}:`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small but for the pictures: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript((own) => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn body is found)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(() => void window.__bastions.openCity())
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
  await page.waitForTimeout(500)
  await B(() => {
    const H = window.__bastions
    H.cityHold(true)
    H.cityRun(1 / 30)
    let hero
    for (const s of window.__scenes) s.traverse((o) => { if (o.name.startsWith?.('base-hero-')) hero = o })
    // the vertices of the drawn head that the face moves: theirs alone are written anew while the game runs
    const all = []
    hero.traverse((o) => {
      const p = o.isSkinnedMesh && o.geometry.attributes.position
      if (p && p.usage === 35048) for (let i = 0; i < p.count; i++) all.push([p, i])
    })
    const read = (l) => l.map(([p, i]) => [p.getX(i), p.getY(i), p.getZ(i)])
    // a few blinks tell where the lids are, and by them the brows and the mouth
    const first = read(all)
    const low = first.map((v) => v[1])
    const high = first.map((v) => v[1])
    for (let i = 0; i < 300; i++) {
      H.cityRun(1 / 30)
      all.forEach(([p, k], n) => { const y = p.getY(k); if (y < low[n]) low[n] = y; if (y > high[n]) high[n] = y })
    }
    const mean = (l) => l.reduce((n, v) => n + v, 0) / l.length
    const lids = all.map((_, n) => n).filter((n) => high[n] - low[n] > 0.004)
    const eye = mean(lids.map((n) => high[n]))
    const is = new Set(lids)
    const band = (a, b) => all.map((_, n) => n).filter((n) => !is.has(n) && high[n] - low[n] < 5e-4 && first[n][2] > 0 && high[n] > eye + a && high[n] < eye + b)
    const of = { lids, brows: band(0.008, 0.04), mouth: band(-0.12, -0.045) }
    const calm = first.map((v, n) => [v[0], high[n], v[2]])
    window.__face = () => {
      const far = (k) => 1000 * of[k].reduce((m, n) => { const [p, i] = all[n]; return Math.max(m, Math.hypot(p.getX(i) - calm[n][0], p.getY(i) - calm[n][1], p.getZ(i) - calm[n][2])) }, 0)
      return { mouth: far('mouth'), brows: far('brows'), lids: 1000 * mean(of.lids.map((n) => calm[n][1] - all[n][0].getY(all[n][1]))) }
    }
    window.__sizes = [of.mouth.length, of.brows.length, of.lids.length]
    // (the hook goes on by a thirtieth of a second at least, each time it is asked)
    window.__run = (s) => { let far = { mouth: 0, brows: 0 }; for (let i = 0; i < Math.round(s * 30); i++) { H.cityRun(1 / 30); if (i % 2) continue; const f = window.__face(); far = { mouth: Math.max(far.mouth, f.mouth), brows: Math.max(far.brows, f.brows) } } return far }
    // the head from the front, wherever the emote has it
    const head = hero.getObjectByName('Head')
    window.__near = (d) => {
      head.updateWorldMatrix(true, false)
      const e = head.matrixWorld.elements
      const yaw = Math.atan2(e[8], e[10])
      H.cityView([e[12] + d * Math.sin(yaw), e[13] + 0.1, e[14] + d * Math.cos(yaw)], [e[12], e[13] + 0.09, e[14]])
      H.cityRun(1 / 30, true)
    }
    window.__hero = hero
    // (a few steps: the page's first hint goes, and so do the first steps' list)
    for (const type of ['keydown', 'keyup']) {
      document.dispatchEvent(new KeyboardEvent(type, { code: 'KeyW', key: 'w', bubbles: true }))
      H.cityRun(1.5)
    }
    ;[...document.querySelectorAll('button')].find((b) => b.offsetParent && /^[×✕]$/.test(b.textContent.trim()))?.click()
  })
  say('the drawn head was found', (await B(() => Math.min(...window.__sizes))) > 10, (await B(() => window.__sizes)).join(', '))
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  for (const [n, name, looks] of LOOKS) {
    // as a player does it: the menu, Emotes, and one off the wheel. (the page has to run by itself for that)
    await B(() => { window.__bastions.cityView(null); window.__bastions.cityHold(false) })
    await page.waitForTimeout(150)
    await B(() => document.querySelector('.eb-hud-menu-btn').click())
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((b) => /Emotes/.test(b.textContent) && b.offsetParent); b?.click(); return !!b }, null, { polling: 50 })
    await page.waitForFunction(() => document.querySelector('.ebem-layer')?.offsetParent, null, { polling: 50 })
    await B((n) => {
      window.__bastions.cityHold(true)
      for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { code: `Digit${n}`, key: `${n}`, bubbles: true }))
    }, n)
    // (they turn to the camera first, and the emote begins as that turn runs out: EMOTE in hero-emotes/performer.ts)
    await B(() => window.__bastions.cityView(null))
    const from = await B(() => {
      const r = window.__hero.rotation
      let t = 0
      for (let was = r.y; t < 0.75; was = r.y) {
        window.__bastions.cityRun(1 / 30)
        t += 1 / 30
        if (t > 0.07 && Math.abs(Math.atan2(Math.sin(r.y - was), Math.cos(r.y - was))) < 0.045) break
      }
      return t
    })
    let t = 0
    let far = { mouth: 0, brows: 0 }
    const rows = []
    for (const [i, at] of looks.entries()) {
      const f = await B((s) => window.__run(s), at - t)
      t = at
      far = { mouth: Math.max(far.mouth, f.mouth), brows: Math.max(far.brows, f.brows) }
      rows.push(await B(() => window.__face()))
      if (!OUT) continue
      await page.setViewportSize({ width, height })
      for (const [kind, d] of [['page', 0], ['near', 0.75]]) {
        await B((d) => { if (d) window.__near(d); else { window.__bastions.cityView(null); window.__bastions.cityRun(1 / 30, true) } }, d)
        t += 1 / 30
        await page.screenshot({ path: path.join(OUT, `${OWN}-${name}-${i}-${kind}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
      }
      await page.setViewportSize({ width: 200, height: 120 })
      await B(() => window.__bastions.cityView(null))
    }
    say(`${name}: the face takes part`, far.mouth > 1.2, `mouth and jaw by ${far.mouth.toFixed(1)} mm, brows by ${far.brows.toFixed(1)} mm, lids down ${rows.map((r) => r.lids.toFixed(1)).join(' / ')} mm at ${looks.join(' / ')} s (turned for ${from.toFixed(1)} s)`)
    await B(() => window.__run(1.6))
    const end = await B(() => window.__face())
    // (the mouth tells: the brows of somebody who only stands there go up and down by 2 mm of themselves, and did before)
    say(`${name}: and is calm again afterwards`, end.mouth < 0.3, `the mouth ${end.mouth.toFixed(2)} mm off`)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

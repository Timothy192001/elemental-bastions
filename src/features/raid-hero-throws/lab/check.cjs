// The hero's throws from the city's wall in the built game (`npm run build` first): PASS / FAIL, about two minutes, most of it
// the game loading. Reads the drawn hands and boots while each of the two throws is charged and let go.
//   node src/features/raid-hero-throws/lab/check.cjs
// env: FACTION=tide|flame|stone|gale, SIZE=844x390 (or 390x844), OUT=<folder> for a film strip and the page as it is played,
// ROOT=dist (a build from before fails: its hands hang at the hips)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION = 'tide', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${FACTION}: ${what}`, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 160, height: 160 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
    // (a page in full screen cannot be given another size)
    Element.prototype.requestFullscreen = async () => undefined
  }, FACTION)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B((f) => void window.__bastions.openCity(f, { quality: 'low' }), FACTION)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await B(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebwp-go')
  await B(() => document.querySelector('.ebwp-go').click())
  await page.waitForSelector('.ebwp', { state: 'detached' })
  const got = await B(() => {
    const H = window.__bastions
    H.cityHold(true)
    const raid = H.cityRaid()
    let scene = raid.group
    while (scene.parent) scene = scene.parent
    const hero = scene.children.find((o) => /^base-hero/.test(o.name))
    const bone = (n) => { const b = hero.getObjectByName(n); b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; const { x, y, z, yaw } = raid.hero; const [dx, dz] = [e[12] - x, e[14] - z]; return { up: e[13] - y, ahead: dx * Math.sin(yaw) + dz * Math.cos(yaw), x: e[12], z: e[14] } }
    const out = []
    for (const slot of [0, 1]) {
      for (let i = 0; i < 480; i++) H.cityRun(1 / 60, false)
      const rest = bone('hand_r')
      const [stoodL, stoodR] = [bone('ball_l'), bone('ball_r')]
      raid.walls.holdThrow(slot)
      for (let i = 0; i < 70; i++) H.cityRun(1 / 60, false)
      const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
      const stepped = apart(bone('ball_l'), stoodL)
      let slid = apart(bone('ball_r'), stoodR)
      const flew = raid.walls.shots.flying.filter((s) => s.spec.source === 'player').length
      raid.walls.letFly(slot)
      let hand = null
      for (let i = 0; i < 60 && !hand; i++) {
        H.cityRun(1 / 60, false)
        if (raid.walls.shots.flying.filter((s) => s.spec.source === 'player').length > flew) hand = bone('hand_r')
      }
      for (let i = 0; i < 20; i++) { H.cityRun(1 / 60, false); slid = Math.max(slid, apart(bone('ball_r'), stoodR)) }
      for (let i = 0; i < 180; i++) H.cityRun(1 / 60, false)
      out.push({ rest, hand, slid, stepped, after: bone('hand_r') })
    }
    return out
  })
  got.forEach((g, i) => {
    say(`throw ${i + 1} leaves a raised hand`, !!g.hand && g.hand.up > 1.45 && g.hand.ahead > 0.25, g.hand && `${g.hand.up.toFixed(2)} m up, ${g.hand.ahead.toFixed(2)} m ahead (at ease ${g.rest.up.toFixed(2)} m up)`)
    say(`throw ${i + 1}: the left boot steps out and the right one stays`, g.stepped > 0.15 && g.slid < 0.02, `${(g.stepped * 100).toFixed(0)} cm and ${(g.slid * 1000).toFixed(1)} mm`)
    say(`throw ${i + 1}: the arm hangs again afterwards`, Math.abs(g.after.up - g.rest.up) < 0.05, `${g.after.up.toFixed(2)} m up`)
  })
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 240, height: 300 })
    const url = await B(() => {
      const H = window.__bastions
      const raid = H.cityRaid()
      const sheet = document.createElement('canvas')
      sheet.width = 240 * 8
      sheet.height = 600
      const g = sheet.getContext('2d')
      const run = (n) => { for (let i = 0; i < n; i++) H.cityRun(1 / 60, false) }
      for (const slot of [0, 1]) {
        run(480)
        raid.walls.holdThrow(slot)
        ;[4, 40, 'go', 8, 6, 6, 8, 12, 24].reduce((n, step) => {
          if (step === 'go') { raid.walls.letFly(slot); return n }
          run(step)
          const { x, y, z, yaw } = raid.hero
          H.cityView([x + 3.3 * Math.sin(yaw + 1.2), y + 1.35, z + 3.3 * Math.cos(yaw + 1.2)], [x, y + 1.05, z])
          H.cityRun(0.0005, true)
          g.drawImage(document.querySelector('.ebct-root canvas'), n * 240, slot * 300, 240, 300)
          return n + 1
        }, 0)
      }
      H.cityView(null)
      return sheet.toDataURL('image/jpeg', 0.9)
    })
    fs.writeFileSync(path.join(OUT, `strip-${FACTION}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(() => { const H = window.__bastions; for (let i = 0; i < 480; i++) H.cityRun(1 / 60, false); H.cityRaid().walls.holdThrow(0); for (let i = 0; i < 50; i++) H.cityRun(1 / 60, false); H.cityRun(0.001, true) })
    await page.screenshot({ path: path.join(OUT, `page-${FACTION}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

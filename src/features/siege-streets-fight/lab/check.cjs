// The streets of a base the player attacks, in the built game (npm run build first): PASS / FAIL, about a minute and a half, most of
// it the game loading and the army running in.
//   OUT=<folder> node src/features/siege-streets-fight/lab/check.cjs
// env: OWN / FOE (flame / stone), SIZE=844x390 (the picture of the page), ROOT=dist (a build from before shows what it was),
//      OUT=<folder> for pictures from above and the page. Run no more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN} against ${FOE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|stay at home/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 3, turretLevel: 3 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const buttons = () => B(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility()).length)
  // the gate falls at once; the squads go in, and the army runs after them
  await B(() => {
    const H = window.__bastions
    const m = H.siegeMatch()
    H.advanceSim(1)
    m.strikeWall('gate', 1e6)
    // (nobody inside falls while they come: the fight that is looked at is a whole one)
    window.__keep = (s) => {
      for (let t = 0; t < s; t += 0.5) {
        H.setHealth(1)
        for (const u of m.inner ? m.inner.units : []) if (u.soldiers) u.hp = Math.max(u.hp, u.soldiers * u.each * 0.98)
        H.advanceSim(0.5)
      }
    }
  })
  const seen = []
  const army = () => B(() => { const i = window.__bastions.siegeInfo(); return { phase: i.phase, ...(i.followers.find((f) => f.id === 'large-attack-armies') || {}) } })
  for (let k = 0; k < 15; k++) {
    await B(() => window.__keep(2))
    seen.push(await army())
  }
  const streets = seen.map((s) => s.streets).filter((s) => s && s.inside >= 5)
  say('the army goes in with the squads', streets.length > 0, `${Math.max(0, ...streets.map((s) => s.inside))} of them`)
  say('they fight beside the squads', streets.some((s) => s.fighting >= s.inside / 3), JSON.stringify(streets.map((s) => `${s.fighting}/${s.inside}`)))
  say('they keep up with them', streets.length > 0 && streets.at(-1).gap < 9, `${streets.at(-1)?.gap} m`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 640, height: 400 })
    // from above: on the way in, at the first tower, and there two and four seconds later
    const strip = await B(async () => {
      const H = window.__bastions
      const m = H.siegeMatch()
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 640 * 4
      sheet.height = 400
      const g = sheet.getContext('2d')
      const squad = (what) => m.inner.units.find((q) => q.side === 'attacker' && q.soldiers && what(q))
      const fell = () => { m.inner.units = m.inner.units.filter((u) => u.side === 'attacker') }
      const looks = [(u) => u.doing === 'march', (u) => u.doing === 'fight']
      const got = []
      for (let i = 0; i < 4; i++) {
        // (the guards by the gate are gone)
        if (i === 0) fell()
        if (i < 2) for (let k = 0; k < 40 && !m.result && (k < 4 || !squad(looks[i])); k++) window.__keep(0.5)
        else window.__keep(2)
        const u = squad(looks[Math.min(i, 1)]) || squad(() => true)
        got.push(`${u.doing} ${u.target}`)
        const [x, z] = [-u.x, -u.z]
        H.pinCamera([x + 5, 6.5, z - 8], [x, 0.6, z + 1])
        for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r))
        H.frameCost(1, false)
        g.drawImage(c, 640 * i, 0, 638, 400)
      }
      H.pinCamera(null)
      return { got, url: sheet.toDataURL('image/jpeg', 0.9) }
    })
    console.log('filmed:', strip.got.join(', '))
    fs.writeFileSync(path.join(OUT, `streets-${OWN}.jpg`), Buffer.from(strip.url.split(',')[1], 'base64'))
    // the page as it is played: the hero behind the foremost squad
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      const u = H.siegeMatch().inner.units.filter((q) => q.side === 'attacker' && q.soldiers).sort((p, q) => (q.doing === 'fight') - (p.doing === 'fight') || p.z - q.z)[0]
      const yaw = u.yaw + Math.PI
      H.hold({ yaw })
      H.warp(-u.x - Math.sin(yaw) * 6, -u.z - Math.cos(yaw) * 6)
      window.__keep(1)
      H.freezeSim(true)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  console.log('buttons on the page:', await buttons())
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

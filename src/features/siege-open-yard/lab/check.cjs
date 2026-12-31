// The middle of the yard of a base siege in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game
// loading. The siege stands still; the hero runs through the middle from four sides and throws a move across it.
//   OUT=<folder> node src/features/siege-open-yard/lab/check.cjs
// env: SIDE=defender|attacker, OWN / FOE (stone / flame), MOVE=slab-shot (one of OWN's that flies), SIZE=844x390 (the picture of the
//      page), ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'defender', OWN = 'stone', FOE = 'flame', MOVE = 'slab-shot', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, { wallLevel: 3, turretLevel: 3 }), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const got = await page.evaluate((move) => {
    const H = window.__bastions
    H.filmLook(true)
    H.advanceSim(0.5)
    const m = H.siegeMatch()
    m.step = () => {} // (nobody marches, nobody strikes)
    /** at rest there (whoever is moved keeps their speed, so: to a halt first) */
    const stand = (x, z, yaw) => {
      H.setHealth(1)
      H.hold({ yaw })
      H.advanceSim(0.6)
      H.warp(x, z)
      H.advanceSim(0.1)
    }
    /** two seconds of sprint from 7 m before the middle: how far past it the hero is then, and how far they left their line (m) */
    const runs = [0, 1, 2, 3].flatMap((side) => [-1, -0.4, 0].map((off) => {
      const yaw = (side * Math.PI) / 2
      const [s, c] = [Math.round(Math.sin(yaw)), Math.round(Math.cos(yaw))]
      stand(-7 * s + (c && off), -7 * c + (s && off), yaw)
      const line = m.hero.x * c - m.hero.z * s
      H.hold({ yaw, forward: 1, sprint: true })
      let aside = 0
      for (let k = 0; k < 40; k++) {
        H.advanceSim(0.05)
        if (m.hero.x * s + m.hero.z * c < 3) aside = Math.max(aside, Math.abs(m.hero.x * c - m.hero.z * s - line))
      }
      return { to: side * 90, off, past: +(m.hero.x * s + m.hero.z * c).toFixed(1), aside: +aside.toFixed(2) }
    }))
    // somebody to strike on the other side
    const { heroTargets, strikeAt } = m
    let hit = 0
    const foe = { id: 4242, x: 0, z: 5, r: 0.5, tall: 1.8, thing: false }
    m.heroTargets = () => [foe]
    m.strikeAt = (_side, id, damage) => { if (id === foe.id) hit += damage; return id === foe.id }
    stand(0, -5, 0)
    H.trial2Force('me', move, true)
    H.advanceSim(2.5)
    Object.assign(m, { heroTargets, strikeAt })
    H.hold({})
    return { solid: H.nearestWall(0, 0), runs, hit }
  }, MOVE)
  const held = got.runs.filter((r) => r.past < 1 || r.aside > 0.3)
  say('the hero runs through the middle of the yard', !held.length, `${held.length} of ${got.runs.length} runs are stopped or pushed aside: ${JSON.stringify(got.runs)}`)
  say(`${MOVE} reaches whoever stands on the other side`, got.hit > 0, `${got.hit.toFixed(1)} damage`)
  console.log('the nearest thick solid to the middle:', JSON.stringify(got.solid))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    // a sprint from the gate toward the Citadel, two seconds in
    await page.evaluate(async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      H.warp(0, -14)
      H.playOut(0.6)
      H.hold({ yaw: 0, forward: 1, sprint: true })
      H.playOut(2.2)
      H.freezeSim(true)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `${SIDE}-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

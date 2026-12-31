// Special moves among the enemy's ranks in the built game (npm run build first): PASS / FAIL, about a minute, most of it loading.
// The hero is put before the enemy's ranks and throws MOVES one after the other.
//   OUT=<folder> node src/features/siege-moves-land/lab/check.cjs
// env: OWN / FOE (tide / flame), MOVES=tidal-rush,frost-nova (OWN's), AT=<seconds into the first move for the picture>, SIZE=844x390,
//      X / Z (from the middle; from the wall: before the last line of the field), ROOT=dist (a build from before shows what it was: only pictures then)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', MOVES = 'tidal-rush,frost-nova', AT = '1.1,1.5,1.9', SIZE = '844x390', X = '13', Z = '23.6', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
if (!fs.existsSync(path.join(root, 'index.html'))) { console.log('FAIL no build at', root); process.exit(1) }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const t0 = Date.now()
const secs = () => `${Math.round((Date.now() - t0) / 1000)}s`
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(secs(), ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 105, height: 49 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|siege-moves-land/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 3, turretLevel: 3 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate(async (n) => { while (n-- > 0) await new Promise((r) => requestAnimationFrame(r)) }, n)
  await page.evaluate(([x, z]) => {
    const H = window.__bastions
    H.siegeMatch().step = () => {} // (the counted armies stand still: only the ranks are looked at)
    H.freezeSim(true)
    H.setHealth(1)
    H.hold({ yaw: 0 })
    H.warp(x, H.siegeMatch().ground.field.wall.faceZ - z)
  }, [+X, +Z])
  // (the camera glides there, and only who is near the camera is a real soldier)
  let off = 99
  for (let i = 0; i < 25 && off > 9; i++) {
    await page.evaluate(() => window.__bastions.playOut(0.35, 1 / 20))
    await frames(2)
    off = await page.evaluate(() => { const H = window.__bastions, { camera } = H.debug(), p = H.siegeMatch().hero; return Math.hypot(camera.position.x - p.x, camera.position.z - p.z) })
  }
  // (from here on nothing is drawn but what is asked for: in software each picture costs a second)
  await page.evaluate(() => { const H = window.__bastions; H.filmLook(true); H.freezeSim(false); H.playOut(0.4, 1 / 30) })
  console.log(`${secs()} the camera is ${off.toFixed(1)} m from the hero`)
  const mine = () => page.evaluate(() => (window.__bastions.siegeInfo().followers || []).find((f) => f.id === 'siege-moves-land') || null)
  const start = await mine()
  if (start) console.log(`${start.near.length} of the enemy's ranks can be met`)
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  let first = true
  for (const move of MOVES.split(',')) {
    const was = (await mine())?.felled
    await page.evaluate((m) => window.__bastions.trial2Force('me', m, true), move)
    let t = 0
    if (OUT && first) {
      await page.setViewportSize({ width, height })
      for (const at of AT.split(',').map(Number)) {
        await page.evaluate((s) => { const H = window.__bastions; H.playOut(s, 1 / 30); H.frameCost(1, false, H.filmClock()) }, at - t)
        t = at
        await page.screenshot({ path: path.join(OUT, `${OWN}-${move}-${SIZE}-${at}.jpg`), type: 'jpeg', quality: 88 })
      }
      await page.setViewportSize({ width: 105, height: 49 })
    }
    await page.evaluate((s) => { window.__bastions.setHealth(1); window.__bastions.playOut(s, 1 / 30) }, Math.max(0.5, 2.4 - t))
    const now = (await mine())?.felled
    // (the others may find their way clear already: they go where the first one went)
    if (start && first) say(`${move} fells the ranks it meets`, now > was, `${now - was} of them`)
    else if (start) console.log(`${move}: ${now - was} more`)
    first = false
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

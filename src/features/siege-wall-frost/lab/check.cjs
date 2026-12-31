// A wall that Tide has frozen, in the built game (npm run build first): PASS / FAIL, about a minute, most of it loading.
//   OUT=<folder> node src/features/siege-wall-frost/lab/check.cjs
// env: OWN=tide, FOE=flame (whose wall), ROOT=dist (a build from before shows what it was), SIZE=844x390 (with OUT: the page as it
// is played as well), OUT=<folder> for the pictures. Run no more than two at once: the software renderer needs the processor.
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { OWN = 'tide', FOE = 'flame', ROOT = 'dist', SIZE = '844x390', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const PART = 'front-left-2'
/** the wall over the crystals, between a tower and a banner, in a picture of 640x400 */
const PATCH = [275, 48, 165, 47]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks)
  const small = { width: 211, height: 98 }
  const page = await browser.newPage({ viewport: small, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|siege-wall-frost|THREE.WebGLProgram/.test(m.text())) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 100 })

  const programs = () => B(() => window.__bastions.programList().filter((p) => /breach|frost|gate-marks/.test(JSON.stringify(p))).length)
  const box = await B((id) => {
    const H = window.__bastions
    const m = H.siegeMatch()
    H.filmLook(true)
    H.playOut(0.3, 0.1)
    m.step = () => {} // (the fight stands still)
    H.warp(0, -120)
    return m.walls.parts.find((p) => p.id === id).box
  }, PART)
  const x = (box.minX + box.maxX) / 2
  /** The wall from the road: the brightness of each pixel of a patch of it. */
  const look = async (name) => {
    await page.setViewportSize({ width: 640, height: 400 })
    // (taken off the canvas in the same call it is drawn in: a moment later it may be empty)
    const got = await B(([from, to, patch]) => {
      const H = window.__bastions
      H.pinCamera(from, to)
      H.playOut(0.02, 0.02)
      H.frameCost(1, false, H.filmClock())
      const from3d = [...document.querySelectorAll('canvas')].sort((p, q) => q.width * q.height - p.width * p.height)[0]
      const c = document.createElement('canvas')
      c.width = 640
      c.height = 400
      const g = c.getContext('2d')
      g.drawImage(from3d, 0, 0, 640, 400)
      const { data } = g.getImageData(...patch)
      const light = []
      for (let i = 0; i < data.length; i += 4) light.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
      return { light, jpg: c.toDataURL('image/jpeg', 0.92) }
    }, [[x, 3, box.minZ - 7.5], [x, 3.4, box.minZ], PATCH])
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, `${OWN}-on-${FOE}-${name}.jpg`), Buffer.from(got.jpg.split(',')[1], 'base64'))
    }
    await page.setViewportSize(small)
    return got.light
  }
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length
  await look('bare')
  const made = await programs()
  const bare = await look('bare')
  // Tide's blows, as the siege deals them, until it is a little over half whole and frozen
  const state = await B((id) => {
    const H = window.__bastions
    const m = H.siegeMatch()
    const p = m.walls.parts.find((q) => q.id === id)
    for (let i = 0; i < 60 && p.hp > p.maxHp * 0.55; i++) m.strikeWall(id, p.maxHp * 0.03, 'tide')
    p.frozenLeft = 99
    H.playOut(1.5, 1 / 15)
    return p.state
  }, PART)
  const iced = await look('frozen')
  const stone = mean(bare)
  const times = mean(iced) / stone
  // (twice as bright as the stone at most: there it is still the stone one sees)
  const through = iced.filter((l) => l < stone * 2).length / iced.length
  say('the wall is frozen', state === 'frozen' && stone > 5, `${state}, the stone's brightness ${stone.toFixed(0)}`)
  say('it is seen to be', times > 1.25, `${times.toFixed(1)} times as bright as the stone`)
  say('the wall is seen through the frost', through > 0.15, `${(100 * through).toFixed(0)}% of it (15 at least)`)
  say('no program for it is made in the fight', (await programs()) <= made, `${made} -> ${await programs()}`)
  if (OUT) {
    // as it is played, the hero before that wall
    const [width, height] = SIZE.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await B(async ([px, pz]) => {
      const H = window.__bastions
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      H.warp(px, pz)
      H.playOut(0.8, 1 / 30)
      H.filmLook(false)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
    }, [x - 4, box.minZ - 5])
    await page.screenshot({ path: path.join(OUT, `${OWN}-on-${FOE}-page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

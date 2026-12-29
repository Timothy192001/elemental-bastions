// The gate of a base siege in the built game, struck by one element after another: pictures from the yard and the road, with
// the doors up and shut, and PASS / FAIL. Under two minutes, most of it the game loading.
//   npm run build && OUT=<folder> node src/features/siege-gate-marks/lab/check.cjs
// env: BLOWS=stone,tide,flame (what strikes; soot stays, so flame last), OWN=gale (whose gate), FOE=stone, LEFT=0.4 (the
//      gate's health), QUALITY=medium, SIZES=844x390 (more with commas), ROOT=dist (another build, to compare: PLAIN=1
//      leaves the PASS / FAIL out)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { BLOWS = 'stone,tide,flame', FOE = 'stone', OWN = 'gale', LEFT = '0.4', QUALITY = 'medium', ROOT = 'dist', PLAIN, OUT, SIZES = '844x390' } = process.env
const root = path.resolve(path.join(__dirname, '../../../..'), ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const t0 = Date.now()
const say = (name, good, more = '') => {
  if (PLAIN) return
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${Math.round((Date.now() - t0) / 1000)}s ${name}${more === '' ? '' : `  (${more})`}`)
}
// (a small picture while nobody looks: the software renderer is slow)
const SMALL = { width: 211, height: 98 }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: SMALL, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /siege-gate-marks|THREE.WebGLProgram/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([own, foe]) => void window.__bastions.startSiege('defender', own, foe, {}), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 100 })
  await frames(2)
  const programs = () => B(() => window.__bastions.programList().filter((p) => /breach/.test(JSON.stringify(p))).length)
  const before = await programs()

  // blow after blow until so much of the gate is left, while the others are still on the road
  const step = (s) => B((n) => {
    const b = window.__bastions
    b.filmLook(true)
    b.playOut(n, 1 / 8)
    b.filmLook(false)
  }, s)
  const strike = (by, fresh) => B(([foe, left, anew]) => {
    const m = window.__bastions.siegeMatch()
    const g = m.walls.parts.find((p) => p.kind === 'gate')
    if (anew) Object.assign(g, { hp: g.maxHp, burnLeft: 0, frozenLeft: 0, state: 'intact' })
    for (let i = 0; i < 400 && g.hp > g.maxHp * left; i++) m.strikeWall(g.id, g.maxHp * 0.03, foe)
    m.strikeWall(g.id, 1, foe)
    return { left: +(g.hp / g.maxHp).toFixed(2), state: g.state, box: g.box }
  }, [by, Number(LEFT), !!fresh])
  const size = (width, height) => page.setViewportSize({ width, height })
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await frames(2)
    await page.screenshot({ path: path.join(OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  // the page out of the way, or back
  const bare = (on) => B((hide) => {
    const all = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)
    document.getElementById('gate-check')?.remove()
    all[0].style.setProperty('visibility', hide ? 'visible' : '', 'important')
    if (hide) document.head.append(Object.assign(document.createElement('style'), { id: 'gate-check', textContent: 'body *{visibility:hidden!important}' }))
  }, on)
  const pin = (at) => B((p) => window.__bastions.pinCamera(p && p[0], p && p[1]), at)

  for (const by of BLOWS.split(',')) {
    const gate = await strike(by, true)
    await step(1.5)
    await strike(by)
    await step(0.25)
    const z = gate.box.minZ
    console.log(`${Math.round((Date.now() - t0) / 1000)}s ${by} ${gate.left} ${gate.state}`)
    const yard = [[3.4, 2.4, z + 9], [-1, 2.6, z + 1]]
    const road = [[-5, 2.2, z - 11], [0.5, 2.6, z]]
    // as the player sees it: the hero where a defense begins, and the doors up
    for (const s of SIZES.split(',')) {
      await size(...s.split('x').map(Number))
      await shot(`${by}-play-${s}`)
    }
    await bare(true)
    await size(480, 300)
    await pin(yard)
    await shot(`${by}-up-yard`)
    await pin(road)
    await shot(`${by}-up-road`)
    await size(SMALL.width, SMALL.height)
    // the hero away from it: the doors shut
    const was = await B(() => window.__bastions.snapshot().player)
    await B((far) => window.__bastions.warp(0, far), z + 30)
    await step(1.5)
    await strike(by)
    await step(0.25)
    await size(480, 300)
    await shot(`${by}-shut-road`)
    await pin(yard)
    await shot(`${by}-shut-yard`)
    await size(SMALL.width, SMALL.height)
    await bare(false)
    await B(([x, zz]) => { window.__bastions.warp(x, zz); window.__bastions.unpinCamera?.() }, [was.x, was.z])
    await step(1.5)
  }
  say('no shader for it is made in the fight', (await programs()) <= before, `${before} -> ${await programs()}`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

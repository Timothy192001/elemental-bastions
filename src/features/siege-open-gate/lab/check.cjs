// The open War Gate in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a half, most of it the
// game loading; run two at once. env: OWN=gale, FOE=tide (who defends, who attacks), OUT=<folder> for pictures, SIZE=844x390,
// ROOT=dist (BEFORE=1: a build without the feature: only its pictures and numbers)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'gale', FOE = 'tide', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }
const FACE = -43 // (the wall's outer face)

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-open-gate/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const from = Date.now()
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), ['defender', OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log(`     loaded in ${((Date.now() - from) / 1000).toFixed(1)} s`)
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  await page.setViewportSize({ width, height })
  const shot = async (name) => {
    await B(() => window.__bastions.frameCost(1, false))
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), await page.screenshot({ type: 'jpeg', quality: 88 })) }
  }
  const z = () => B(() => window.__bastions.snapshot().player.z)
  // (its own word for `seconds`: the stick held, the game stepped and posed as it is drawn)
  const play = (seconds, keys) => B(([s, k]) => {
    const b = window.__bastions
    b.hold(k)
    b.playOut(s, 0.05)
    b.hold({ forward: 0, attack: false })
  }, [seconds, keys])
  const says = (what, good, more) => (BEFORE ? console.log('    ', what, more) : ok(what, good, more))

  await play(1, {})
  const gate = await B(() => { const m = window.__bastions.siegeMatch(); return m.stances.gate })
  ok('the gate is sealed, as every defense begins', gate === 'sealed', gate)
  await shot('start')
  await play(3, { forward: 1 })
  let at = await z()
  await shot('out')
  says('the hero walks out through the open doors', at < FACE - 3, `${(FACE - at).toFixed(1)} m before the wall`)

  // five attackers put before the gate, and the hero on its sill
  const hp = await B((face) => {
    const b = window.__bastions
    b.warp(0, face + 0.6)
    const was = b.snapshot().player.hp
    for (let t = 0; t < 30; t++) {
      let i = 0
      for (const q of b.siegeMatch().bands.values()) if (q.q.side === 'attack') for (const s of q.q.members) if (i < 5) Object.assign(s, { x: -1.6 + i++ * 0.8, z: face - 1 })
      b.playOut(0.1, 0.05)
    }
    return [was, b.snapshot().player.hp]
  }, FACE)
  await shot('sill')
  says('who is fought in the gateway fights back', hp[1] < hp[0], hp.map((v) => v.toFixed(1)).join(' -> '))

  // home again from the road
  await B((face) => window.__bastions.warp(0, face - 7), FACE)
  await play(3.4, { forward: -1 })
  at = await z()
  says('and comes home the same way', at > FACE + 3, `${(at - FACE).toFixed(1)} m inside`)

  // the winch is struck: now the iron is in the way, and seen to be
  await B((face) => window.__bastions.warp(0, face + 8), FACE)
  await B(() => { const m = window.__bastions.siegeMatch(); m.strikeAt('defender', 830000, 10, 0, 0, 0) })
  await B((face) => { const b = window.__bastions; b.warp(2.4, face + 6.6); b.playOut(0.1, 0.05); b.siegeMatch().strikeAt('defender', 830000, 10, 0, 0, 0); b.warp(0, face + 8); b.playOut(1.6, 0.05) }, FACE)
  await play(2.5, { forward: 1 })
  at = await z()
  await shot('iron')
  ok('nobody walks through the lowered portcullis', at > FACE + 3, `${(at - FACE).toFixed(1)} m inside`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

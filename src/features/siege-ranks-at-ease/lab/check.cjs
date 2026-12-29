// Ranks at ease in the built game, on a phone's page: prints PASS or FAIL per point, and takes the pictures.
//   npm run build && OUT=shots/ease node src/features/siege-ranks-at-ease/lab/check.cjs
//   SIDE=attacker (default) | defender, OWN=flame, FOE=stone, WINNER=attacker (default) | defender, SIZE=844x390 (default) |
//   390x844, ROOT=<folder> for another build, BEFORE=1 when that build has no figures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', WINNER = 'attacker', SIZE = '844x390', OUT, BEFORE } = process.env
/** rules.ts `PICTURES` */
const FIGURES = 74
const [width, height] = SIZE.split('x').map(Number)
const root = process.env.ROOT ? path.resolve(process.env.ROOT) : path.join(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const ok = (name, good, more = '') => {
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /Ranks at ease/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: own }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const B = (f, a) => page.evaluate(f, a)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  // (`frames`: what the crowd's own clips need; whatever the texture holds beyond that came later. crowd.ts: 1024 corners a
  // row, two pictures of four half floats)
  const more = () => B(() => {
    const c = window.__bastions.crowdInfo()
    return c.vatBytes ? c.vatBytes / (Math.ceil(c.verts / 1024) * 1024 * 16) - c.frames : 0
  })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  let extra = await more()
  for (let i = 0; i < 120 && !BEFORE && extra < FIGURES; i++) {
    await page.waitForTimeout(500)
    extra = await more()
  }
  ok(BEFORE ? 'no figures in this build' : 'the figures are there', BEFORE ? extra === 0 : extra >= FIGURES, `${extra} pictures more than the crowd's own`)
  const css = await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  /** Game seconds, every twentieth of one drawn. */
  const play = async (s) => {
    await B(() => window.__bastions.filmLook(true))
    for (let t = 0; t < s; t += 0.05) await B(() => window.__bastions.playOut(0.05, 0.05))
  }
  /** Before the thickest group of a side. */
  const before = (side) => B((s) => {
    const b = window.__bastions
    const men = [...b.siegeMatch().figures()].filter((f) => f.side === s && f.key > 0 && f.alive)
    if (!men.length) return 0
    const round = (a) => men.filter((o) => Math.hypot(o.x - a.x, o.z - a.z) < 4).length
    const m = men.reduce((p, q) => (round(q) > round(p) ? q : p))
    const y = b.groundHere(m.x, m.z).h + m.lift
    b.pinCamera([m.x + Math.sin(m.yaw + 0.5) * 5.5, y + 1.7, m.z + Math.cos(m.yaw + 0.5) * 5.5], [m.x, y + 1.1, m.z])
    return men.length
  }, side)
  const shot = async (name) => {
    await B(() => window.__bastions.frameCost(1, false))
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 86 })
  }
  await play(1)
  ok('soldiers on the field', (await before(SIDE)) > 0)
  await play(4)
  await before(SIDE)
  await shot('ease')
  const said = await B((w) => {
    const m = window.__bastions.siegeMatch()
    window.all = () => [...m.figures()].map((f) => [f.key, f.x, f.z, f.swing, f.hitT, f.pace].join()).join(';')
    m.end(w, 'core-destroyed')
    return m.result.winner
  }, WINNER)
  ok('decided', said === WINNER)
  // (the siege has one tick to go)
  await play(0.05)
  await B(() => void (window.said = window.all()))
  await play(0.65)
  await shot('end-1')
  await play(0.35)
  await shot('end-2')
  const other = await B(() => {
    const [a, b] = [window.said.split(';'), window.all().split(';')]
    return a.flatMap((w, i) => (w === b[i] ? [] : [`${w} -> ${b[i]}`]))
  })
  ok("the siege's own soldiers are as it left them", !other.length, other.length ? `${other.length}, key x z swing hit pace: ${other[0]}` : '')
  await B(() => window.__bastions.filmLook(false))
  await css.evaluate((e) => e.remove())
  await page.waitForFunction(() => document.body.dataset.state === 'ended', null, { polling: 200 })
  ok('the end card comes as ever', await page.locator('#end').isVisible())
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

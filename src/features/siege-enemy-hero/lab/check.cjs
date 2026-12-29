// The enemy hero of a siege in the built game: PASS / FAIL and pictures from beside them.
//   npm run build && OUT=<folder> node src/features/siege-enemy-hero/lab/check.cjs
//   SIDE=attacker (default) | defender, OWN / FOE = stone|tide|flame|gale, SIZE=844x390 | 390x844, ROOT=dist (another
//   build, to compare: PLAIN=1 leaves the PASS / FAIL out), SHOTS=5, OUT=<folder>
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', SIZE = '844x390', ROOT = 'dist', PLAIN, OUT } = process.env
const SHOTS = Number(process.env.SHOTS || 5)
const [width, height] = SIZE.split('x').map(Number)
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
const ok = (name, good, more = '') => {
  if (PLAIN) return
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /siege-enemy-hero/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: own }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((d) => {
    const f = () => (k-- > 0 ? requestAnimationFrame(f) : d())
    f()
  }), n)
  // the body's triangles in the picture (0: not drawn), and everything's draw calls
  const seen = () => page.evaluate(() => {
    const t = JSON.stringify(window.__bastions.triInfo(true))
    return { body: Number(/siege-enemy-hero[^}]*?"tris":(\d+)/.exec(t)?.[1] ?? 0), programs: window.__bastions.poolInfo().programs }
  })
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${SIDE}-${FOE}-${SIZE}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log('load', JSON.stringify(await page.evaluate(() => window.__bastions.loadInfo().log.at(-1))))
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await frames(2)
  ok('far off they are drawn as before', SIDE === 'defender' || (await seen()).body === 0, JSON.stringify(await seen()))
  // the player in front of them, untouched, the camera beside the two
  await page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    const c = m.champions[0]
    b.warp(c.x + Math.sin(c.yaw) * 3, c.z + Math.cos(c.yaw) * 3)
  })
  const beside = () => page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    const c = m.champions[0]
    const p = b.snapshot().player
    b.setHealth(1)
    const a = Math.atan2(c.x - p.x, c.z - p.z) + 1.1
    const x = (c.x * 2 + p.x) / 3
    const z = (c.z * 2 + p.z) / 3
    b.pinCamera([x - Math.sin(a) * 3.1, 1.6, z - Math.cos(a) * 3.1], [x, 1.05, z])
    return { x: c.x, z: c.z, phase: c.mind?.phase, swing: +c.swing.toFixed(2), hp: c.hp }
  })
  await beside()
  await frames(3)
  const before = await seen()
  ok('up close they have a body of their own', before.body > 5000, `${before.body} triangles`)
  const phases = []
  for (let i = 0; i < SHOTS; i++) {
    const at = await beside()
    phases.push(`${at.phase}:${at.swing}`)
    await frames(2)
    await shot(i)
    await page.evaluate(() => window.__bastions.playOut(0.45, 1 / 30))
  }
  console.log('seen', phases.join(' '))
  const after = await seen()
  ok('no shader is made in the fight', after.programs <= before.programs, `${before.programs} -> ${after.programs}`)
  if (!PLAIN) {
    await page.evaluate(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      const c = m.champions[0]
      m.strikeAt(m.o.player, 320000 + (c.side === 'attacker' ? 0 : 1), 1e5, 4, c.x, c.z + 1)
      b.playOut(1.6, 1 / 30)
    })
    await beside()
    await frames(2)
    await shot('down')
    ok('fallen, they lie there', (await seen()).body > 0)
    await page.evaluate(() => window.__bastions.playOut(4.5, 1 / 30))
    await frames(2)
    ok('and are gone after a while', (await seen()).body === 0)
  }
  ok('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

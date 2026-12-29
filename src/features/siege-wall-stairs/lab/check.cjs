// The stairs in the built game: the garrison on its way up, pictures of it, and a hero who cannot walk through a flight.
//   npm run build && node src/features/siege-wall-stairs/lab/check.cjs     # about a minute
//   SIDE=defender (default) | attacker, EL=stone, FOE=flame, SIZE=844x390, Q=medium, OUT=<folder> for pictures,
//   ROOT=<another build> to compare (there only the pictures and the share in the air mean anything)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'defender', EL = 'stone', FOE = 'flame', SIZE = '844x390', Q = 'medium', OUT, ROOT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(ROOT || path.join(__dirname, '../../../../dist'))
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
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript(([el, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, [EL, Q])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((d) => {
    const f = () => (k-- > 0 ? requestAnimationFrame(f) : d())
    f()
  }), n)
  const run = async (s) => {
    await page.evaluate((t) => {
      const b = window.__bastions
      b.filmLook(true)
      b.advanceSim(t)
      b.filmLook(false)
    }, s)
    await frames(1)
  }
  const shot = async (n, from, to) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.evaluate(([a, b]) => {
      window.__bastions.pinCamera(a, b)
      document.body.classList.add('ebws-shot')
    }, [from, to])
    await frames(2)
    await page.screenshot({ path: path.join(OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
    await page.evaluate(() => {
      document.body.classList.remove('ebws-shot')
      window.__bastions.pinCamera(null)
    })
  }
  await page.addStyleTag({ content: 'body.ebws-shot > :not(canvas, #app), body.ebws-shot #hud, body.ebws-shot #touch { opacity: 0 !important }' })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, EL, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  // whoever is off the ground and neither on the walk nor over a flight
  const air = () => page.evaluate(() => window.__bastions.siegeMatch().figures().filter((f) => f.side === 'defender' && f.key > 0 && f.alive && f.lift > 0.3 && f.z > -39.6 && !(f.z < -38 && Math.abs(f.x) > 12.8 && Math.abs(f.x) < 21.4)).length)
  let most = 0
  for (const t of [4, 6.5, 9, 13, 18]) {
    await run(t - (run.t || 0))
    run.t = t
    most = Math.max(most, await air())
    if (t === 6.5 || t === 18) await shot(`yard-${t}`, [2, 7, -23], [14, 4.4, -41])
  }
  ok('nobody of the garrison stands in the air', most === 0, `${most} at most`)
  if (SIDE === 'defender') {
    // the hero runs at a flight from the yard
    await page.evaluate(() => window.__bastions.warp(16.5, -36))
    await page.evaluate(() => window.__bastions.hold({ forward: true }))
    const at = []
    for (let i = 0; i < 4; i++) {
      await run(0.5)
      at.push(await page.evaluate(() => {
        const p = window.__bastions.snapshot().player
        return [p.x, p.z]
      }))
    }
    await page.evaluate(() => window.__bastions.hold({}))
    const inFlight = at.filter(([x, z]) => Math.abs(x) > 14.2 && Math.abs(x) < 21 && z < -38.4)
    ok('the hero is stopped by a flight', !inFlight.length, at.map((p) => p.map((n) => n.toFixed(1))).join(' '))
    if (OUT) {
      await frames(3)
      await page.screenshot({ path: path.join(OUT, 'hero.jpg'), type: 'jpeg', quality: 88 })
    }
  }
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

// The worn roads in the built game, on a phone's page: PASS or FAIL per point, and pictures.
//   npm run build && OUT=shots/road node src/features/siege-worn-road/lab/check.cjs
//   SIDE=attacker (default) | defender, OWN=flame, FOE=stone, SIZE=844x390 (default) | 390x844, QUALITY=medium, ROOT=<folder>
//   for another build (one without the feature fails the first point: that is the picture from before)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', SIZE = '844x390', QUALITY = 'medium', OUT } = process.env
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
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /siege-worn-road/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: own }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const B = (f, a) => page.evaluate(f, a)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const programs = () => B(() => JSON.stringify(window.__bastions.programList()))
  const before = await programs()
  ok('the road was made behind the loading screen', before.includes('siege-worn-road'))
  const shot = async (name) => {
    await B(() => window.__bastions.frameCost(2, false))
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  await B(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }))
  for (let i = 0; i < 4; i++) await B(() => window.__bastions.advanceSim(1))
  await shot('hero')
  // over the middle road, low and from above
  for (const [name, z, up, on] of [['low', -108, 2.6, 8], ['above', -122, 13, 15]]) {
    await B(([z, up, on]) => {
      const b = window.__bastions
      const l = b.siegeMatch().ground.field.lanes
      const line = (l.center).line
      const at = (z) => {
        const i = Math.max(1, line.findIndex((p) => p.z >= z))
        const [p, q] = [line[i - 1], line[i]]
        return p.x + ((q.x - p.x) * (z - p.z)) / (q.z - p.z || 1)
      }
      b.pinCamera([at(z) + 0.6, b.groundHere(at(z), z).h + up, z], [at(z + on), b.groundHere(at(z + on), z + on).h, z + on])
    }, [z, up, on])
    await shot(name)
  }
  const fresh = JSON.parse(await programs()).filter((p) => JSON.stringify(p).includes('siege-worn-road')).length
  ok('one program, and no other is made for it later', fresh === 1, `${fresh}`)
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

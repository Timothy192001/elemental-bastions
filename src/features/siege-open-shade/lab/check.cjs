// The shade inside the walls of a siege in the built game (npm run build first): how bright the picture is where a defender
// stands. PASS / FAIL, about a minute and a half, nearly all of it the game loading; run no more than two at once.
//   node src/features/siege-open-shade/lab/check.cjs
// env: SIDE=defender|attacker, OWN=flame, FOE=tide, SIZE=844x390, OUT=<folder> for pictures (start, inside, dusk),
//   ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'defender', OWN = 'flame', FOE = 'tide', SIZE = '844x390', OUT, ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${SIDE} ${OWN}/${FOE}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /open shade|switched off/.test(m.text())) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate((a) => void window.__bastions.startSiege(...a), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.filmLook(true))
  const programs = () => page.evaluate(() => window.__bastions.debug().renderer.info.programs.length)
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  /** the picture without the page over it: the share of it that is next to black, and its middle brightness (0..255) */
  const look = async (name) => {
    await page.setViewportSize({ width, height })
    const got = await page.evaluate(() => {
      const H = window.__bastions
      H.playOut(0.05, 0.05)
      H.frameCost(1, false)
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const d = document.createElement('canvas')
      d.width = 211
      d.height = 98
      const g = d.getContext('2d')
      g.drawImage(c, 0, 0, 211, 98)
      const p = g.getImageData(0, 0, 211, 98).data
      const l = []
      for (let i = 0; i < p.length; i += 4) l.push(0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2])
      l.sort((a, b) => a - b)
      return { black: l.filter((v) => v < 16).length / l.length, mid: l[l.length >> 1], high: l[Math.floor(l.length * 0.97)] }
    })
    if (OUT) await page.screenshot({ path: path.join(OUT, `${SIDE}-${OWN}-${FOE}-${SIZE}-${name}${BEFORE ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88 })
    await page.setViewportSize({ width: 211, height: 98 })
    return got
  }
  const told = (g) => `${Math.round(g.black * 100)}% next to black, middle ${g.mid.toFixed(0)}, bright parts ${g.high.toFixed(0)}`
  const play = (seconds, how) => page.evaluate(([s, h]) => {
    const H = window.__bastions
    H.hold(h)
    for (let i = 0; i < s; i += 2) { H.setHealth(1); H.playOut(2, 1 / 20) }
  }, [seconds, how])
  const first = await look('start')
  const made = await programs()
  if (SIDE === 'defender') say('the shade can be seen into', first.black < 0.4, told(first))
  await play(4, { forward: -0.5 })
  const inside = await look('inside')
  if (SIDE === 'defender') say('and looking the other way', inside.black < 0.2, told(inside))
  if (SIDE !== 'defender') console.log('     as before for an attacker:', told(first), '/', told(inside))
  await play(80, {})
  console.log('     dusk:', told(await look('dusk')))
  console.log('     shaders', made, '->', await programs())
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1) })

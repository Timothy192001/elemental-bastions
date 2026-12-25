// The answers to the army orders in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE=844x390 (or any other), FACTION=flame, OUT=<folder> for pictures, ROOT=dist.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const size = env.SIZE || '844x390'
const [width, height] = size.split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', size, faction, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })).newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /army-march/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((b) => /To the walls/.test(b.textContent)); b?.click(); return !!b }, null, { polling: 200, timeout: 20000 }).catch(() => undefined)
  await page.waitForSelector('.ebga-pick', { state: 'attached' })
  await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('army-march-orders'), null, { polling: 100 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  /** the city steps and the features see each step, as in a frame */
  const run = (s) => page.evaluate(async (s) => {
    for (let t = 0; t < s; t += 0.1) {
      window.__bastions.cityRun(0.1, false)
      await new Promise((r) => requestAnimationFrame(r))
    }
    window.__bastions.cityRun(0.01, true)
  }, s)
  const info = () => page.evaluate(() => window.__bastions.cityRaid().group.getObjectByName('army-march-orders').userData.info())
  const cost = () => page.evaluate(() => { window.__bastions.cityRun(0.01, true); const i = window.__bastions.cityInfo(); return { calls: i.calls, programs: i.programs } })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('.ebct-root button')].filter((b) => !b.closest('.ebga, .ebtc-root')).length)
  /** `bare`: without the page over it */
  const shot = async (n, bare = false) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate((b) => { for (const e of document.querySelectorAll('.ebct-root > *')) if (!(e instanceof HTMLCanvasElement)) e.style.opacity = b ? 0 : '' }, bare)
    await page.screenshot({ path: path.join(env.OUT, `${size}-${faction}-${n}.png`) })
  }
  const look = (from, to) => page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])

  await run(0.5)
  say('nothing of it before an order', (await info()).marks === 0)
  const had = await buttons()
  const before = await cost()
  await page[touch ? 'tap' : 'click']('[data-army="charge"]')
  await run(0.6)
  let i = await info()
  say('Charge: marks and four standards', i.call === 'charge' && i.marks > 15 && i.standards === 4, JSON.stringify(i))
  say('its answer is heard', i.sounded === 1, JSON.stringify(i))
  const now = await cost()
  console.log(`     draw calls ${before.calls} -> ${now.calls}, programs ${before.programs} -> ${now.programs}`)
  await shot('charge-wall')
  await look([9, 11, 68], [0, 1, 53])
  await run(0.3)
  await shot('charge-field', true)
  await run(1)
  await shot('charge-point', true)
  await run(9)
  await shot('charge-march', true)
  for (let n = 0; n < 14 && (await info()).call; n++) await run(1.5)
  i = await info()
  say('the ground is clear again', i.marks === 0 && i.formed && i.standards === 0, JSON.stringify(i))
  await look(null)
  await page.keyboard.press('KeyH')
  await run(0.9)
  i = await info()
  say('Hold & Fire: marks and standards', i.call === 'hold' && i.marks > 20 && i.standards === 4, JSON.stringify(i))
  await shot('hold-wall')
  await look([5, 22, 31], [0, 0, 56])
  await run(0.3)
  await shot('hold-above', true)
  await look(null)
  say('no button more', await buttons() === had, `${had} -> ${await buttons()}`)
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForTimeout(300)
  say('gone with the raid', await page.evaluate(() => !window.__bastions.cityRaid()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

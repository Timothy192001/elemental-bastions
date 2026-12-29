// The engines' timber in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute, most of it the game loading;
// run two sides at once.
// env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), OUT=<folder> for pictures, SIZE=844x390, QUALITY=medium,
// ROOT=dist (BEFORE=1: a build without the feature, for pictures and cost to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', OUT, SIZE = '844x390', QUALITY = 'medium', ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${SIDE} ${OWN} v ${FOE}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-engine-timber|siege-ram|siege-strike|WebGLProgram|WebGLShader/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  // (the hero stands aside and is not struck down)
  const run = (s) => B((n) => { const b = window.__bastions; for (let i = 0; i < n * 2; i++) { b.setHealth(1); b.playOut(0.5, 0.1) } }, s)
  const engines = () => B(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-ram-catapult').engines)
  for (let i = 0; i < 8 && !(await engines()).some((e) => e.kind === 'ram'); i++) await run(1)
  await run(2.5)
  await page.setViewportSize({ width, height })
  const css = await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  const look = async (name, e, [dx, dy, dz], up = 2) => {
    await B(([x, z, a, b, c, u]) => { const w = window.__bastions, g = w.groundHere?.(x, z), y = typeof g === 'number' ? g : 0; w.setHealth(1); w.pinCamera([x + a, y + b, z + c], [x, y + u, z]); w.playOut(0.06, 0.03); w.frameCost(1, false) }, [e.x, e.z, dx, dy, dz, up])
    const png = await page.screenshot({ type: 'jpeg', quality: 88 })
    const d = await B(() => window.__bastions.drawInfo())
    ok(`${name} is a picture`, png.length > width * height * 0.05, `${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${SIDE}-${FOE}-${name}.jpg`), png) }
  }
  let all = await engines()
  const ram = all.findIndex((e) => e.kind === 'ram')
  const treb = all.findIndex((e) => e.kind === 'trebuchet')
  ok('a ram and a trebuchet are on the field', ram >= 0 && treb >= 0, JSON.stringify(all.map((e) => [e.kind, e.state])))
  await look('ram', all[ram], [5.6, 2.8, 6.4], 1.8)
  await look('ram-behind', all[ram], [-3.6, 2.6, -7.4], 1.8)
  await look('trebuchet', all[treb], [5.4, 2.6, SIDE === 'attacker' ? -8 : 8], 2.6)
  await look('trebuchet-far', all[treb], [-3, 3, SIDE === 'attacker' ? -22 : 22], 3)
  // both broken: they fall as they did
  await B((ids) => { const m = window.__bastions.siegeMatch(); for (const i of ids) for (const s of ['attacker', 'defender']) m.strikeAt(s, 340000 + i, 1e5, 0, 0, 0) }, [ram, treb])
  await run(1.5)
  all = await engines()
  ok('beaten, they break', all[ram].state === 'down' && all[treb].state === 'down', all.map((e) => e.state).join(' '))
  await look('broken', all[ram], [5.6, 2.8, 6.4], 1.2)
  if (!BEFORE) {
    const more = (await programs()).filter((p) => !was.has(p) && /eb-building/.test(p))
    ok('its shaders are made behind the loading screen', !more.length && [...was].some((p) => /eb-building-metal/.test(p)), more.join(' ').slice(0, 300))
  }
  await css.evaluate((e) => e.remove())
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

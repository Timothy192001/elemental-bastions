// The marching ranks in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute, most of it loading.
// env: OWN=tide, FOE=flame, SIZE=844x390, OUT=<folder> for pictures, ROOT=dist, BEFORE=1 (a build without the feature: pictures and
// numbers to compare, nothing judged)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? '    ' : good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-ranks-fight/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const was = new Set((await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p)))
  await page.setViewportSize({ width, height })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  ok('the army takes the order', await B(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }).ok))
  // the hero goes with the foremost squad
  const until = (t) => B((t) => {
    const b = window.__bastions
    const m = b.siegeMatch()
    let lead = null
    while (m.t < t && m.phase === 'stage1_outer_siege') {
      lead = null
      for (const q of m.bands.values()) if (q.q.side === 'attack' && q.q.members.length && (!lead || q.proxy.z > lead.z)) lead = q.proxy
      if (lead) b.warp(lead.x + 2.5, Math.min(lead.z - 5, -50))
      b.advanceSim(0.5)
    }
    const info = b.siegeInfo().followers.find((f) => f.id === 'siege-ranks-fight')
    const foes = m.figures().filter((f) => f.alive && f.side === 'defender' && f.lift < 1 && f.z < -47 && lead && f.z > lead.z - 9)
    return { t: m.t, lead: lead && lead.z, x: lead && lead.x, fronts: info && info.fronts, foes: foes.length, phase: m.phase }
  }, t)
  const look = async (name, at) => {
    await B((a) => window.__bastions.pinCamera(...(a || [null])), at)
    await B(() => window.__bastions.playOut(0.06, 0.03))
    await B(() => window.__bastions.frameCost(1, false))
    const png = await page.screenshot({ type: 'jpeg', quality: 86 })
    const d = await B(() => window.__bastions.drawInfo())
    ok(`${name} is a picture`, png.length > width * height * 0.05, `${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), png) }
  }
  for (const t of [14, 26, 38]) {
    const s = await until(t)
    const front = s.fronts ? Math.max(...s.fronts) : NaN
    ok(`after ${t} s the ranks are with the squads`, front < s.lead + 8, `foremost squad at ${s.lead?.toFixed(0)}, ranks at ${s.fronts?.map((z) => z.toFixed(0)).join(' / ')}, ${s.foes} foes before them`)
    await look(`t${t}`)
    await look(`t${t}-over`, [[s.x + 16, 13, s.lead - 24], [s.x - 1, 0, s.lead + 4]])
  }
  const end = await until(75)
  ok('they come along to the wall', end.phase !== 'stage1_outer_siege' || Math.max(...(end.fronts ?? [0])) > end.lead - 12, `${end.phase}, foremost squad at ${end.lead?.toFixed(0)}, ranks at ${end.fronts?.map((z) => z.toFixed(0)).join(' / ')}`)
  await look('wall')
  const more = (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p)).filter((p) => !was.has(p))
  console.log(`     ${more.length} shaders made since the fight began`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

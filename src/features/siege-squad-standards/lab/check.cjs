// The squads' standards in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
// env: PART (attack | defend | raid), EL=flame, FOE=stone, SIZE=844x390 of the pictures, OUT=<folder> for them,
// ROOT (dist; an older build works too, to compare pictures and cost), QUALITY (medium)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const part = env.PART || 'attack'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${part} ${env.EL || 'flame'}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const small = { width: 211, height: 98 }
  const page = await (await browser.newContext({ viewport: small, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // (the walkable base warns of `toNonIndexed` without this feature as well)
  page.on('console', (m) => { if (/siege-squad-standards|THREE\.|switched off/.test(m.text()) && !/already non-indexed/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, [env.EL || 'flame', env.QUALITY || 'medium'])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await frames(2)
    await page.screenshot({ path: path.join(env.OUT, `${part}-${env.EL || 'flame'}-${n}.jpg`), type: 'jpeg', quality: 90 })
    await page.setViewportSize(small)
  }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })

  if (part === 'raid') {
    await B(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready ?? window.__bastions.cityInfo(), null, { polling: 200 })
    await frames(2)
    await B(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 200 })
    await frames(4)
    const got = await B(() => {
      window.__bastions.cityRun(1, true)
      const m = window.__bastions.cityRaid().group.getObjectByName('squad-pennants')
      const a = m.instanceMatrix.array
      return { n: m.count, of: m.material.name, at: [a[12], a[13], a[14]] }
    })
    say('standards in the raid', got.n > 0 && got.of === 'siege-squad-standard', JSON.stringify(got))
    const [x, y, z] = got.at
    await B(([a, c]) => window.__bastions.cityView(a, c), [[x + 2.4, y + 2.7, z - 4.2], [x, y + 2.2, z]])
    await frames(3)
    await shot('raid')
  } else {
    await B(([s, e, f]) => void window.__bastions.startSiege(s, e, f), [part === 'defend' ? 'defender' : 'attacker', env.EL || 'flame', env.FOE || 'stone'])
    await page.waitForFunction(() => window.__bastions.siegeInfo()?.cut && !window.__bastions.loadInfo().up, null, { polling: 200 })
    const programs = () => B(() => window.__bastions.programList().map((p) => JSON.stringify(p)).filter((p) => /squad-standard|eb-squad-pennants/.test(p)))
    const was = await programs()
    while (await B(() => document.body.dataset.state === 'intro')) { await B(() => window.__bastions.siegeSkip()); await frames(2) }
    await B(() => window.__bastions.freezeSim(true))
    await B(() => { const b = window.__bastions; b.filmLook(true); b.advanceSim(9); b.filmLook(false) })
    await frames(2)
    // the leaders of an attacking squad and of one that defends, each from the front and a little aside
    const led = await B(() => {
      const out = {}
      let last = ''
      for (const f of window.__bastions.siegeMatch().figures()) {
        if (!f.alive || f.key < 0 || f.squad === last) continue
        last = f.squad
        out[f.side] ??= [f.x, f.lift, f.z]
      }
      return out
    })
    const cost = []
    for (const side of ['attacker', 'defender']) {
      const [x, y, z] = led[side]
      await B(([a, c]) => window.__bastions.pinCamera(a, c), [[x + 2.6, y + 2.6, z - 4.4], [x + 0.3, y + 2.2, z]])
      await frames(1)
      const c = await B(() => window.__bastions.frameCost(1, false))
      cost.push(`${side}: ${c.calls} calls ${Math.round(c.tris / 1000)}k triangles`)
      await shot(side)
    }
    console.log('COST', cost.join(' | '))
    const now = await programs()
    say('one program, made behind the loading screen, and the old one never', was.length === 1 && now.length === 1 && /eb-siege-squad-standard/.test(now[0]), `${was.length} ${now.length}`)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// Do soldiers who wait with the enemy in sight stand up, each in their own way? In the built game (npm run build first): PASS / FAIL,
// about a minute. Nobody gives an order; the army waits where it is drawn up, as the enemy's outer guard looks on.
//   node src/features/siege-ranks-stand-to/lab/check.cjs
// env: OWN / FOE (flame / stone), SIDE=attacker|defender, SIZE=844x390 (or 390x844), OUT=<folder> for pictures,
//   ROOT=<folder> (dist; a build from before fails)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIDE = 'attacker', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const EL = { flame: 'fire', stone: 'earth', tide: 'water', gale: 'air' }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN} ${SIDE} ${SIZE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and plays: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|keeps its guard/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** Your soldiers in the picture who stand: how high their heads are, and how alike they stand. */
    window.__ranks = (el) => {
      const m = window.__bastions.siegeMatch()
      const out = { men: 0, guard: 0, poses: new Set(), pictures: 0 }
      for (const s of scenes) s.traverse((o) => {
        if (!o.isInstancedMesh || !o.visible || !new RegExp(`^crowd-${el}-.*-coat$`).test(o.name)) return
        const at = o.instanceMatrix.array
        const a = o.geometry.attributes.aAnim.array
        out.pictures = o.material.userData.vat.uVatPos.value.image.height / o.material.userData.vat.uVatRows.value
        for (let i = 0; i < o.count; i++) {
          const [x, z] = [at[i * 16 + 12], at[i * 16 + 14]]
          // (whoever marches is in a gait, whose pictures lie between the guard's and the figures')
          const k = a[i * 4]
          const last = window.__last?.get(`${Math.round(x * 20)},${Math.round(z * 20)}`)
          if (!last) continue
          const foe = [...m.figs.values()].some((f) => f.alive && f.side !== window.__bastions.siegeInfo().side && (f.x - x) ** 2 + (f.z - z) ** 2 < 11 ** 2)
          if (foe) continue
          out.men++
          if (k < 20) out.guard++
          out.poses.add(k)
        }
      })
      return { ...out, poses: out.poses.size }
    }
    /** Remembers where everybody is: who is there still a moment later stands. */
    window.__mark = (el) => {
      const was = (window.__last = new Map())
      for (const s of scenes) s.traverse((o) => {
        if (!o.isInstancedMesh || !new RegExp(`^crowd-${el}-.*-coat$`).test(o.name)) return
        const at = o.instanceMatrix.array
        for (let i = 0; i < o.count; i++) was.set(`${Math.round(at[i * 16 + 12] * 20)},${Math.round(at[i * 16 + 14] * 20)}`, 1)
      })
    }
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, { wallLevel: 5, turretLevel: 5 }), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = () => page.evaluate(() => window.__bastions.programList().length)
  // (the figures are taken down while the page goes on)
  await page.waitForTimeout(4000)
  const before = await programs()
  const rows = []
  for (let i = 0; i < 3; i++) {
    rows.push(await page.evaluate(([el, i]) => {
      const H = window.__bastions
      H.playOut(i ? 4 : 7, 1 / 15)
      const draw = () => H.frameCost(1, false, H.filmClock())
      draw()
      window.__mark(el)
      H.playOut(0.5, 1 / 15)
      draw()
      return window.__ranks(el)
    }, [EL[OWN], i]))
    if (!OUT) continue
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => { await new Promise((r) => requestAnimationFrame(r)); window.__bastions.frameCost(1, false, window.__bastions.filmClock()) })
    await page.screenshot({ path: path.join(OUT, `${OWN}-${SIDE}-${SIZE}-${i}.jpg`), type: 'jpeg', quality: 90 })
    await page.setViewportSize({ width: 200, height: 120 })
  }
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0)
  say('soldiers stand and wait', sum('men') >= 15, `${rows.map((r) => r.men).join(' ')}`)
  say('hardly any of them in the guard', sum('guard') < sum('men') * 0.2, `${rows.map((r) => r.guard).join(' ')} of ${rows.map((r) => r.men).join(' ')}`)
  say('they do not all stand alike', rows.every((r) => r.men < 8 || r.poses >= 5), `${rows.map((r) => r.poses).join(' ')} pictures at once`)
  const after = await programs()
  say('no shader is made for it', after === before, `${before} then, ${after} now`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

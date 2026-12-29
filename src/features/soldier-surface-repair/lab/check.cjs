// The soldiers' and fighters' lighter shapes in the built game: does any triangle lie the wrong way round, and what does a
// soldier look like up close. PASS / FAIL, no hook needed: three.js tells of its scenes itself.
// env: ROOT (dist; an older build to compare), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const EL = env.EL || 'flame'
const OWN = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[EL]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((el) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    window.__seen = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.__seen.push(e.detail) })
  }, EL)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [EL, env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  if (env.OUT) {
    // the walk-up: the army comes towards the camera, in the sun
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(() => new Promise((done) => { let k = 4; const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }))
    await page.screenshot({ path: path.join(env.OUT, `walk-up-${EL}-${width}x${height}.jpg`), type: 'jpeg', quality: 90 })
  }
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })

  const count = await page.evaluate(() => {
    const scene = window.__seen.find((s) => s.children.some((c) => c.name === 'crowd'))
    const wrong = (g) => {
      const P = g.attributes.position, N = g.attributes.normal, ix = g.index.array
      let n = 0
      for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]]
        const u = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)]
        const v = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)]
        const s = (k) => N[k](a) + N[k](b) + N[k](c)
        if ((u[1] * v[2] - u[2] * v[1]) * s('getX') + (u[2] * v[0] - u[0] * v[2]) * s('getY') + (u[0] * v[1] - u[1] * v[0]) * s('getZ') < 0) n++
      }
      return n
    }
    const out = {}
    for (const m of scene.children.find((c) => c.name === 'crowd').children) {
      if (!m.geometry.attributes.aVid) continue
      const [, el, level] = m.name.split('-')
      const o = (out[`${el} ${level}`] ??= { wrong: 0, of: 0 })
      o.wrong += wrong(m.geometry)
      o.of += m.geometry.index.count / 3
    }
    return out
  })
  for (const [who, { wrong, of }] of Object.entries(count)) say(`crowd, ${who}`, wrong === 0, `${wrong} of ${of} triangles the wrong way round`)
  say('all four elements are there, near and far', Object.keys(count).length === 8, Object.keys(count).join(', '))

  // a soldier from close by, on the side the sun is on
  if (env.OUT) {
    await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
    for (const k of [7, 14]) {
      await page.evaluate(([k, own]) => {
        const b = window.__bastions
        b.filmLook(true)
        const scene = window.__seen.find((s) => s.children.some((c) => c.name === 'crowd'))
        const men = [...b.siegeMatch().bands.values()].filter((x) => x.q.side === 'attack').flatMap((x) => x.q.members)
        const s = men[k % men.length]
        const coat = scene.children.find((c) => c.name === 'crowd').children.find((m) => m.name === `crowd-${own}-near-coat`)
        const e = coat.instanceMatrix.array
        let at = 0
        for (let i = 0; i < coat.count; i++) if (Math.hypot(e[i * 16 + 12] - s.x, e[i * 16 + 14] - s.z) < Math.hypot(e[at + 12] - s.x, e[at + 14] - s.z)) at = i * 16
        const [x, y, z] = [e[at + 12], e[at + 13], e[at + 14]]
        let sun = null
        scene.traverse((o) => { if (o.isDirectionalLight) sun ??= o })
        const a = Math.atan2(sun.position.x - sun.target.position.x, sun.position.z - sun.target.position.z) + 0.5
        b.pinCamera([x + Math.sin(a) * 2.7, y + 1.5, z + Math.cos(a) * 2.7], [x, y + 0.95, z])
        b.frameCost(2)
      }, [k, OWN])
      await page.screenshot({ path: path.join(env.OUT, `soldier-${EL}-${k}-${width}x${height}.jpg`), type: 'jpeg', quality: 90 })
    }
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

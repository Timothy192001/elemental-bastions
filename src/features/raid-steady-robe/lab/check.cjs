// The hero's coat in a raid on the walkable base, in the built game (`npm run build` first): they walk the wall to and fro
// while wave 1 is on, then the player leaves the raid. PASS / FAIL, about a minute, nearly all of it loading.
//   OUT=shots/robe node src/features/raid-steady-robe/lab/check.cjs
// env: OWN=flame (stone | tide | gale), SIZE=844x390 (or 390x844), SECONDS=40 (of raid), OUT=<folder> for pictures,
// ROOT=dist (BEFORE=1: a build without the feature, only measured)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', SIZE = '844x390', SECONDS = '40', OUT, ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
/** m: the furthest any of the coat may be from the hips (it hangs 0.65 m down), and a hem's joint from its place once they stand */
const COAT = 1.05, STILL = 0.2
let bad = 0
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    // (three.js tells its developer tools of every scene: that is how the city's is found)
    window.scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => window.scenes.push(e.detail))
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.openCity())
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await B(() => {
    const b = window.__bastions
    b.cityDefend(true)
    b.cityHold(true)
    let hero, coat
    for (const s of window.scenes) s.traverse?.((o) => { if (o.name.startsWith?.('base-hero-')) hero = o })
    hero.traverse((o) => { if (o.name === 'Coat' && o.isSkinnedMesh) coat = o })
    const { bones, boneInverses } = coat.skeleton
    const hems = bones.filter((x) => /^hem_/.test(x.name)).map((x) => {
      // where it was cut: from the pose the body was bound in
      const m = boneInverses[bones.indexOf(x.parent)].clone().multiply(boneInverses[bones.indexOf(x)].clone().invert())
      return { bone: x, rest: x.position.clone().setFromMatrixPosition(m) }
    })
    const key = (type, code) => document.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }))
    const hips = bones.find((x) => x.name === 'pelvis').matrixWorld.elements
    const corners = coat.geometry.getAttribute('position'), at3 = hero.position.clone()
    /** How far from the hips the coat reaches, as it is drawn (m). */
    window.reach = () => {
      hero.updateWorldMatrix(true, true)
      let far = 0
      for (let i = 0; i < corners.count; i += 11) {
        at3.fromBufferAttribute(corners, i)
        coat.localToWorld(coat.applyBoneTransform(i, at3))
        far = Math.max(far, Math.hypot(at3.x - hips[12], at3.y - hips[13], at3.z - hips[14]))
      }
      return far
    }
    /** Runs the city; the furthest the coat reached meanwhile (m), and how far the hero went. */
    window.walk = (seconds, stand = false) => {
      let far = 0, went = 0
      const at = hero.position.clone()
      for (let i = 0; i < seconds * 30; i++) {
        const way = Math.floor(i / 60) % 4
        if (i % 60 === 0 && !stand) {
          for (const c of ['KeyA', 'KeyD']) key('keyup', c)
          if (way % 2 === 0) key('keydown', way ? 'KeyA' : 'KeyD')
        }
        b.cityRun(1 / 30)
        went += at.distanceTo(hero.position)
        at.copy(hero.position)
        if (i % 3 === 0) far = Math.max(far, window.reach())
      }
      for (const c of ['KeyA', 'KeyD']) key('keyup', c)
      return { far: +far.toFixed(2), went: +went.toFixed(1), wave: b.cityRaid()?.raid?.phase ?? null }
    }
    window.look = () => {
      const p = hero.position, a = hero.rotation.y + Math.PI + 0.7
      b.cityView([p.x + 3.1 * Math.sin(a), p.y + 1.7, p.z + 3.1 * Math.cos(a)], [p.x, p.y + 0.95, p.z])
      b.cityRun(1 / 30, true)
    }
    window.hemsAt = () => Math.max(...hems.map((h) => h.bone.position.distanceTo(h.rest)))
  })
  // (the fight's own part of the raid is fetched in the first frames)
  await page.waitForTimeout(1500)
  await page.locator('button', { hasText: 'To the walls' }).first().evaluate((b) => b.click()).catch(() => {})
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    await B(() => window.look())
    await page.screenshot({ path: path.join(OUT, `${OWN}-${SIZE}-${name}${BEFORE ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88 })
    await page.setViewportSize({ width: 211, height: 98 })
  }
  let far = 0, went = 0, wave = null
  const each = []
  for (let s = 0; s < +SECONDS; s += 10) {
    const r = await B(() => window.walk(10))
    far = Math.max(far, r.far)
    went += r.went
    each.push(r.far)
    wave = r.wave
    // (the page's own frames go on, and with them whatever is fetched or made a piece a frame)
    await page.waitForTimeout(300)
  }
  ok('the hero walked the wall in a raid', went > 5 && !!wave, `${went.toFixed(1)} m, ${wave}`)
  ok('the coat stays with its wearer', far < COAT, `reaches ${each.join(', ')} m from the hips in each 10 s`)
  const still = async () => { await B(() => window.walk(3, true)); return B(() => window.hemsAt()) }
  let off = await still()
  ok('its hem is where it was cut once they stand', off < STILL, `${off.toFixed(2)} m off`)
  await shot('raid')
  await B(() => void window.__bastions.cityDefend(false))
  await page.waitForTimeout(500)
  const after = await B(() => window.walk(3))
  off = await still()
  ok('and after the raid', after.far < COAT && off < STILL, `reaches ${after.far} m, the hem ${off.toFixed(2)} m off`)
  await shot('after')
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

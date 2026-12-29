// A steady sprint in the built game (npm run build first): how the drawn hips go up and down from tick to tick, and whether the
// boots that stand stay where they are; in a duel or at home. PASS / FAIL, and with OUT eight moments of a stride from the side.
//   node src/features/sprint-smooth-bounce/lab/check.cjs
// env: ROOT=<folder> (dist; a build without the feature with BEFORE=1 only prints), WHERE=city, SIDE earth | water | fire | air,
//   VIEW=WxH (844x390), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const side = env.SIDE || 'fire'
const city = env.WHERE === 'city'
const before = !!env.BEFORE
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${city ? 'base' : 'duel'}-${side}-${width}x${height}${before ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok && !before) bad++; console.log(before ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }

/** `rows`: per tick the hips' height and both balls of the feet (m) */
function judge(rows) {
  const d = rows.slice(1).map((r, i) => (r.y - rows[i].y) * 100)
  const step = Math.max(...d.map(Math.abs))
  const jolt = Math.max(...d.slice(1).map((v, i) => Math.abs(v - d[i])))
  const h = rows.map((r) => r.y * 100)
  const pace = Math.hypot(rows.at(-1).x - rows[0].x, rows.at(-1).z - rows[0].z) / (rows.length - 1)
  // A boot stands while its ball is low and goes ahead at a tenth of the body's pace or less. How fast it goes meanwhile.
  let slid = 0
  let n = 0
  for (let i = 2; i < rows.length; i++) for (const k of [0, 1]) {
    const go = (j) => Math.hypot(rows[j].balls[k][0] - rows[j - 1].balls[k][0], rows[j].balls[k][2] - rows[j - 1].balls[k][2])
    if (go(i) < pace * 0.1 && go(i - 1) < pace * 0.1) { slid = Math.max(slid, go(i) * 1000); n++ }
  }
  return { step, jolt, rise: Math.max(...h) - Math.min(...h), slid, n, pace }
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    let bones = null
    /** `where`: the player's place, or null for the hero at home */
    window.__find = (where) => {
      bones = null
      for (const s of scenes) s.traverse((o) => {
        if (bones || o.name !== 'pelvis') return
        let home = false
        for (let top = o; top.parent; top = top.parent) {
          if (!top.visible) return
          if (top.parent.name.startsWith('base-hero-')) home = true
        }
        const e = o.matrixWorld.elements
        if (where ? Math.hypot(e[12] - where.x, e[14] - where.z) > 0.7 : !home) return
        bones = [o, o.getObjectByName('ball_l'), o.getObjectByName('ball_r')]
      })
      return !!bones?.every(Boolean)
    }
    window.__look = () => {
      for (const b of bones) b.updateWorldMatrix(true, false)
      const at = bones.map((b) => [...b.matrixWorld.elements.slice(12, 15)])
      return { x: at[0][0], y: at[0][1], z: at[0][2], balls: [at[1], at[2]] }
    }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  const shot = (n) => page.screenshot({ path: path.join(env.OUT, `${name}-${n}.jpg`), type: 'jpeg', quality: 88 })
  let rows
  if (city) {
    await B(() => { document.querySelector('[data-act="modes"]')?.click(); window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityHold(true))
    await page.mouse.click(5, height / 2)
    await B(() => window.__bastions.cityWarp(0, 28, Math.PI))
    await page.keyboard.down('KeyW')
    await page.keyboard.down('ShiftLeft')
    // (the city goes in steps of a 30th of a second, whatever it is asked for)
    rows = await B(() => {
      const H = window.__bastions
      H.cityRun(1e-3)
      window.__find(null)
      for (let i = 0; i < 45; i++) H.cityRun(1e-3)
      return Array.from({ length: 36 }, () => { H.cityRun(1e-3); return window.__look() })
    })
    if (env.OUT) { await B(() => window.__bastions.cityRun(1e-3, true)); await shot('sprint') }
    await page.keyboard.up('ShiftLeft')
    await page.keyboard.up('KeyW')
  } else {
    await B((el) => {
      window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: 'stand' } })
    }, side)
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await B(async () => {
      const H = window.__bastions
      H.skipIntro()
      H.freezeSim(true)
      for (let i = 0; i < 80; i++) {
        const d = H.duelInfo()
        if (H.snapshot().state === 'play' && !H.flow().countdown && d.phase === 'fight' && !d.standoff) break
        H.skipIntro()
        if (d.active) H.duelSetup({ standoff: false })
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.advanceSim(0.3)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(600, true)
      H.advanceSim(1.2)
    })
    /** across the field with the sprint held; `s` seconds until it is looked at */
    const go = (s) => B((s) => {
      const H = window.__bastions
      H.hold({ forward: 0, strafe: 0, sprint: false })
      H.advanceSim(1.6)
      const yaw = H.trial2Info().camYaw
      const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)]
      H.warp(-sx * 17 + sz * 6, -sz * 17 - sx * 6)
      H.warpFoe(-sx * 17 - sz * 12, -sz * 17 + sx * 12)
      H.hold({ forward: 1, strafe: 0, sprint: true })
      H.playOut(s, 1 / 60)
      return window.__find(H.snapshot().player)
    }, s)
    say('the body is found', await go(1.4))
    rows = await B(() => Array.from({ length: 75 }, () => { window.__bastions.playOut(1 / 60, 1 / 60); return window.__look() }))
    for (let i = 0; env.OUT && i < 12; i++) {
      if (!i) await go(1.5)
      await B(() => {
        const H = window.__bastions
        const { x, z } = H.snapshot().player
        const y = H.trial2Info().camYaw
        H.pinCamera([x + Math.cos(y) * 3.6, 1.1, z - Math.sin(y) * 3.6], [x, 1, z])
        H.frameCost(1, false, H.filmClock())
      })
      await shot(String(i).padStart(2, '0'))
      await B(() => { window.__bastions.pinCamera(null); window.__bastions.playOut(1 / 60, 1 / 60) })
    }
    say('the match goes on', await B(() => window.__bastions.snapshot().state === 'play'))
  }
  const r = judge(rows)
  const hz = city ? 30 : 60
  say('it is a sprint', r.pace * hz > (city ? 6.8 : 8), `${(r.pace * hz).toFixed(2)} m/s`)
  say('the hips rise and fall without a jolt', r.step < (city ? 6.2 : 3.8) && r.jolt < (city ? 5 : 2.2), `${r.step.toFixed(1)} cm in a tick at most, changing by ${r.jolt.toFixed(1)}; ${r.rise.toFixed(1)} cm in all`)
  say('the boots stand', r.n > 5 && r.slid < 8, `${r.slid.toFixed(1)} mm in a tick at most, ${r.n} ticks`)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// The hero in the line, in the built game: npm run build, then OUT=<dir outside the repo> node src/features/siege-bf-player-in-line/lab/check.cjs
// Both phone sizes; the line beside a standing hero, keeping level on a walk, braced, a hero out ahead, a cheer.
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
let [width, height] = [844, 390]
const el = env.EL || 'flame'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' }
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${width}x${height}`, what, typeof more === 'string' ? more : JSON.stringify(more)) }

;(async () => {
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing']
  let browser
  try {
    browser = await chromium.launch({ executablePath: env.CHROME_PATH, args })
  } catch (e) {
    console.warn('Trying bundled Chromium', e.message.slice(0, 80))
    browser = await chromium.launch({ args: [...args, '--no-zygote', '--single-process', '--in-process-gpu'] })
  }
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => { console.error(e.message); errors.push(e.message) })
  page.on('console', (m) => { if (/siege-bf-player-in-line|followers stay|THREE.WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, el)
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `line-${width}x${height}-${n}.png`) }) } }
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (!f.startsWith(root)) { res.writeHead(403); return res.end() }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html')
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log('Game ready')
  await B((e) => void window.__bastions.startSiege('attacker', e, 'stone'), el)
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.freezeSim(true))
  const info = () => B(() => window.__bastions.siegeInfo().followers.find((q) => q.id === 'siege-bf-player-in-line') ?? null)
  say('the line has joined the attack', !!(await info()))

  /** Allies within `r` m of the hero, and foes. */
  const around = (r) => B((r) => {
    const m = window.__bastions.siegeMatch()
    const h = m.hero
    let ally = 0, foe = 0
    for (const b of m.bands.values()) for (const s of b.q.members) {
      if (!s.alive || Math.hypot(s.x - h.x, s.z - h.z) > r) continue
      if (b.q.side === 'attack') ally++
      else foe++
    }
    return { ally, foe, x: +h.x.toFixed(1), z: +h.z.toFixed(1) }
  }, r)
  const sim = (s) => B((s) => { for (let t = 0; t < s; t += 0.1) window.__bastions.advanceSim(0.1) }, s)
  const camp = await B(() => window.__bastions.siegeMatch().ground.field.camp.maxZ)
  const foeBand = await B(() => {
    const m = window.__bastions.siegeMatch()
    let best = null
    for (const b of m.bands.values()) if (b.q.side === 'defend' && b.q.members.length && !b.onWall && (!best || Math.abs(b.proxy.x) < Math.abs(best.x))) best = { x: b.proxy.x, z: b.proxy.z }
    return best
  })
  console.log({ camp, foeBand })

  for (const size of [[844, 390], [390, 844]]) {
    width = size[0]
    height = size[1]
    await page.setViewportSize({ width, height })
    // 1. Standing among the army: how soon are they at the hero's side?
    await B((z) => { const b = window.__bastions; b.pinCamera(null); b.warp(1.5, z); b.hold({ yaw: 0 }); b.advanceSim(0.05) }, camp + 6)
    let reach = null
    for (let t = 0.1; t <= 3; t += 0.1) {
      await sim(0.1)
      const a = await around(3.4)
      if (a.ally >= 4) { reach = +t.toFixed(1); break }
    }
    say('four allies at the hero’s side within about a second', reach !== null && reach <= 1.4, { seconds: reach, ...(await info()) })
    await sim(1.2)
    await frames(6)
    await shot('1-stand')
    await B(([x, z]) => window.__bastions.pinCamera([x + 9, 3.2, z - 1], [x, 0.9, z + 1.2]), [1.5, camp + 6])
    await frames(4)
    await shot('1-stand-side')
    // 2. Walking on at the Base walk toward the wall.
    await B(() => { const b = window.__bastions; b.pinCamera(null); b.hold({ yaw: 0, forward: 0.45 }) })
    await sim(4)
    const walk = await around(4.5)
    say('the line keeps level on a walk', walk.ally >= 4, walk)
    await frames(6)
    await shot('2-walk')
    // 3. Holding in front of the enemy: braced.
    if (foeBand) {
      await B(([x, z]) => { const b = window.__bastions; b.hold({ yaw: 0 }); b.warp(x, z); b.advanceSim(0.05) }, [foeBand.x, foeBand.z - 25])
      // (their own squads come up with them first)
      await B(([x, z]) => {
        const m = window.__bastions.siegeMatch()
        let k = 0
        for (const b of m.bands.values()) if (b.q.side === 'attack' && k < 2) {
          b.q.members.forEach((s, i) => { s.x = x + (k ? 2 : -2) + (i % 3) - 1; s.z = z - 1.5 - Math.floor(i / 3) })
          m.army.holdAt(b.q, x + (k ? 2 : -2), z - 1.5, { yaw: 0 })
          k++
        }
      }, [foeBand.x, foeBand.z - 25])
      await sim(2)
      const held = await info()
      say('braced while the hero holds before the foe', held.braced && held.escorts >= 4, held)
      await frames(6)
      await shot('3-brace')
      await B(([x, z]) => window.__bastions.pinCamera([x - 8, 3, z - 4], [x, 0.9, z + 2]), [foeBand.x, foeBand.z - 25])
      await frames(4)
      await shot('3-brace-side')
      await B(() => window.__bastions.pinCamera(null))
      // 4. Out ahead of the line, alone.
      await B(([x, z]) => { const b = window.__bastions; b.warp(x, z); b.advanceSim(0.05) }, [foeBand.x + 3, foeBand.z - 12])
      await sim(2.5)
      const out = await info()
      const a = await around(4)
      say('a hero out ahead draws the foes and the help', out.tally.alone >= 1 && a.foe >= 2, { ...out, ...a })
      await frames(6)
      await shot('4-alone')
      // 5. The enemy champion falls beside the hero: a cheer, then the surge.
      await B(([x, z]) => { const b = window.__bastions; b.warp(x, z); b.advanceSim(0.05) }, [1.5, camp + 8])
      await sim(2)
      await B(() => {
        const m = window.__bastions.siegeMatch()
        const h = m.hero
        const c = m.champions.find((q) => q.side === 'defender')
        if (!c) return
        if (!c.up) Object.assign(c, { up: true, hp: c.maxHp })
        Object.assign(c, { x: h.x + 2, z: h.z + 3 })
        m.strikeAt('attacker', 320001, 1e6, 0, h.x, h.z)
      })
      await sim(0.7)
      const cheer = await info()
      say('the line cheers a beaten elemental fighter', cheer.tally.beats >= 1 && cheer.tally.cheered >= 4, cheer)
      await frames(4)
      await shot('5-cheer')
      await sim(1.6)
      await frames(4)
      await shot('5-surge')
    }
  }
  say('no errors', !errors.length, errors.join('\n').slice(0, 1500))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

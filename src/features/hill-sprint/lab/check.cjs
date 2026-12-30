// A sprint over the hills of the first map in the built game, in Bastion Siege (npm run build first), measured on the bones that are drawn. PASS / FAIL,
// about a minute, most of it loading.
//   node src/features/hill-sprint/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), EL=fire|water|earth|air, OUT=<folder> for a
//   film strip from the side, uphill and downhill; with SIZE=844x390 (or 390x844) a picture of the page as it is played too
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', ROOT = 'dist', BEFORE, OUT, SIZE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', what, more) }
const tag = `${EL}${BEFORE ? '-before' : ''}`

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 240, height: 240 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const NAMES = ['ball_l', 'ball_r', 'calf_l', 'calf_r', 'thigh_l', 'thigh_r']
    const find = () => {
      const p = H().snapshot().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.7) hips = o
      })
      return hips && NAMES.map((n) => hips.getObjectByName(n))
    }
    const ground = (x, z) => H().groundHere(x, z).h
    /** straight ways of 16 m over the middle of the map, nothing but hill under them: [x, z, yaw, metres risen a metre] */
    window.__ways = () => {
      const got = []
      for (let x = -34; x <= 34; x += 4) for (let z = -34; z <= 34; z += 4) for (let k = 0; k < 8; k++) {
        const yaw = (k * Math.PI) / 4
        const h = []
        for (let d = 0; d <= 16; d++) h.push(ground(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d))
        const rises = h.slice(1).map((y, i) => y - h[i]).slice(5)
        const mean = rises.reduce((a, b) => a + b, 0) / rises.length
        const [low, high] = [Math.min(...rises), Math.max(...rises)]
        if (Math.abs(mean) > 0.11 && Math.abs(mean) < 0.21 && low * high > 0 && high - low < 0.14) got.push([x, z, yaw, mean])
      }
      return got
    }
    const put = ([x, z, yaw]) => {
      H().filmLook(true)
      H().stillFoes(999, true)
      H().hold({ yaw: yaw + Math.PI })
      H().warp(x, z)
      H().playOut(0.6, 1 / 60)
    }
    window.__run = (way, film) => {
      put(way)
      const bones = find()
      const p0 = H().snapshot().player
      const r = { knee: 0, jolt: 0, jolts: 0, n: 0, way: 0, fast: 0, turned: 0, state: '' }
      let [was, went, last] = [null, null, p0]
      const shots = []
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      for (let i = 0; i < 100; i++) {
        H().hold({ yaw: way[2] + window.__face, forward: 1, sprint: true })
        r.state = H().playOut(1 / 60 - 1e-5, 1 / 60)[0].me
        const p = H().snapshot().player
        const [vx, vz] = [p.x - last.x, p.z - last.z]
        const v = Math.hypot(vx, vz) || 1
        last = p
        const y = ground(p.x, p.z)
        const at = bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12] - p.x, e[13] - y, e[14] - p.z] })
        const go = was && at.map((a, k) => a.map((q, j) => q - was[k][j]))
        const straight = (vx * Math.sin(way[2]) + vz * Math.cos(way[2])) / v
        if (i > 45 && went && /^loco Sprint/.test(r.state) && straight > 0.97) {
          r.n++
          r.way += v
          r.fast = Math.max(r.fast, v * 60)
          const jolt = Math.max(...go.slice(0, 4).map((a, k) => Math.hypot(...a.map((q, j) => q - went[k][j])))) * 100
          r.jolt = Math.max(r.jolt, jolt)
          r.jolts += jolt
          for (const k of [0, 1]) {
            const [t, q] = [at[4 + k], at[2 + k]]
            r.knee = Math.max(r.knee, Math.atan2(((q[0] - t[0]) * vx + (q[2] - t[2]) * vz) / v, t[1] - q[1]) * 57.3)
          }
        }
        if (film && i >= 60 && i % 2 === 0 && shots.length < 9) {
          const [sx, sz] = [Math.cos(way[2]), -Math.sin(way[2])]
          const k = ground(p.x + sx * 3, p.z + sz * 3) - y
          H().pinCamera([p.x + sx * 3, 1 - k, p.z + sz * 3], [p.x, 0.85, p.z])
          H().frameCost(1, false, H().filmClock())
          const s = Math.min(c.width, c.height)
          const shot = document.createElement('canvas')
          shot.width = shot.height = 240
          shot.getContext('2d').drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, 240, 240)
          shots.push(shot)
        }
        was = at
        went = go
      }
      H().pinCamera(null)
      r.jolts /= r.n || 1
      if (!film) return r
      const sheet = document.createElement('canvas')
      sheet.width = 240 * shots.length
      sheet.height = 240
      shots.forEach((s, k) => sheet.getContext('2d').drawImage(s, 240 * k, 0))
      return { ...r, url: sheet.toDataURL('image/jpeg', 0.92) }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((el) => void window.__bastions.startMode(el, { mode: 'siege', map: 'bastions', teams: 'duo', weather: 'clear' }), EL)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 80; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown) break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(true)
    // (which way "ahead" is for the camera)
    window.__face = 0
    H.filmLook(true)
    H.stillFoes(999, true)
    const a = H.snapshot().player
    H.hold({ yaw: 0, forward: 1 })
    H.playOut(0.4, 1 / 60)
    const b = H.snapshot().player
    window.__face = -Math.atan2(b.x - a.x, b.z - a.z)
  })
  const all = await B(() => window.__ways())
  for (const [name, up] of [['uphill', 1], ['downhill', -1]]) {
    const ways = all.filter((w) => w[3] * up > 0)
    const step = Math.max(1, Math.floor(ways.length / 14))
    const runs = []
    for (let i = 0; i < ways.length && runs.length < 6; i += step) {
      const r = await B((w) => window.__run(w), ways[i])
      if (r.n > 30) runs.push({ ...r, w: ways[i] })
    }
    const mean = (k) => runs.reduce((a, r) => a + r[k], 0) / runs.length
    const told = `${runs.length} runs of ${ways.length} ways, knees to ${mean('knee').toFixed(0)} degrees, hardest jolt ${mean('jolt').toFixed(0)} cm (mean ${mean('jolts').toFixed(1)}), up to ${mean('fast').toFixed(1)} m/s, slope ${runs.map((r) => r.w[3].toFixed(2)).join(' ')}`
    say(`${EL}: ${name}, knees are driven`, runs.length > 1 && mean('knee') > 89, told)
    // (over level ground at the 13 to 14 m/s of a siege it is 9 to 10 cm, in tests/hill-sprint.vitest.ts; it was 14 to 19 on these hills)
    say(`${EL}: ${name}, legs run evenly`, runs.length > 1 && mean('jolts') < 11.5)
    if (OUT && runs.length) {
      fs.mkdirSync(OUT, { recursive: true })
      const s = await B((w) => window.__run(w, true), runs[0].w)
      fs.writeFileSync(path.join(OUT, `${tag}-${name}.jpg`), Buffer.from(s.url.split(',')[1], 'base64'))
      if (SIZE && up > 0) {
        const [width, height] = SIZE.split('x').map(Number)
        await page.setViewportSize({ width, height })
        await B((w) => { window.__run(w); window.__bastions.filmLook(false); window.__bastions.frameCost(1, false, window.__bastions.filmClock()) }, runs[0].w)
        await page.waitForTimeout(300)
        await page.screenshot({ path: path.join(OUT, `${tag}-page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
        await page.setViewportSize({ width: 240, height: 240 })
      }
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

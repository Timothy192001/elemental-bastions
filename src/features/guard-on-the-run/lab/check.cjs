// A guard raised in the middle of a run in the built game (npm run build first), measured on the bones that are drawn: PASS / FAIL,
// about a minute, most of it the game loading. The opponent stands far off.
//   EL=fire OUT=<folder> node src/features/guard-on-the-run/lab/check.cjs
// env: EL=fire|water|earth|air, OUT (a film strip from the side, and the page at 844x390 and 390x844), ROOT=<folder> (dist; a build
// from before shows what it was), PART=page (that picture alone, nothing measured). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', ROOT = 'dist', OUT, PART = '' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${EL}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 240 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const find = () => {
      const p = H().duelInfo().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.8) hips = o
      })
      let top = hips
      while (!top.getObjectByName('hand_l') || !top.getObjectByName('ball_l')) top = top.parent
      return ['pelvis', 'ball_l', 'ball_r', 'hand_l', 'hand_r'].map((n) => top.getObjectByName(n))
    }
    /** A run, and the guard from frame 0 on; `each` is called after every frame. */
    window.__run = (sprint, then, late, each) => {
      H().hold({ yaw: 0 })
      H().stillFoes(999, true)
      H().duelHeal()
      H().warp(0, -16)
      H().warpFoe(0, 24)
      H().playOut(1.2, 1 / 30)
      const bones = find()
      const rows = []
      for (let i = -50 - late; i < 50; i++) {
        H().hold(i < 0 ? { yaw: 0, forward: 1, sprint } : { yaw: 0, forward: then, sprint: false, block: true })
        H().playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H().duelInfo().player
        const y = H().groundHere(p.x, p.z).h
        const at = bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12] - p.x, e[13] - y, e[14] - p.z] })
        if (i >= -2) rows.push({ i, z: p.z, at })
        each?.(i, p, y)
      }
      let [boot, hand, glide] = [0, 0, 0]
      for (let n = 2; n < rows.length; n++) {
        const [a, b, c] = [rows[n], rows[n - 1], rows[n - 2]]
        for (const k of [1, 2, 3, 4]) {
          const j = Math.hypot(...[0, 1, 2].map((d) => a.at[k][d] - 2 * b.at[k][d] + c.at[k][d]))
          if (k < 3) boot = Math.max(boot, j)
          else hand = Math.max(hand, j)
        }
        // (a boot that stands: low, and still in the world)
        const still = [1, 2].some((k) => a.at[k][1] < 0.06 && Math.abs(a.z + a.at[k][2] - b.z - b.at[k][2]) < 0.012)
        if (a.i < 15 && !still) glide += Math.abs(a.z - b.z)
      }
      const hips = rows.map((r) => r.at[0][1])
      return { boot, hand, glide, sunk: hips.at(-1) - Math.min(...hips) }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, EL === 'earth' ? 'fire' : 'earth'])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.freezeSim(true)
  })
  const cases = [['a jog, and on', false, 1], ['a jog, to a stop', false, 0], ['a sprint, and on', true, 1], ['a sprint, to a stop', true, 0], ['a jog, and back', false, -1]]
  for (const [name, sprint, then] of PART ? [] : cases) {
    // (where in the stride it comes is chance: eight of them)
    const got = await B(([s, t]) => [0, 3, 6, 9, 12, 15, 18, 21].map((late) => window.__run(s, t, late)), [sprint, then])
    const cm = (k) => got.map((g) => Math.round(g[k] * 100))
    const mean = (k) => Math.round(got.reduce((n, g) => n + g[k], 0) / got.length * 100)
    if (then > 0) say(`guard out of ${name}: they brake on a boot`, mean('glide') < (sprint ? 60 : 32), `${mean('glide')} cm with none still (${cm('glide').join(' ')})`)
    if (!then) say(`guard out of ${name}: no squat`, Math.max(...cm('sunk')) < 9, `hips sink, cm: ${cm('sunk').join(' ')}`)
    say(`guard out of ${name}: hands and boots`, Math.max(...cm('hand')) < 34, `hardest jolt in a frame, cm: hands ${cm('hand').join(' ')}, boots ${cm('boot').join(' ')} (mean ${mean('boot')})`)
  }
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    if (!PART) fs.writeFileSync(path.join(OUT, `strip-${EL}.jpg`), Buffer.from((await B(() => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const [w, h] = [170, 210]
      const sheet = document.createElement('canvas')
      sheet.width = w * 9
      sheet.height = h * 2
      const g = sheet.getContext('2d')
      // (where in the stride it comes: for each the place in which it looked worst)
      for (const [row, then, late] of [[0, 1, 18], [1, 0, 0]]) window.__run(false, then, late, (i, p, y) => {
        const n = [-1, 2, 4, 6, 8, 10, 12, 15, 19].indexOf(i)
        if (n < 0) return
        // (from behind the wall, so that it does not stand before the legs)
        H.pinCamera([p.x + 2.7, y + 1, p.z - 0.9], [p.x, y + 0.86, p.z])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width / w, c.height / h)
        g.drawImage(c, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s, w * n, h * row, w - 2, h - 2)
      })
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    })).split(',')[1], 'base64'))
    for (const [width, height] of [[844, 390], [390, 844]]) {
      // (now and then the browser is not ready to be resized)
      for (let k = 0; ; k++) {
        try { await page.setViewportSize({ width, height }); break } catch (e) { if (k > 4) throw e }
        await page.waitForTimeout(400)
      }
      // (played by the game's own frames: `filmLook` draws none)
      await B(async () => {
        const H = window.__bastions
        const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)) }
        H.filmLook(false)
        H.warp(0, -16)
        H.warpFoe(0, -6)
        H.hold({ yaw: 0, forward: 1 })
        H.freezeSim(false)
        await frames(8)
        H.hold({ yaw: 0, forward: 1, block: true })
        await frames(4)
        H.freezeSim(true)
        await frames(2)
      })
      await page.screenshot({ path: path.join(OUT, `page-${EL}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

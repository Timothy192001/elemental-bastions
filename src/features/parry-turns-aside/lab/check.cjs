// A parry in the built game (npm run build first), measured on the bones that are drawn: PASS / FAIL, about a minute, most of it the
// game loading. A real opponent strikes, and Block is tapped until one of the blows is parried.
//   EL=fire OUT=<folder> node src/features/parry-turns-aside/lab/check.cjs
// env: EL=fire|water|earth|air, OUT (the page at 844x390 and 390x844, in the middle of a parry), ROOT=<folder> (dist; a build from
// before fails). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', ROOT = 'dist', OUT } = process.env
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
    const NAMES = ['hand_l', 'hand_r', 'foot_l', 'foot_r', 'upperarm_l', 'upperarm_r']
    const find = () => {
      const p = H().duelInfo().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.6) hips = o
      })
      return NAMES.map((n) => hips.getObjectByName(n))
    }
    /** Blows of the opponent met with taps on Block, until one is parried; then `ticks` more. Rows from the parry on. */
    window.__parry = (ticks) => {
      // (a round may just have ended)
      H().hold({ yaw: 0 })
      for (let i = 0; i < 300 && H().duelInfo().phase !== 'fight'; i++) H().playOut(1 / 30, 1 / 30)
      H().stillFoes(0)
      H().duelHeal()
      H().warp(0, -3)
      H().warpFoe(0, -1, true)
      H().playOut(0.5, 1 / 30)
      H().combatLog(true)
      const bones = find()
      const rows = []
      for (let i = 0; i < 3000 && rows.length < ticks; i++) {
        if (i % 120 === 0) { H().duelHeal(); H().healFoes() }
        const { player: p, foe: f } = H().duelInfo()
        const yaw = Math.atan2(f.x - p.x, f.z - p.z)
        H().hold({ yaw, block: rows.length > 0 || i % 26 > 4, forward: !rows.length && Math.hypot(f.x - p.x, f.z - p.z) > 2.4 ? 1 : 0 })
        H().playOut(1 / 60 - 1e-5, 1 / 60)
        if (!rows.length && !H().combatLog(true).some((e) => e.kind === 'parried' && e.on === p.id)) continue
        const at = H().duelInfo().player
        rows.push({ yaw, at: bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12] - at.x, e[13], e[14] - at.z] }) })
      }
      return rows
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
  const rows = await B(() => window.__parry(36))
  say('a blow is parried', rows.length === 36)
  let [fast, away] = [0, 0]
  for (let i = 1; i < rows.length; i++) {
    const { at, yaw } = rows[i]
    for (const k of [0, 1]) fast = Math.max(fast, Math.hypot(...[0, 1, 2].map((d) => at[k][d] - rows[i - 1].at[k][d])) * 60)
    // (across the shoulders, against across the way to the opponent)
    const x = at[4][0] - at[5][0]
    const z = at[4][2] - at[5][2]
    away = Math.max(away, Math.abs(Math.atan2(x * Math.sin(yaw) + z * Math.cos(yaw), x * Math.cos(yaw) - z * Math.sin(yaw))) * 180 / Math.PI)
  }
  say('a hand sweeps, it does not flicker', fast < 18, `${fast.toFixed(0)} m/s at its fastest`)
  say('the chest stays to the opponent', away < 85, `${away.toFixed(0)} degrees away at most`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    for (const [width, height] of [[844, 390], [390, 844]]) {
      // (now and then the browser is not ready to be resized)
      for (let k = 0; ; k++) {
        try { await page.setViewportSize({ width, height }); break } catch (e) { if (k > 4) throw e }
        await page.waitForTimeout(400)
      }
      await B(() => { window.__parry(12); window.__bastions.frameCost(1, false, window.__bastions.filmClock()) })
      await page.screenshot({ path: path.join(OUT, `page-${EL}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

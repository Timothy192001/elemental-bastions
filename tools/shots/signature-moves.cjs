// The twelve signature moves (bending-signature-moves.ts) in the built game, equipped and pressed as a player does it:
// the three of an element are put on buttons 1-3 of the first set in Settings -> Moves (real clicks), then a match of each
// mode starts and every one goes off by its number key (a real key press; on a phone a real tap) at a foe ahead: it starts, stands on the field,
// spends stamina and hurts them; Switch Set goes round. In Trial 2: SIGNATURES=1 tools/shots/trial2.cjs.
// env: ROOT (dist), PORT (47620), EL (earth), MODES=siege,stand,... (siege), PHONE=1 (844x390 touch), QUALITY (low), SHOTS=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field' }
const SPOT = { siege: [30, 12], conquest: [30, 12], depth: [30, 12], stand: [24, 24] }
const SIGNATURES = { earth: ['stone-jaws', 'falling-mountain', 'magma-rift'], water: ['serpent-tide', 'hail-lances', 'maelstrom'], fire: ['twin-dragons', 'ball-lightning', 'fire-whirl'], air: ['downburst', 'sky-prison', 'thunderclap'] }
const EL = env.EL || 'earth'
const MODES = (env.MODES || 'siege').split(',')

function serve(port) {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    const body = fs.readFileSync(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length })
    res.end(body)
  })
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)))
}

let bad = 0
const say = (ok, where, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${EL} ${where}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}

;(async () => {
  const server = await serve(Number(env.PORT || 47620))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const [width, height] = env.PHONE ? [844, 390] : [1280, 800]
  const ctx = await browser.newContext(env.PHONE ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  const frames = () => B(() => new Promise((r) => { let n = 0; const f = () => (++n > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
  const shot = async (name) => {
    if (!env.SHOTS) return
    await frames()
    await page.screenshot({ path: path.join(env.SHOTS, `${EL}-${name}.jpg`), quality: 82, timeout: 180000 })
  }

  // ---- the set, made in Settings -> Moves ----
  const click = (sel) => page.click(sel, { timeout: 90000 })
  await B(() => window.__bastions.openSettings())
  await click('[role=tab]:has-text("Moves")')
  await click(`.ebl5 [data-act="kit:${EL}"]`)
  await click('.ebl5 [data-act="slot:0"]')
  for (const id of SIGNATURES[EL]) await click(`.ebl5 [data-act="move:${id}"]`)
  const five = await B(() => [...document.querySelectorAll('.ebl5-slot')].map((b) => b.dataset.move))
  say(SIGNATURES[EL].every((id, i) => five[i] === id), 'Moves tab', 'the three are on buttons 1 to 3', five)
  await shot('panel')
  await page.keyboard.press('Escape')

  for (const mode of MODES) {
    await B(([mode, map, el]) => window.__bastions.startMode(el, { mode, map, bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: mode === 'duel' ? 'stand' : null } }), [mode, MAPS[mode], EL])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
    await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
    await frames()
    await B(() => { const H = window.__bastions; H.skipIntro(); H.stillFoes(60); for (let i = 0; i < 80 && (i < 12 || (H.duelInfo().active && H.duelInfo().phase !== 'fight')); i++) { H.setHealth(1); H.advanceSim(0.25) } })
    if (SPOT[mode]) await B((at) => { const H = window.__bastions; H.warp(...at); H.advanceSim(0.5) }, SPOT[mode])
    for (const [i, id] of SIGNATURES[EL].entries()) {
      await B(() => {
        const H = window.__bastions
        H.stillFoes(60)
        H.setHealth(1)
        H.hold({})
        H.advanceSim(4)
        // (Last Stand: the wave has to have come, and its first are still far off)
        for (let k = 0; k < 40 && !(H.nearestFoe()?.hp > 0); k++) { H.setHealth(1); H.advanceSim(1) }
        // (and whoever has only just come cannot be hurt for 1.8 s)
        for (let k = 0; k < 20; k++) { H.healFoes(); H.advanceSim(0.1) }
        const p = H.snapshot().player
        const yaw = H.trial2Info().camYaw
        H.warpFoe(p.x + Math.sin(yaw) * 5.5, p.z + Math.cos(yaw) * 5.5, true)
        H.healFoes()
        H.setHealth(1)
        H.advanceSim(0.05)
      })
      // (the clock stands still meanwhile: the game forgets a press that a slow picture kept waiting)
      await B(() => { const t = performance.now(); performance.now = () => t })
      if (env.PHONE) {
        const at = await B((id) => { const r = document.querySelector(`#touch .ebe-mv[data-move="${id}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, id)
        await page.touchscreen.tap(...at)
      } else await page.keyboard.press(`Digit${i + 1}`)
      const seen = await B((id) => {
        const H = window.__bastions
        const was = H.trial2Info().me.stamina
        window.__hp = H.nearestFoe()?.hp ?? 0
        window.__landed = H.trial2Info().stats.landed
        const o = { started: false, thing: false, spent: 0 }
        for (let k = 0; k < 44; k++) {
          H.healFoes() // (or a teammate fells them first)
          H.advanceSim(1 / 60)
          const v = H.trial2Info()
          o.started ||= v.me.move === id
          o.thing ||= v.things.some((t) => t.kind === 'sign')
          o.spent = Math.max(o.spent, Math.round(was - v.me.stamina))
        }
        delete performance.now
        return o
      }, id)
      await shot(`${mode}-${id}-a`)
      await B(() => { for (let k = 0; k < 9; k++) { window.__bastions.healFoes(); window.__bastions.advanceSim(0.05) } })
      await shot(`${mode}-${id}-b`)
      const after = await B(() => {
        const H = window.__bastions
        for (let k = 0; k < 30; k++) H.advanceSim(0.1)
        return { landed: H.trial2Info().stats.landed - window.__landed, foe: [Math.round(window.__hp), Math.round(H.nearestFoe()?.hp ?? 0)] }
      })
      say(seen.started && seen.thing && seen.spent >= 20 && after.landed > 0, mode, id, { ...seen, ...after })
    }
  }
  say(errors.length === 0, 'page', 'no errors', errors.slice(0, 6))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} FAILED` : 'all good')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

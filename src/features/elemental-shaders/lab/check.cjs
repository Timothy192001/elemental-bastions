// The shaders in the built game (npm run build first): PASS / FAIL and pictures.
// env: PART=duel / city / raid (one after the other; they can run side by side), FACTION (flame), FOE (tide), MODE (duel),
// QUALITY (low; the game's own setting), PHONE=1 (844x390 touch), OUT=<folder>, ROOT (dist), TIME (goldenHour)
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
const faction = env.FACTION || 'flame'
const foe = env.FOE || 'tide'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const phone = !!env.PHONE
const part = (p) => !env.PART || env.PART === p
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: phone ? { width: 844, height: 390 } : { width: 960, height: 600 }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\./.test(m.text()) && !/KHR_parallel|already non-indexed/.test(m.text()))) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // every scene that is drawn, with the discs of ours in it: that is all that can be seen of a plugin from outside
    window.astra = () => {
      const out = []
      for (const s of window.scenes ?? []) s.traverse((o) => { if (o.name.startsWith('astra-')) out.push({ look: o.name.slice(6), on: o.visible && o.parent.visible, at: o.position.toArray().map((v) => +v.toFixed(2)), high: o.material.defines.ASTRA_HIGH, p: o.material.uniforms.uProgress.value, level: +o.material.uniforms.uIntensity.value.toFixed(2) }) })
      return out
    }
    // (three.js tells whoever listens here of every scene and renderer it makes)
    window.scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.scenes.push(e.detail) })
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const discs = () => page.evaluate(() => window.astra())
  const frames = (n = 3) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    // (drawn without a graphics card the frames are so slow that the high version has long been taken away)
    if (env.QUALITY === 'high') {
      await page.evaluate(() => { for (const s of window.scenes) s.traverse((o) => { if (o.name.startsWith('astra-')) { o.material.defines.ASTRA_HIGH = 1; o.material.needsUpdate = true } }) })
      await frames(1)
    }
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 84 })
  }
  say('nothing in the menu', !(await discs()).length)

  if (part('duel')) {
    const mode = env.MODE || 'duel'
    await page.evaluate(([e, m, f]) => { void window.__bastions.startMode(e, { mode: m, ...(m === 'duel' ? { map: 'ruined-plain' } : {}), duel: { foe: f, rounds: 3, standoff: false, dojo: null } }) }, [element[faction], mode, element[foe]])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => { const h = window.__bastions; h.skipIntro(); h.advanceSim(5) })
    await frames()
    let d = await discs()
    say('eight discs in a duel', d.length === 8, d.map((x) => x.look).join())
    await page.evaluate(() => {
      const h = window.__bastions
      const { player: p, foe: f } = h.duelInfo()
      h.pinCamera([f.x - 5, 3.4, f.z + 3], [f.x, 0.9, f.z])
      h.labStrike(f.id, null, false, 24)
    })
    await frames(2)
    // (held, or the burst is over before the picture is taken)
    await page.evaluate(() => { window.__bastions.pause(true); document.getElementById('ebf-pause').style.opacity = 0 })
    d = await discs()
    say('a blow bursts', d.filter((x) => x.on && x.level > 0.05).length >= 2, JSON.stringify(d.filter((x) => x.on)))
    await shot(mode)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(4)
    say('and nothing is left of it in the menu', !(await discs()).length)
  }

  if (part('city') || part('raid')) {
    const info = () => page.evaluate(() => window.__bastions.cityInfo())
    const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
    await page.evaluate((t) => window.__bastions.openCity(undefined, { quality: 'low', time: t }), env.TIME || 'goldenHour')
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    /** (a wave is only there some of the time: in the middle of one) */
    const wave = (z) => page.waitForFunction((at) => window.astra().some((d) => Math.abs(d.at[2] - at) < 1 && d.on && (d.p < 0 || (d.p > 0.4 && d.p < 0.6))), z, { polling: 'raf' })
    const see = async (n, from, to, z) => {
      await page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
      await run(0.05, true)
      await frames(3)
      if (z) await wave(z)
      await run(0.02, true)
      await shot(n)
    }
    await see('gate', [5, 5, 24], [0, 0.5, 36], 35)
    let d = await discs()
    say('three landmarks', d.length === 3, JSON.stringify(d))
    if (part('city')) {
      await page.click('.ebct-views [data-do="city"]')
      await see('centre', [7, 6, -4], [0, 1, 8], 7.4)
      await see('citadel', [2, 4.5, -14], [0, 0.5, -25], -23.6)
    }
    if (part('raid')) {
      await page.click('.ebct-views [data-do="defend"]')
      await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
      await frames()
      await page.evaluate(() => { const h = window.__bastions; h.cityWarp(12, 43.4, 0, 7); h.cityRun(0.2) })
      await page.keyboard.press('KeyE')
      await run(0.6)
      say('at a cannon', !!(await info()).defense.manning)
      await page.evaluate(() => window.__bastions.cityView(null))
      await page.keyboard.press('Space')
      // a frame of ours for every step of the raid, as the game has it
      let shell = null
      let flash = false
      for (let i = 0; i < 90 && !shell; i++) {
        await run(1 / 30)
        await frames(1)
        d = (await discs()).filter((x) => x.on && x.level > 0.05)
        if (!flash && d.length) {
          flash = true
          await run(0.01, true)
          await shot('muzzle')
        }
        shell = d.find((x) => x.at[2] > 50)
      }
      say('its muzzle flashes and its shell bursts', flash && !!shell, JSON.stringify(shell))
      if (shell) await see('shell', [shell.at[0] + 6, 7, shell.at[2] - 11], shell.at)
      await page.evaluate(() => window.__bastions.cityDefend(false))
      await frames()
      say('the landmarks are back in the outpost', (await discs()).some((x) => x.on))
    }
    await page.evaluate(() => window.__bastions.closeCity())
    await frames(4)
    say('and gone with the city', !(await discs()).length)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

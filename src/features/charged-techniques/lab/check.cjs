// Charged techniques in the built game (npm run build first): PASS / FAIL and pictures. A full charge with the foe in range,
// thrown with the feature's release; the boxes on the page are compared with and without a charge.
// env: MODE duel | siege (any mode of the menu) | wall, SIDE earth | water | fire | air, KEY 1..5, VIEW=WxH, OUT=<folder>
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
const side = env.SIDE || 'air'
const mode = env.MODE || 'duel'
const wall = mode === 'wall'
const key = Number(env.KEY || 1)
const faction = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side]
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${mode} ${side} ${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  if (wall) {
    await B(() => { document.querySelector('[data-act="modes"]')?.click(); window.__bastions.openCity(undefined, { quality: 'low' }) })
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
    await B(() => { window.__bastions.cityHold(true); document.querySelector('.ebct-views [data-do="defend"]').click() })
    await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
    // (the scouts' report lies over the wall until it is read)
    await B(() => { [...document.querySelectorAll('.ebct-root button')].find((b) => b.textContent.includes('To the walls'))?.click(); window.__bastions.cityRun(0.3, true) })
  } else {
    // (by the game's own hook: the setup's Start button may first ask who fights, arena-team-modes)
    await B(([mode, el]) => {
      const foe = el === 'water' ? 'earth' : 'water'
      const map = mode === 'duel' ? 'ruined-plain' : 'bastions'
      window.__bastions.startMode(el, { mode, map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: mode === 'duel' ? 'stand' : null } })
    }, [mode, side])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await B(async () => {
      const H = window.__bastions
      H.skipIntro()
      H.freezeSim(true)
      for (let i = 0; i < 80; i++) {
        const d = H.duelInfo()
        if (H.snapshot().state === 'play' && !H.flow().countdown && ((d.phase === 'fight' && !d.standoff) || (i > 12 && !d.active))) break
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
      const p = H.snapshot().player
      const y = Math.atan2(-p.x, -p.z)
      H.warpFoe(p.x + Math.sin(y) * 5, p.z + Math.cos(y) * 5)
      H.playOut(0.3)
    })
  }
  const run = (s) => B(async ([s, wall]) => {
    const H = window.__bastions
    for (let t = 0; t < s - 1e-6; t += 1 / 30) {
      if (wall) H.cityRun(1 / 30)
      else H.playOut(1 / 30, 1 / 60)
      await new Promise((r) => requestAnimationFrame(r))
    }
  }, [s, wall])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await B((wall) => {
      const H = window.__bastions
      if (wall) return H.cityRun(1 / 60, true)
      const p = H.snapshot().player
      const f = H.nearestFoe()
      const d = Math.hypot(f.x - p.x, f.z - p.z) || 1
      const [x, z] = [(f.x - p.x) / d, (f.z - p.z) / d]
      const g = H.groundHere?.(p.x, p.z)
      const y = typeof g === 'number' ? g : 0
      H.pinCamera([p.x + z * 4.2 + x, y + 2.1, p.z - x * 4.2 + z], [p.x + x * 1.6, y + 1.2, p.z + z * 1.6])
      H.frameCost(1, false, H.filmClock())
    }, wall)
    await page.addStyleTag({ content: '#hud,#touch,#btn-pause{opacity:0!important}' }).catch(() => {})
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${side}-${n}.jpg`), type: 'jpeg', quality: 86 })
  }
  // every button there is, by its place in the page: a charge adds none
  const buttons = () => B(() => [...document.querySelectorAll('button,[role=button]')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').length)
  // the foe in front, by its id: another one is not taken for it once it has fallen
  const mark = wall ? null : await B(() => window.__bastions.nearestFoe().id)
  const foe = () => B((id) => (id === null ? null : { p: window.__bastions.snapshot().player, f: window.__bastions.unit(id) }), mark)
  const button = wall ? `.ebwd-throw:nth-child(${key})` : `.ebe-mv:visible >> nth=${key - 1}`
  const press = (down) => page.locator(button).first().dispatchEvent(down ? 'pointerdown' : 'pointerup', { pointerId: 7, pointerType: 'touch', button: 0, isPrimary: true, bubbles: true })

  await run(0.2)
  const n0 = await buttons()
  const before = await foe()
  await press(true)
  await run(0.8)
  await shot('1-half')
  await run(0.8)
  say('no button more while it charges', (await buttons()) === n0, String(n0))
  await shot('2-full')
  await press(false)
  const shots = () => B((wall) => (wall ? window.__bastions.cityRaid().walls.shots.flying.filter((s) => s.spec.source === 'player').map((s) => s.spec.look) : null), wall)
  let most = []
  const track = []
  for (let i = 0; i < 14; i++) {
    await run(0.067)
    if (wall) { const s = await shots(); if (s.length > most.length) most = s }
    else track.push((await foe()).f?.hp ?? 0)
    if (i % 2) await shot(`3-${String(i).padStart(2, '0')}`)
  }
  if (wall) say('the throw flies with its technique', most.length >= 2, most.join())
  else {
    await run(0.8)
    const after = await foe()
    const lost = before.f.hp - Math.max(0, after.f?.hp ?? 0)
    const far = (o) => Math.hypot(o.f.x - o.p.x, o.f.z - o.p.z)
    const more = after.f ? far(after) - far(before) : 0
    say('the foe in front is hurt and driven off', lost > 0 && (!after.f?.alive || more > 0), `damage ${lost.toFixed(1)} of ${before.f.hp.toFixed(0)}${after.f?.alive ? '' : ' (felled)'}, ${more.toFixed(1)} m further off`)
    console.log('     its health, 1/15 s apart:', track.map((h) => h.toFixed(0)).join(' '))
  }
  say('no errors', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

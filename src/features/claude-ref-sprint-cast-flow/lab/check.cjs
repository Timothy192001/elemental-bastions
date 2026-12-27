// Out of a sprint into each kind of move in the built game (npm run build first): how fast the body goes, tick by tick, the
// chains, the Base's walk and sprint by real keys, and the buttons on the page. PASS / FAIL and pictures.
// env: ROOT=<folder> (dist; a build without the feature shows how it was: BEFORE=1 only prints), SIDE earth | water | fire | air,
//   MODE duel | siege (any mode), WHERE=city, VIEW=WxH (844x390), OUT=<folder> (a strip from the side of MOVE: heavy | light)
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
const side = env.SIDE || 'earth'
const mode = env.MODE || 'duel'
const city = env.WHERE === 'city'
const before = !!env.BEFORE
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const [heavy, light] = { earth: ['seismic-slam', 'slab-shot'], water: ['maelstrom', 'water-whip'], fire: ['fire-combustion', 'fire-jabs'], air: ['downburst', 'air-blade'] }[side]
const name = `${city ? 'city' : mode}-${side}-${width}x${height}${before ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok && !before) bad++; console.log(before ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
const DT = 1 / 60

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
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  const shot = (n) => page.screenshot({ path: path.join(env.OUT, `${name}-${n}.jpg`), type: 'jpeg', quality: 86 })

  if (city) {
    await B(() => { document.querySelector('[data-act="modes"]')?.click(); window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => { window.__bastions.cityHold(true); window.__bastions.cityWarp(0, 28, Math.PI) })
    await page.mouse.click(5, height / 2)
    const run = (s) => B(([n, dt]) => {
      const out = []
      let at = window.__bastions.cityInfo().at
      for (let i = 0; i < n; i++) {
        window.__bastions.cityRun(dt - 1e-6)
        const to = window.__bastions.cityInfo().at
        out.push(Math.hypot(to.x - at.x, to.z - at.z) / dt)
        at = to
      }
      return out
    }, [Math.round(s * 30), 1 / 30])
    const last = (a) => a[a.length - 1]
    await run(0.4)
    await page.keyboard.down('KeyW')
    say('a relaxed walk', Math.abs(last(await run(1.5)) - 1.6) < 0.05)
    let most = 0
    for (let i = 0; i < 3; i++) {
      await page.keyboard.down('ShiftLeft')
      most = Math.max(most, ...(await run(0.1)))
      await page.keyboard.up('ShiftLeft')
      most = Math.max(most, ...(await run(0.3)))
    }
    say('a tap of the sprint leaves it one', most < 1.65, `${most.toFixed(2)} m/s at most`)
    await page.keyboard.down('ShiftLeft')
    const up = await run(1.2)
    say('held, it sprints', last(up) > 5.05, `${last(up).toFixed(2)} m/s, there after ${(up.findIndex((v) => v > 5.04) / 30).toFixed(2)} s`)
    if (env.OUT) { await B(() => window.__bastions.cityRun(1e-3, true)); await shot('sprint') }
    await page.keyboard.up('ShiftLeft')
    say('and walks again', Math.abs(last(await run(1.5)) - 1.6) < 0.05)
    await page.keyboard.up('KeyW')
    say('and stands', last(await run(1)) < 0.02)
  } else {
    await B(([mode, el]) => {
      const foe = el === 'water' ? 'earth' : 'water'
      window.__bastions.startMode(el, { mode, map: mode === 'duel' ? 'ruined-plain' : 'bastions', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: mode === 'duel' ? 'stand' : null } })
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
    })
    /** a run-up, then `presses` ([seconds after it, id]); speeds and what the body does from the first press on */
    const go = (presses, s = 1.2, hold = { forward: 1, strafe: 0, sprint: true }) => B(async ([presses, s, dt, hold]) => {
      const H = window.__bastions
      H.hold({ forward: 0, strafe: 0, sprint: false })
      H.advanceSim(1.6)
      // (from the side of the field one looks across, with the foe well away)
      const yaw = H.trial2Info().camYaw
      // (past the stone in its middle)
      const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)]
      H.warp(-sx * 9 + sz * 6, -sz * 9 - sx * 6)
      H.warpFoe(sx * 17 + sz * 6, sz * 17 - sx * 6)
      H.hold(hold)
      H.playOut(0.8, dt)
      const out = []
      const ids = []
      const begun = []
      let a = H.snapshot().player
      const from = a
      let next = 0
      for (let i = 0; i < Math.round(s / dt); i++) {
        while (next < presses.length && i * dt >= presses[next][0] - 1e-6) H.trial2Press(presses[next++][1])
        H.playOut(dt, dt)
        const b = H.snapshot().player
        out.push(Math.hypot(b.x - a.x, b.z - a.z) / dt)
        const id = H.trial2Info().me?.move ?? null
        if (id && id !== ids[ids.length - 1]) (ids.push(id), begun.push((i * dt).toFixed(2)))
        a = b
      }
      await new Promise((r) => requestAnimationFrame(r))
      return { out, ids, begun, way: Math.hypot(a.x - from.x, a.z - from.z) }
    }, [presses, s, DT, hold])
    const at = (r, t) => r.out[Math.round(t / DT)]
    const curve = (r) => [0, 0.05, 0.1, 0.2, 0.3, 0.45, 0.6].map((t) => at(r, t).toFixed(1)).join(' ')
    const free = await go([], 0.3)
    const top = at(free, 0.1)
    say('a sprint', top > 6, `${top.toFixed(2)} m/s`)
    const h = await go([[0, heavy]])
    say(`into ${heavy}`, h.ids[0] === heavy && at(h, 0.1) > top * 0.55 && at(h, 0.45) < 0.6, `${curve(h)} m/s after 0 .05 .1 .2 .3 .45 .6 s (${h.ids})`)
    const l = await go([[0, light]])
    say(`into ${light}`, l.ids[0] === light && at(l, 0.1) > top * 0.85 && at(l, 0.3) > 4.5, `${curve(l)} (${l.ids})`)
    const c = await go([[0, 'dodge'], [0.04, light]], 1.2)
    say('dodge, then a cast 0.04 s later: both', c.ids[0] === 'dodge' && c.ids.includes(light), `${c.ids} at ${c.begun} s, slowest ${Math.min(...c.out).toFixed(2)} m/s`)
    if (env.OUT) for (const id of [env.MOVE === 'light' ? light : heavy]) {
      await go([[0, id]], 1 / 60)
      for (let i = 0; i < 8; i++) {
        await B((id) => {
          const H = window.__bastions
          const { x, z } = H.snapshot().player
          const y = H.trial2Info().camYaw
          H.pinCamera([x + Math.cos(y) * 5, 1.5, z - Math.sin(y) * 5], [x, 1, z])
          H.frameCost(1, false, H.filmClock())
        }, id)
        await shot(`${id}-${i}`)
        await B(() => { window.__bastions.pinCamera(null); window.__bastions.playOut(4 / 60, 1 / 60) })
      }
    }
    say('the match goes on', await B(() => window.__bastions.snapshot().state === 'play'))
  }
  // what can be pressed: the same as without the feature
  const seen = await B(() => [...document.querySelectorAll('button,[role=button]')].filter((b) => b.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((b) => b.id || b.className || b.textContent).sort())
  console.log('BTNS', name, seen.length, seen.join('|').replace(/\s+/g, ' ').slice(0, 900))
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

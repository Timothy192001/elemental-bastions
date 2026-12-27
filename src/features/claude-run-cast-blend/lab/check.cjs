// Run -> cast -> run in the built game (npm run build first): how far each limb of the player's drawn body turns from one
// tick to the next, in a duel or in the Base. PASS / FAIL, and with OUT a strip from the side.
//   node src/features/claude-run-cast-blend/lab/check.cjs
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
const [heavy, light] = { earth: ['seismic-slam', 'slab-shot'], water: ['maelstrom', 'water-whip'], fire: ['fire-combustion', 'fire-jabs'], air: ['downburst', 'air-blade'] }[side]
const name = `${city ? 'city' : 'duel'}-${side}-${width}x${height}${before ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok && !before) bad++; console.log(before ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }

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
    const NAMES = ['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r']
    let bones = null
    let pelvis = null
    let last = null
    let high = 0
    /** `where`: the player's place, or null for the hero at home */
    window.__find = (where) => {
      bones = last = null
      for (const s of scenes) s.traverse((o) => {
        if (bones || o.name !== 'thigh_l') return
        let top = o
        let home = false
        while (top.parent) {
          if (!top.visible) return
          top = top.parent
          if (top.name.startsWith('base-hero-')) home = true
        }
        const e = o.matrixWorld.elements
        if (where ? Math.hypot(e[12] - where.x, e[14] - where.z) > 0.7 : !home) return
        let hips = o
        while (hips.parent?.isBone) hips = hips.parent
        bones = NAMES.map((n) => hips.getObjectByName(n))
        pelvis = hips.getObjectByName('pelvis')
      })
      return !!bones?.every(Boolean)
    }
    /** how far each has turned since the last call (degrees), and last how far the hips went up or down (cm) */
    window.__turns = () => {
      const now = bones.map((b) => b.quaternion.clone())
      const out = last && now.map((q, i) => q.angleTo(last[i]) * 180 / Math.PI)
      last = now
      pelvis.updateWorldMatrix(true, false)
      const y = pelvis.matrixWorld.elements[13] * 100
      out?.push(Math.abs(y - high))
      high = y
      return out
    }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  const shot = (n) => page.screenshot({ path: path.join(env.OUT, `${name}-${n}.jpg`), type: 'jpeg', quality: 86 })
  const most = (rows, from, to) => Math.max(...rows.map((r) => Math.max(...r.slice(from, to))))

  if (city) {
    await B(() => { document.querySelector('[data-act="modes"]')?.click(); window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityHold(true))
    await page.mouse.click(5, height / 2)
    // (the city goes in steps of a 30th of a second, whatever it is asked for)
    const run = (s) => B((n) => {
      const out = []
      for (let i = 0; i < n; i++) {
        window.__bastions.cityRun(1e-3)
        const t = window.__turns()
        if (t) out.push(t)
      }
      return out
    }, Math.round(s * 30))
    let jumps = 0
    let top = 0
    for (let k = 0; k < 6; k++) {
      await B(() => window.__bastions.cityWarp(0, 28, Math.PI))
      if (!k) say('the hero is found', await B(() => window.__find(null)))
      await run(0.3)
      await page.keyboard.down('KeyW')
      await run(0.7 + k * 0.09)
      await page.keyboard.down('ShiftLeft')
      const rows = await run(0.9)
      await page.keyboard.up('ShiftLeft')
      await page.keyboard.up('KeyW')
      jumps += rows.filter((r) => Math.max(...r.slice(4, 8)) > 67).length
      top = Math.max(top, most(rows, 4, 8))
      await run(0.6)
    }
    say('a walk opens into the sprint six times', jumps <= 1, `${jumps} ticks with a leg past 67 deg, ${top.toFixed(0)} at most`)
    if (env.OUT) { await B(() => window.__bastions.cityRun(1e-3, true)); await shot('base') }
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
    /** a run-up across the field, then the move; for `s` seconds each tick's turns and what the body does */
    const go = (id, s) => B(([id, s]) => {
      const H = window.__bastions
      H.hold({ forward: 0, strafe: 0, sprint: false })
      H.advanceSim(1.6)
      const yaw = H.trial2Info().camYaw
      const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)]
      H.warp(-sx * 9 + sz * 6, -sz * 9 - sx * 6)
      H.warpFoe(sx * 17 + sz * 6, sz * 17 - sx * 6)
      H.hold({ forward: 1, strafe: 0, sprint: true })
      H.playOut(0.8, 1 / 60)
      const found = window.__find(H.snapshot().player)
      const turns = []
      const said = []
      window.__turns()
      H.playOut(1 / 60, 1 / 60)
      window.__turns()
      H.trial2Press(id)
      for (let i = 0; i < Math.round(s * 60); i++) {
        said.push(H.playOut(1 / 60, 1 / 60)[0].me.split(' ')[0])
        turns.push(window.__turns())
      }
      return { found, turns, said }
    }, [id, s])
    for (const id of [light, heavy]) {
      const r = await go(id, 2.6)
      const cast = (i) => r.said[i]?.startsWith('move:')
      const into = []
      const out = []
      for (let i = 1; i < r.said.length; i++) if (cast(i) !== cast(i - 1)) (cast(i) ? into : out).push(r.turns[i])
      if (cast(0)) into.push(r.turns[0])
      say(`the body is found, ${id} is cast`, r.found && into.length + out.length >= 1, `${into.length} into it, ${out.length} out of it`)
      for (const [what, rows] of [['into', into], ['out of', out]]) if (rows.length) say(`${what} ${id}`, most(rows, 0, 4) < 16 && most(rows, 4, 8) < 36 && most(rows, 8, 9) < 5, `arms ${most(rows, 0, 4).toFixed(0)}, legs ${most(rows, 4, 8).toFixed(0)} deg, hips ${most(rows, 8, 9).toFixed(1)} cm in the tick it changes`)
      // after the change, while the sprint picks up again: no arm jumps
      const back = r.said.findIndex((_, i) => i > 0 && cast(i - 1) && !cast(i))
      if (back > 0) say(`the run after ${id}`, most(r.turns.slice(back), 0, 4) < 22, `arms ${most(r.turns.slice(back), 0, 4).toFixed(0)}, legs ${most(r.turns.slice(back), 4, 8).toFixed(0)} deg, hips ${most(r.turns.slice(back), 8, 9).toFixed(1)} cm in any tick`)
      if (!env.OUT) continue
      // the tick before the run comes back, and the seven after it
      await go(id, Math.max(1, back - 1) / 60)
      for (let i = 0; i < 8; i++) {
        await B(() => {
          const H = window.__bastions
          const { x, z } = H.snapshot().player
          const y = H.trial2Info().camYaw
          H.pinCamera([x + Math.cos(y) * 4, 1.4, z - Math.sin(y) * 4], [x, 1, z])
          H.frameCost(1, false, H.filmClock())
        })
        await shot(`${id}-${i}`)
        await B(() => { window.__bastions.pinCamera(null); window.__bastions.playOut(1 / 60, 1 / 60) })
      }
    }
    say('the match goes on', await B(() => window.__bastions.snapshot().state === 'play'))
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

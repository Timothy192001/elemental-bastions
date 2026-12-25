// The marks in the built game (npm run build first): PASS / FAIL and pictures.
// env: PART=duel / raid (they can run side by side), FACTION (flame), FOE (tide), MODE (duel), MAP, QUALITY (low), PHONE=1 (844x390 touch),
// UPRIGHT=1 (390x844), TIME (goldenHour), OUT=<folder>, ROOT (dist)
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
const size = env.UPRIGHT ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
const touch = !!(env.PHONE || env.UPRIGHT)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\./.test(m.text()) && !/KHR_parallel|already non-indexed/.test(m.text()))) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells whoever listens here of every scene it makes: all that can be seen of a plugin from outside)
    window.scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.scenes.push(e.detail) })
    window.marks = () => {
      const out = []
      for (const s of window.scenes) s.traverse((o) => {
        if (o.name !== 'combat-ground-decals') return
        if (!o.told) { o.told = true; const was = o.onBeforeRender; window.drawn = 0; o.onBeforeRender = (...a) => { window.drawn++; was.apply(o, a) } }
        const a = o.geometry.attributes.aMark
        const cells = [0, 0, 0, 0]
        for (let i = 0; i < o.count; i++) if (a.getZ(i) > 0) cells[a.getX(i)]++
        const m = o.instanceMatrix.array
        out.push({ count: o.count, on: o.visible, cells, at: o.count ? [m[12], m[13], m[14]].map((v) => +v.toFixed(2)) : null })
      })
      return out
    }
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const marks = () => page.evaluate(() => window.marks())
  const frames = (n = 3) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  const cell = { flame: 0, tide: 1, stone: 2, gale: 3 }
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  say('nothing in the menu', !(await marks()).length)

  if (env.PART !== 'raid') {
    const mode = env.MODE || 'duel'
    const map = env.MAP || { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([e, m, f, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: f, rounds: 3, standoff: false, dojo: null } }) }, [element[faction], mode, element[foe], map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => { const h = window.__bastions; h.skipIntro(); h.stillFoes(999); h.freezeSim(true); for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25) })
    await frames()
    let [m] = await marks()
    say('one mesh, made before the first blow', m && m.count === 0, JSON.stringify(m))
    const before = await buttons()
    const programs = () => page.evaluate(() => window.__bastions.programList().length)
    const p0 = await programs()
    // the foe struck twice, then moved aside; the player struck once
    await page.evaluate(() => {
      const h = window.__bastions
      const { player: p } = h.duelInfo()
      h.warpFoe(p.x + 3.4, p.z + 1)
      h.pinCamera([p.x + 1.7, 5, p.z + 6], [p.x + 1.7, 0.4, p.z + 1])
      h.labStrike(h.duelInfo().foe.id, null, false, 38)
      h.hurtPlayer(38, 0)
    })
    await frames(3)
    await page.waitForTimeout(250)
    await frames(2)
    await page.evaluate(() => { const h = window.__bastions; const { player: p } = h.duelInfo(); h.warpFoe(p.x + 1, p.z - 6); h.warp(p.x + 5, p.z - 6) })
    await frames(3)
    ;[m] = await marks()
    say('each blow leaves the striker\'s mark', m && m.cells[cell[faction]] >= 1 && m.cells[cell[foe]] >= 1, JSON.stringify(m))
    await shot(`${mode}-young`)
    await page.evaluate(() => (window.drawn = 0))
    await frames(4)
    const drawn = await page.evaluate(() => window.drawn)
    say('one draw call a frame', drawn >= 3 && drawn <= 5, `${drawn} in 4 frames`)
    say('no program made by a blow', (await programs()) === p0, `${p0} -> ${await programs()}`)
    say('no button added', (await buttons()) === before)
    if (!env.QUALITY || env.QUALITY === 'low') {
      await page.waitForTimeout(6500)
      await frames(2)
      await shot(`${mode}-fading`)
      // (its clock is the picture's: a slow renderer tells it at most 0.1 s a frame, so this is asked on Low only)
      await page.waitForFunction(() => { const [m] = window.marks(); return m && m.count === 0 && !m.on }, null, { polling: 300, timeout: 90000 })
      say('the ground is clean again, and nothing is drawn', true)
    }
    await page.evaluate(() => { const h = window.__bastions; h.labStrike(h.duelInfo().foe.id, null, false, 20) })
    await page.waitForTimeout(300)
    await frames(3)
    await page.evaluate(() => { window.__bastions.freezeSim(false); window.__bastions.pauseAction('quit') })
    await frames(4)
    say('nothing is left of it in the menu', !(await marks()).length)
  }

  if (env.PART !== 'duel') {
    await page.evaluate(([t, q]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.TIME || 'goldenHour', env.QUALITY || 'low'])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityRaid().raid.sound(); h.cityRun(4) })
    await page.evaluate(() => window.__bastions.cityRun(0.05, true))
    await frames()
    say('one mesh in the raid', (await marks()).length === 1, JSON.stringify(await marks()))
    // hard blows on the road and beside it, and a pot thrown at the wall
    await page.evaluate(() => {
      const h = window.__bastions
      const raid = h.cityRaid()
      h.cityWarp(-12, 50, 0, 0)
      raid.raid.living.slice(0, 2).forEach((r, i) => Object.assign(r, { x: i * 5, z: 61, wait: 9, stun: 9 }))
      raid.raid.living.slice(0, 2).forEach((r) => raid.raid.hurt(r.id, { damage: 90, stagger: 9 }))
      raid.raid.pots.push({ x: 0, z: 61, toX: 18, toY: 4.5, toZ: raid.walls.space.plan.gate.maxZ, t: 0, at: 'front-3' })
      h.cityView([2.5, 5, 54], [2.5, 0, 61])
    })
    await frames(2)
    await page.evaluate(() => window.__bastions.cityRun(0.05, true))
    await frames(2)
    let [m] = await marks()
    say('a hard blow marks the road', m && m.cells[cell[faction]] >= 1, JSON.stringify(m))
    // (grown to its whole size)
    for (let i = 0; i < 8; i++) await frames(1)
    await page.evaluate(() => window.__bastions.cityRun(0.02, true))
    await shot('raid')
    // a pot breaks on the wall
    for (let i = 0; i < 20; i++) { await page.evaluate(() => window.__bastions.cityRun(0.1)); await frames(1) }
    ;[m] = await marks()
    say('a fire pot burns the ground before the wall', m && m.cells[0] >= (faction === 'flame' ? 2 : 1), JSON.stringify(m))
    await page.evaluate(() => { window.__bastions.cityView([18, 5, 54], [18, 0.5, 44]); window.__bastions.cityRun(0.02, true) })
    await frames(1)
    await shot('raid-wall')
    await page.evaluate(() => (window.drawn = 0))
    await page.evaluate(() => window.__bastions.cityRun(0.02, true))
    const drawn = await page.evaluate(() => window.drawn)
    say('one draw call a picture', drawn === 1, drawn)
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await frames()
    say('gone when the walls are left', !(await marks()).length)
    await page.evaluate(() => window.__bastions.closeCity())
    await frames(4)
    say('and gone with the city', !(await marks()).length)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

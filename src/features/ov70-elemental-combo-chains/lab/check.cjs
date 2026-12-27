// The feature in the built game (npm run build first): PASS / FAIL and pictures. Several can run side by side.
// env: MODE=duel / trial / trial2, SIDE=earth / fire / water / air, PHONE=1 (844x390), UPRIGHT=1 (390x844), QUALITY (low),
//   OUT=<folder>, ROOT (dist)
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
const mode = env.MODE || 'duel'
const side = env.SIDE || 'fire'
const KIT = { earth: ['splitstone', 'slab-shot', 'stone-kick'], fire: ['fire-jabs', 'fire-ball', 'fire-axe'], water: ['water-jet', 'water-whip', 'ice-spikes'], air: ['air-push', 'air-blade', 'air-crescent'] }[side]
const faction = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side]
const foe = side === 'fire' ? 'water' : 'fire'
const touch = !!(env.PHONE || env.UPRIGHT)
const size = env.UPRIGHT ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
const t0 = Date.now()
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${mode} ${side}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    // our own clock: a sixtieth a drawn frame, however long one takes to draw here
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // programs made that are the ring's (by its own attribute), and what it is told to draw
    const gl = WebGL2RenderingContext.prototype
    window.mine = 0
    const link = gl.linkProgram
    gl.linkProgram = function (p) { if (this.getAttachedShaders(p).some((x) => /aTell/.test(this.getShaderSource(x)))) window.mine++; return link.call(this, p) }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
  await page.evaluate(([e, m, map, foe]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [side, mode, map, foe])
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold }, null, { polling: 300 })
  await page.evaluate(async (m) => {
    const h = window.__bastions
    window.pace = 1000 / 60
    h.freezeSim(true)
    h.autoBlock(false)
    window.frame = () => new Promise((r) => requestAnimationFrame(r))
    const on = () => h.snapshot().state === 'play' && !h.flow().countdown && h.duelInfo().phase === 'fight'
    for (let i = 0; i < 90 && !on(); i++) { h.skipIntro(); h.advanceSim(0.1); await frame() }
    h.stillFoes(999)
    if (m === 'trial2') h.trial2Hold(true)
    window.me = () => h.trial2Info().me
    /** Ticks, and a drawn frame after every `each` of them (0: none, it is slow here). */
    window.go = async (n = 1, each = 0) => { for (let i = 1; i <= n; i++) { h.advanceSim(1 / 60, 1 / 60); if (each && i % each === 0) await frame() } }
  }, mode)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${side}-${n}${env.UPRIGHT ? '-upright' : touch ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 88 })
  }
  const programs = await page.evaluate(() => window.mine)
  say('the ring\'s program is made behind the loading screen', programs > 0, String(programs))
  const buttons = await page.evaluate(() => document.querySelectorAll('[class*="ov70"],[id*="ov70"]').length)
  say('nothing of it on the page', buttons === 0)
  const info = await page.evaluate(() => window.me())
  if (env.DEBUG) console.log(JSON.stringify(info))

  /** The three casts, each pressed `wait` ticks after the body is free; a picture before each press and after each start. */
  const chain = async (wait, name) => {
    await page.evaluate(async () => { const h = window.__bastions; h.healFoes(); h.setHealth(1); await go(420); await frame(); const p = h.snapshot().player; h.warpFoe(p.x + Math.sin(p.yaw) * 4, p.z + Math.cos(p.yaw) * 4); h.healFoes(); await go(2) })
    const out = []
    for (let i = 0; i < 3; i++) {
      const seen = !!(name && env.OUT)
      const r = await page.evaluate(async ([wait, i, seen]) => {
        const h = window.__bastions
        const hp = () => h.nearestFoe()?.hp ?? 0
        const from = { stamina: me().stamina, hp: hp() }
        // the move before: until it lets go of the body
        if (i) { let n = 0; while (!me().free && n++ < 150) await go(1, seen ? 1 : 0); await go(wait, seen ? 1 : 0) }
        return from
      }, [wait, i, seen])
      if (name && i) await shot(`${name}-${i}-now`)
      const s = await page.evaluate(async ([id, seen]) => {
        const h = window.__bastions
        const before = { stamina: me().stamina, hp: h.nearestFoe()?.hp ?? 0 }
        h.trial2Press(id)
        await go(4, seen ? 1 : 0)
        return { id, move: me().move, spent: +(before.stamina - me().stamina).toFixed(1), hp: before.hp }
      }, [KIT[i], seen])
      if (name && i) await shot(`${name}-${i}-cast`)
      out.push({ ...s, ...r })
    }
    await page.evaluate(() => go(80, 20))
    return out
  }
  const good = await chain(4, 'chain')
  const late = await chain(40)
  console.log('in time', JSON.stringify(good.map((o) => [o.id, o.move, o.spent])), 'late', JSON.stringify(late.map((o) => [o.id, o.move, o.spent])))
  say('the second and the third cast in time give stamina back', good[1].spent < late[1].spent - 2 && good[2].spent < late[2].spent - 5, `${good.map((o) => o.spent)} against ${late.map((o) => o.spent)}`)
  say('no program was made for it in the fight', (await page.evaluate(() => window.mine)) === programs)
  say('no errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(2) })

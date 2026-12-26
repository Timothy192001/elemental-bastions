// The feature in the built game (npm run build first): PASS / FAIL and pictures.
// env: PART=duel / raid (they can run side by side), FACTION (whose blows; flame), MODE (duel; trial, trial2), PHONE=1 (844x390),
// QUALITY (low; medium shows the bloom), OUT=<folder>, ROOT (dist)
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
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const size = env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
const mode = env.MODE || 'duel'
const quality = env.QUALITY || 'low'
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    // our own clock (as long a frame as we say, or none at all): the pieces are looked at in the middle of their flight
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = 0
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // our draws, known by what only its shader has; and every program that is made
    const gl = WebGL2RenderingContext.prototype
    window.gl = { ours: 0, most: 0, made: 0 }
    const link = gl.linkProgram
    gl.linkProgram = function (p) { window.gl.made++; return link.call(this, p) }
    const mine = new WeakMap()
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    for (const n of ['drawArraysInstanced', 'drawElementsInstanced']) {
      const was = gl[n]
      gl[n] = function (...a) {
        if (now && !mine.has(now)) mine.set(now, this.getAttribLocation(now, 'aTint') >= 0 && !!this.getUniformLocation(now, 'uSunWay'))
        if (now && mine.get(now)) { window.gl.ours++; window.gl.most = Math.max(window.gl.most, a[a.length - 1]) }
        return was.apply(this, a)
      }
    }
    window.pace = null
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of `s` seconds; the most of our draws in one of them, and the most pieces */
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    window.gl.most = 0
    let draws = 0
    // (a held city does not draw by itself)
    const f = () => { if (window.__bastions.cityRaid()) window.__bastions.cityRun(0, true); draws = Math.max(draws, window.gl.ours); window.gl.ours = 0; if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; go({ draws, pieces: window.gl.most }) } }
    window.gl.ours = 0
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n, clip) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}.jpg`), type: 'jpeg', quality: 88, clip })
  }
  /** the match's or the city's page away for a picture: only what is drawn in the scene */
  const bare = (css) => page.addStyleTag({ content: `${css} { visibility: hidden !important }` })
  const made = () => page.evaluate(() => window.gl.made)

  if (env.PART !== 'raid') {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([e, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: e === 'fire' ? 'earth' : 'fire', rounds: 3, standoff: false, dojo: null } }) }, [element, mode, map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    // the two stand still, and a fixed camera beside them
    await page.evaluate(() => {
      const h = window.__bastions
      h.skipIntro(); h.stillFoes(999); h.freezeSim(true)
      for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
      const d = h.duelInfo()
      h.warpFoe(d.player.x, d.player.z + 1.8)
      h.pinCamera([d.player.x + 2.7, 1.5, d.player.z + 0.6], [d.player.x, 0.9, d.player.z + 2.2])
    })
    await bare('#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf]')
    let f = await frames(5)
    say('no draw while nothing flies', f.draws === 0)
    const programs = await made()
    const hit = (by) => page.evaluate((k) => { const h = window.__bastions; const { id, maxHp } = h.duelInfo().foe; h.labStrike(id, null, false, maxHp * k) }, by)
    await hit(0.22)
    f = await frames(4)
    say('a blow throws pieces, in one draw', f.draws === 1 && f.pieces > 8, JSON.stringify(f))
    await shot(`${mode}-early`)
    await frames(11)
    await shot(`${mode}-late`)
    const since = (await made()) - programs
    say('and nothing is compiled for it', since === 0, `${since} programs`)
    await page.evaluate(() => { const h = window.__bastions; h.hurtPlayer(50, 2) })
    f = await frames(6)
    say('a blow on the player too', f.draws === 1, JSON.stringify(f))
    await frames(32, 0.1)
    // a hard blow that drives them back: dust off their feet along the way they slide
    const slid = await page.evaluate(async () => {
      const h = window.__bastions
      const { player: p, foe } = h.duelInfo()
      h.warpFoe(p.x, p.z + 1.8)
      h.pinCamera([p.x + 4.6, 1.7, p.z + 1.6], [p.x, 0.7, p.z + 3.4])
      h.labStrike(foe.id, null, false, foe.maxHp * 0.12)
      h.knockFoe(0, 13)
      window.pace = 1000 / 30
      for (let i = 0; i < 9; i++) { h.advanceSim(1 / 30); await new Promise((go) => requestAnimationFrame(go)) }
      window.pace = 0
      return h.duelInfo().foe.z - p.z - 1.8
    })
    f = await frames(1)
    say('one who is driven back scrapes over the ground', slid > 1 && f.draws === 1, JSON.stringify({ slid, ...f }))
    await shot(`${mode}-skid`)
    await frames(32, 0.1)
    f = await frames(3)
    say('all gone again', f.draws === 0, JSON.stringify(f))
    await hit(0.1)
    await frames(3)
    await page.evaluate(() => { window.pace = null; const h = window.__bastions; h.pinCamera(null); h.freezeSim(false); h.pauseAction('quit') })
    await frames(1)
    f = await frames(2)
    say('and with the match', f.draws === 0)
  }

  if (env.PART !== 'duel') {
    await page.evaluate((q) => { window.pace = null; window.__bastions.openCity(undefined, { quality: q, time: 'midday' }) }, quality)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityRaid().raid.sound(); h.cityRun(4) })
    await page.evaluate(() => {
      const h = window.__bastions
      h.cityWarp(0, 56, 0, 0)
      h.cityRun(0.1, true)
      h.cityRaid().raid.living.slice(0, 3).forEach((r, i) => Object.assign(r, { x: (i - 1) * 1.5, z: 58.6, wait: 9, stun: 9 }))
      h.cityView([4.4, 1.9, 56.4], [0, 0.9, 58.8])
    })
    await page.evaluate(() => window.__bastions.cityRun(0.05, true))
    await bare('.ebct-root > :not(canvas), .ebct-root > :not(canvas) *')
    let f = await frames(5)
    say('raid: no draw while nothing flies', f.draws === 0)
    await page.evaluate(() => { const r = window.__bastions.cityRaid().raid; r.living.slice(0, 3).forEach((o) => r.hurt(o.id, { damage: 60, stagger: 9 })) })
    f = await frames(5)
    say('raid: three struck at once, one draw', f.draws === 1 && f.pieces > 20, JSON.stringify(f))
    await shot('raid-early')
    await frames(11)
    await shot('raid-late')
    await page.evaluate(() => { window.__bastions.cityRaid().health -= 28 })
    f = await frames(5)
    say('raid: a blow on the hero too', f.draws === 1, JSON.stringify(f))
    await page.evaluate(() => { window.pace = null; window.__bastions.closeCity() })
    await frames(1)
    f = await frames(2)
    say('raid: gone with the city', f.draws === 0)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

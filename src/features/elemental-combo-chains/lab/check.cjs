// The feature in the built game (npm run build first): PASS / FAIL and pictures.
// env: PART=duel / raid (they can run side by side), FACTION (flame), MODE (duel; trial, trial2), PHONE=1 (844x390 touch),
// TEAM=2 or 3 (the Arena's teams; MODE=duel),
// UPRIGHT=1 (390x844 touch), QUALITY (low; medium shows the bloom), OUT=<folder>, SHARP (0.5: half the pixels each way, for a
// machine without a graphics card; 1 for pictures), ROOT (dist)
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
const phone = !!(env.PHONE || env.UPRIGHT)
const size = env.UPRIGHT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }
const mode = env.MODE || 'duel'
const quality = env.QUALITY || 'low'
const part = env.PART || 'duel'
const tag = `${part === 'raid' ? 'raid' : mode}-${faction}-${env.UPRIGHT ? 'upright' : phone ? 'phone' : 'desk'}`
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${tag}: ${what}`, more) }

/** in the page: the badge, and what else of the page it lies on */
const measure = () => {
  const e = document.querySelector('.ebkc')
  if (!e) return null
  const seen = (e) => {
    const r = e.getBoundingClientRect()
    for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false }
    return r.width > 3 && r.height > 3
  }
  const b = e.getBoundingClientRect()
  // (whatever has something on it: buttons, words, bars; layers as wide as the page are only their children)
  const over = [...document.querySelectorAll('body *')].filter((o) => !e.contains(o) && !o.contains(e) && !o.closest('.ebhf, .ebc-num, canvas, #boot, #lookpad') && o.tagName !== 'CANVAS').filter((o) => {
    const r = o.getBoundingClientRect()
    return r.width < innerWidth * 0.9 && b.x < r.right && b.right > r.x && b.y < r.bottom && b.bottom > r.y && seen(o)
  }).map((o) => `${o.id || o.className || o.tagName} [${Object.values(o.getBoundingClientRect().toJSON()).slice(0, 4).map(Math.round)}]`)
  return { on: e.classList.contains('on'), surge: e.dataset.surge, text: e.textContent, lit: e.querySelectorAll('.lit').length, box: [b.x, b.y, b.width, b.height].map(Math.round), out: b.x < 0 || b.y < 0 || b.right > innerWidth || b.bottom > innerHeight, over, buttons: e.querySelectorAll('button').length }
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: +(env.SHARP || 0.5), serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    // our own clock: a flourish is looked at in the middle of its life
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // our draws, known by the shader's own attribute; every program made; every pitch rung
    const gl = WebGL2RenderingContext.prototype
    window.gl = { ours: 0, made: 0 }
    const link = gl.linkProgram
    gl.linkProgram = function (p) { const done = link.call(this, p); if (this.getAttribLocation(p, 'aChainBand') >= 0) window.gl.made++; return done }
    const mine = new WeakMap()
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    const draw = gl.drawElementsInstanced
    gl.drawElementsInstanced = function (...a) {
      if (now && !mine.has(now)) mine.set(now, this.getAttribLocation(now, 'aChainBand') >= 0 && this.getAttribLocation(now, 'aLook') >= 0)
      if (now && mine.get(now)) window.gl.ours++
      return draw.apply(this, a)
    }
    window.rung = []
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (at) { if (this.type === 'sine') window.rung.push(Math.round(this.frequency.value)); return start.call(this, at) }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of `s` seconds: the most of our draws in one of them */
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    window.gl.ours = 0
    let draws = 0
    const f = () => { if (window.__bastions.cityRaid()) window.__bastions.cityRun(0, true); draws = Math.max(draws, window.gl.ours); window.gl.ours = 0; if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; go(draws) } }
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${tag}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('nothing on the page in the menu', await page.evaluate(() => !document.querySelector('.ebkc')))

  let hit
  let hurt
  let leave
  if (part === 'duel') {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    if (env.TEAM) {
      await page.evaluate(() => { window.__bastions.menuMode('duel') })
      await page.evaluate(() => document.querySelector('.ebq-start').click())
      await page.evaluate((n) => document.querySelector(`.ebtm-card[data-size="${n}"]`).click(), env.TEAM)
    } else await page.evaluate(([e, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: e === 'fire' ? 'earth' : 'fire', rounds: 3, standoff: false, dojo: null } }) }, [element, mode, map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    // (before the round has begun nobody is hurt, and its beginning puts both back on their marks)
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); h.advanceSim(0.25); return h.duelInfo().phase === 'fight' || h.fighterSpots().length > 1 }, null, { polling: 100 })
    if (env.TEAM) await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__bastions.advanceSim(0.2) })
    await page.evaluate(() => {
      const h = window.__bastions
      h.stillFoes(999); h.freezeSim(true)
      const d = h.duelInfo()
      h.warpFoe(d.player.x, d.player.z + 1.8)
    })
    // (the foe may roll or step out of a blow, and is not hurt then: strike until one lands. In a team: whoever is wholest)
    hit = () => page.evaluate(() => {
      const h = window.__bastions
      for (let i = 0; i < 40; i++) {
        h.advanceSim(i ? 0.1 : 0.02)
        const { id, hp } = h.fighterSpots().filter((f) => f.f !== h.snapshot().element).map((f) => h.unit(f.id)).sort((a, b) => b.hp - a.hp)[0]
        h.labStrike(id, null, false, 12)
        if (h.unit(id).hp < hp - 5) return
      }
    })
    hurt = () => page.evaluate(() => { window.__bastions.hurtPlayer(50, 2) })
    leave = () => page.evaluate(() => { const h = window.__bastions; h.freezeSim(false); h.pauseAction('quit') })
  } else {
    await page.evaluate((q) => { window.pace = null; window.__bastions.openCity(undefined, { quality: q, time: 'midday' }) }, quality)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityRaid().raid.sound(); h.cityRun(4) })
    await page.evaluate(() => {
      const h = window.__bastions
      h.cityWarp(0, 56, 0, 0)
      h.cityRun(0.1, true)
      h.cityRaid().raid.living.slice(0, 3).forEach((r, i) => Object.assign(r, { x: (i - 1) * 1.5, z: 58.6, wait: 99, stun: 99 }))
    })
    await page.evaluate(() => window.__bastions.cityRun(0.05, true))
    hit = () => page.evaluate(() => { const r = window.__bastions.cityRaid().raid; const list = r.living.slice(0, 3); for (const o of list) o.hp = 999; return new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(() => { for (const o of list) r.hurt(o.id, { damage: 45 }); go() }))) })
    hurt = () => page.evaluate(() => { window.__bastions.cityRaid().health -= 14 })
    leave = () => page.evaluate(() => { window.__bastions.closeCity() })
  }
  await page.keyboard.press('F9') // (sound wants a tap or a key)
  await frames(5)
  await page.waitForTimeout(300)
  const before = await page.evaluate(() => window.gl.made)
  say('nothing is drawn or shown before a blow', (await frames(3)) === 0 && !(await page.evaluate(measure))?.on)
  for (let n = 1; n <= 6; n++) {
    await page.evaluate(() => { window.rung.length = 0 })
    await hit()
    const draws = await frames(8)
    const b = await page.evaluate(measure)
    const rung = await page.evaluate(() => window.rung.slice())
    if (n === 1) { say('one blow is no chain', !b.on && !draws, JSON.stringify(b)); continue }
    say(`link ${n}`, b.on && b.lit === Math.min(n, 5) && draws === 1 && b.surge === (n === 3 ? 'surge' : n === 5 ? 'finisher' : 'none') && !b.buttons, `${b.text} ${draws} draw`)
    say(`link ${n} lies on nothing`, !b.over.length && !b.out, `[${b.box}] ${b.over.slice(0, 6).join('; ')}`)
    if (b.lit !== Math.min(n, 5) && part === 'duel') console.log('  the match:', await page.evaluate(() => { const h = window.__bastions; const d = h.duelInfo(); return JSON.stringify({ d, foe: h.unit(d.foe.id), count: h.punchInfo().count, flow: h.flow() }) }))
    // (others sound at a blow too: ours by its pitch)
    const note = [587, 784, 880, 1175, 1175][n - 2]
    say(`link ${n} rings ${note} Hz`, rung.includes(note))
    await shot(n)
  }
  say('and its one program was there before the first blow', before === 1 && (await page.evaluate(() => window.gl.made)) === 1, `${before}, then ${await page.evaluate(() => window.gl.made)}`)
  await frames(part === 'raid' ? 36 : 18, 0.1)
  await page.waitForTimeout(450)
  let b = await page.evaluate(measure)
  say('it goes by itself', !b.on && (await page.evaluate(() => getComputedStyle(document.querySelector('.ebkc')).visibility)) === 'hidden' && (await frames(2)) === 0)
  for (let i = 0; i < 2; i++) { await hit(); await frames(6) }
  const was = (await page.evaluate(measure)).on
  await hurt()
  await frames(4)
  say('a blow on the player breaks it', was && !(await page.evaluate(measure)).on)
  await page.evaluate(() => { window.pace = null })
  await leave()
  await page.waitForFunction(() => !document.querySelector('.ebkc'), null, { polling: 100, timeout: 20000 }).catch(() => undefined)
  say('gone with the fight', await page.evaluate(() => !document.querySelector('.ebkc')))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

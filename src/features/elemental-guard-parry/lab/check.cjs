// The feature in the built game (npm run build first): PASS / FAIL and pictures. A foe really throws Lightning at the player,
// who holds Block too long, or presses it just in time. FACTION=flame: use PART=raid (no foe of theirs throws what can be blocked).
// env: PART=duel / raid (they can run side by side), FACTION (whose guard; tide), PHONE=1 (844x390), QUALITY (low), OUT=<folder>, ROOT (dist)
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
const faction = env.FACTION || 'tide'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const size = env.PHONE ? { width: 844, height: 390 } : { width: 720, height: 450 }
const quality = env.QUALITY || 'low'
let bad = 0
/** buttons that the game itself brings during a duel (the Challenge chip) */
const GAMES = /^ebb-challenge$/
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
    // our own clock: a frame is as long as we say, or no time at all
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // our draws, known by the shaders' own attributes; and every one of our shaders that is made
    const gl = WebGL2RenderingContext.prototype
    window.gl = { ours: 0, made: 0 }
    const source = gl.shaderSource
    gl.shaderSource = function (o, text) { if (/attribute vec4 (aWhat|aAir)/.test(text)) window.gl.made++; return source.call(this, o, text) }
    const mine = new WeakMap()
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    for (const n of ['drawArrays', 'drawElements']) {
      const was = gl[n]
      gl[n] = function (...a) { if (!window.blind) was.apply(this, a) }
    }
    for (const n of ['drawArraysInstanced', 'drawElementsInstanced']) {
      const was = gl[n]
      gl[n] = function (...a) {
        if (now && !mine.has(now)) mine.set(now, this.getAttribLocation(now, 'aWhat') >= 0 || this.getAttribLocation(now, 'aAir') >= 0)
        if (now && mine.get(now)) window.gl.ours++
        if (!window.blind) was.apply(this, a)
      }
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, autoBlock: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of `s` seconds of the feature's time; the most of our draws in one of them */
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    window.blind = s >= 0.1 // (a long wait: nobody looks, so nothing is painted)
    let draws = 0
    const f = () => { if (window.__bastions.cityRaid()) window.__bastions.cityRun(0, true); draws = Math.max(draws, window.gl.ours); window.gl.ours = 0; if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; window.blind = false; go(draws) } }
    window.gl.ours = 0
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}.jpg`), type: 'jpeg', quality: 88 })
  }
  /** the page away for a picture: only what is drawn in the scene */
  const bare = (css) => page.addStyleTag({ content: `${css} { visibility: hidden !important }` })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.id || b.className || b.textContent))
  const made = () => page.evaluate(() => window.gl.made)

  if (env.PART !== 'raid') {
    // (Flame's bolt is the one skill of this kind a guard can catch: the others' come up from under the feet. Nobody fights
    // their own element, so a Flame hero never meets it: their shield is looked at in the raid)
    const foe = element === 'fire' ? 'earth' : 'fire'
    await page.evaluate(([e, foe]) => { void window.__bastions.startMode(e, { mode: 'duel', map: 'ruined-plain', duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [element, foe])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => {
      const h = window.__bastions
      h.skipIntro(); h.freezeSim(true)
      for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
      h.autoBlock(false)
      // (a duel's foe may not throw in the first moments of a round)
      h.stillFoes(2); h.advanceSim(1.8)
    })
    await bare('#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf]')
    say('no draw while nobody guards', (await frames(5)) === 0)
    const [programs, count] = [await made(), await buttons()]
    /** The foe throws from 5 m off. `press`: how long before it lands Block goes down (s); null: not at all. Ends as it lands. */
    const thrown = (press, lands) => page.evaluate(([press, lands]) => {
      const h = window.__bastions
      h.hold({}); h.stillFoes(1.5); h.advanceSim(1.4); h.setHealth(1); h.healFoes() // (held until just before it lands)
      const { player: p, foe: f } = h.duelInfo()
      h.warpFoe(p.x, p.z + 5, true)
      h.stillFoes(0.1); h.advanceSim(0.02)
      const yaw = 0
      h.pinCamera([p.x + 2.9, 1.9, p.z + 2.6], [p.x, 1, p.z + 1.2])
      h.hold({ yaw })
      const made = h.guardInfo().made.struck
      const hp = h.duelInfo().player.hp
      let cast = false
      for (let i = 0; i < 20 && !(cast = h.labCast(f.id)); i++) { h.stillFoes(0.1); h.advanceSim(0.1) }
      h.stillFoes(0.5) // (once thrown it comes by itself: no punch of theirs may land before it)
      for (let t = 0; t < 3; t += 1 / 60) {
        if (press !== null && t >= lands - press) h.hold({ yaw, block: true })
        h.advanceSim(1 / 60)
        if (h.duelInfo().player.hp < hp - 12 || h.guardInfo().made.struck > made) return { t, cast, lost: hp - h.duelInfo().player.hp, met: h.guardInfo().made.struck > made, stun: h.unit(f.id).stunT, perfect: h.fightInfo().last.some((e) => e.kind === 'perfect-parry' && e.by === p.id) }
      }
      return { t: -1, cast, stun: 0 }
    }, [press, lands])
    const stun = () => page.evaluate(() => { const h = window.__bastions; return h.unit(h.duelInfo().foe.id).stunT })
    // (what lands may be a blow of the foe's own: the throw itself is what is timed here)
    let hit
    for (let i = 0; i < 6 && !hit?.cast; i++) hit = await thrown(null, 0)
    say('the foe\'s throw lands on an open player', hit.cast && hit.t > 0 && !hit.met, JSON.stringify(hit))
    say('and shows no shield', (await frames(3)) === 0)
    for (const [name, press] of element === 'fire' ? [] : [['block', 0.6], ['parry', 0.09], ['perfect', 0.04]]) {
      // (the foe thinks for themselves too: now and then the throw comes a little sooner or later than the first did)
      let r
      for (let tries = 0; tries < 4; tries++) {
        r = await thrown(press, hit.t)
        if (r.met && (name === 'block' ? r.lost > 1 : r.lost < 1) && (name !== 'perfect' || r.perfect)) break
        await frames(26, 0.1)
      }
      const draws = await frames(3)
      const s = await stun()
      say(`${name}: caught, shield and sparks in two draws`, r.met && draws === 2, JSON.stringify({ ...r, draws }))
      say(`${name}: the thrower ${name === 'block' ? 'is not' : 'is'} staggered`, name === 'block' ? s < 0.3 : s > 0.3, s.toFixed(2))
      await frames(2)
      await shot(`duel-${name}`)
      await frames(40, 0.1)
    }
    // it wears off, and they fight on
    const after = await page.evaluate(() => { const h = window.__bastions; h.hold({}); h.advanceSim(0.9); return h.unit(h.duelInfo().foe.id).stunT })
    say('the stagger wears off', after === 0, String(after))
    await frames(2)
    say('our two shaders were there before the first blow, and none came after', programs === 2 && (await made()) === 2, `${programs}, then ${await made()}`)
    const more = (await buttons()).filter((b) => !count.includes(b))
    say('no button added but the game\'s own', more.every((b) => GAMES.test(b)), more.join(', '))
    await page.evaluate(() => { window.pace = null; const h = window.__bastions; h.pinCamera(null); h.freezeSim(false); h.pauseAction('quit') })
    await frames(1)
    say('gone with the match', (await frames(2)) === 0)
  }

  if (env.PART !== 'duel') {
    await page.evaluate((q) => { window.pace = null; window.__bastions.openCity(undefined, { quality: q, time: 'midday' }) }, quality)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityRaid().raid.sound(); h.cityRun(4) })
    // (the guard out there is `combat-siege`'s, which comes by itself, a part a frame)
    await page.evaluate(() => { window.pace = 1000 / 60 })
    await page.waitForFunction(() => !!document.querySelector('.ebsx-row'), null, { polling: 200 })
    await page.evaluate(() => {
      const h = window.__bastions
      h.cityWarp(0, 56, 0, 0)
      h.cityRun(0.1, true)
      h.cityView([3.4, 1.9, 58.4], [0, 1, 56.8])
    })
    await bare('.ebct-root > :not(canvas), .ebct-root > :not(canvas) *')
    await frames(20)
    say('raid: no draw while nobody guards', (await frames(4)) === 0)
    /** A blade comes down on the hero `after` s after K goes down. */
    const blade = async (after) => {
      await page.evaluate(() => {
        const h = window.__bastions
        const { raid } = h.cityRaid()
        h.cityWarp(0, 56, 0, 0)
        raid.living.forEach((r, i) => Object.assign(r, i ? { x: 30, z: 100, stun: 99, wait: 99 } : { x: 0, z: 57.3, vx: 0, vz: 0, stun: 0, hp: 180, wait: 9, kind: 'blade' }))
      })
      const step = (n) => page.evaluate((n) => new Promise((go) => { window.pace = 1000 / 60; window.gl.ours = 0; let most = 0; const f = () => { most = Math.max(most, window.gl.ours); window.gl.ours = 0; if (n-- > 0) { window.__bastions.cityRun(1 / 60, true); requestAnimationFrame(f) } else { window.pace = 0; go(most) } }; requestAnimationFrame(f) }), n)
      await page.keyboard.up('KeyK')
      await step(45)
      await page.keyboard.down('KeyK')
      await step(after)
      await page.evaluate(() => { window.__bastions.cityRaid().raid.living[0].wait = 0 })
      const draws = await step(4)
      return { draws, ...(await page.evaluate(() => { const d = window.__bastions.cityRaid(); return { health: d.health, stun: d.raid.living[0].stun } })) }
    }
    let r = await blade(40)
    say('raid: a blade on a held guard shows the shield', r.draws === 2 && r.health < 99.5 && r.stun === 0, JSON.stringify(r))
    await shot('raid-block')
    await frames(20, 0.1)
    r = await blade(3)
    say('raid: in time, a parry and its window', r.draws === 2 && r.stun > 0.4, JSON.stringify(r))
    await shot('raid-parry')
    await page.keyboard.up('KeyK')
    await page.evaluate(() => { window.pace = null; window.__bastions.closeCity() })
    await frames(1)
    say('raid: gone with the city', (await frames(2)) === 0)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

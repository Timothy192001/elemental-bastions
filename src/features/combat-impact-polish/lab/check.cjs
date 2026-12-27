// The feature in the built game (npm run build first): PASS / FAIL, numbers and pictures. One fight a run, so that two can go
// side by side (about three minutes on a computer without a graphics card). How far the picture trembles is read from the
// camera the card is given.
// env: MODE (duel; practice, trial, attack, defend, raid), FACTION (the player's; flame), FOE (stone), PHONE=1 (844x390) or
// PHONE=upright (390x844), QUALITY (medium), OUT=<folder> for pictures, ROOT (dist; another build, to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { env } = process
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const ELEMENT = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const mode = env.MODE || 'duel'
const faction = env.FACTION || 'flame'
const foe = env.FOE || 'stone'
const size = env.PHONE === 'upright' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 720, height: 450 }
let bad = 0
const t0 = Date.now()
const line = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ...a)
const say = (what, ok, more = '') => { if (!ok) bad++; line(ok ? 'PASS' : 'FAIL', `${mode} ${faction} ${size.width}x${size.height}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    // our own clock: every frame as long as we say
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // our program, known by its name; and the camera and lens of the last frame
    const gl = WebGL2RenderingContext.prototype
    const o = (window.ours = { names: [], draws: 0, hits: 0, view: null, lens: 1 })
    const [names, places] = [new WeakMap(), new WeakMap()]
    const { linkProgram, useProgram, drawElementsInstanced, getUniformLocation, uniformMatrix4fv } = gl
    gl.linkProgram = function (p) {
      const n = (this.getAttachedShaders(p) || []).map((s) => (/SHADER_NAME (\S+)/.exec(this.getShaderSource(s)) || [])[1]).find(Boolean) || '?'
      o.names.push(n)
      names.set(p, n)
      return linkProgram.call(this, p)
    }
    let now = null
    gl.useProgram = function (p) { now = p; return useProgram.call(this, p) }
    gl.drawElementsInstanced = function (...a) {
      if (a[4] && names.get(now) === 'combat-impacts') { o.draws++; o.hits = Math.max(o.hits, a[4]) }
      return drawElementsInstanced.apply(this, a)
    }
    gl.getUniformLocation = function (p, n) { const l = getUniformLocation.call(this, p, n); if (l) places.set(l, n); return l }
    gl.uniformMatrix4fv = function (l, t, m, ...a) {
      const what = l && names.get(now) === 'combat-impacts' && places.get(l)
      if (what === 'viewMatrix') o.view = Array.from(m)
      if (what === 'projectionMatrix') o.lens = m[5]
      return uniformMatrix4fv.call(this, l, t, m, ...a)
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'medium'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  line('     menu')

  /** `n` frames of `s` seconds: draws and hits of ours in the busiest, in how many there were any, and the cameras */
  const frames = (n, s = 1 / 60) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    const o = window.ours
    const most = { draws: 0, hits: 0, shown: 0, views: [] }
    o.draws = o.hits = 0
    const f = () => {
      most.draws = Math.max(most.draws, o.draws)
      most.hits = Math.max(most.hits, o.hits)
      if (o.draws) { most.shown++; most.views.push(o.view); most.lens = o.lens }
      o.draws = o.hits = 0
      if (window.__bastions.cityRaid()) window.__bastions.cityRun(s, true)
      window.each?.()
      if (--k > 0) requestAnimationFrame(f)
      // (as good as still)
      else { window.pace = 0.01; go(most) }
    }
    requestAnimationFrame(f)
  }), [n, s])
  /** how far the middle of the picture was moved in any of these, against the last (pixels of the page) */
  const moved = (views, lens) => {
    const z = (m) => [m[2], m[6], m[10]]
    const last = z(views[views.length - 1])
    return Math.max(...views.map(z).map((a) => Math.hypot(a[1] * last[2] - a[2] * last[1], a[2] * last[0] - a[0] * last[2], a[0] * last[1] - a[1] * last[0]))) * lens * (size.height / 2)
  }
  let n = 0
  const shot = async () => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${faction}-${size.width}-${String(n++).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 90 })
  }
  /** Does `what`, looks on and says whether it was shown as it should be: `pictures` three frames of `step` seconds apart, then
   *  `after` more of 1/30 s, and nothing of it is left (`on`: but the fight goes on). */
  const watch = async (name, what, { pictures = 3, step = 1 / 60, after = 14, on = false } = {}) => {
    // (whatever there was before is over)
    await frames(9, 1 / 12)
    const from = await page.evaluate(() => window.ours.names.length)
    await what()
    const all = { draws: 0, hits: 0, shown: 0, views: [], lens: 1 }
    for (let i = 0; i < pictures + 1; i++) {
      const f = i < pictures ? await frames(3, step) : await frames(after, 1 / 30)
      if (i < pictures) await shot()
      all.draws = Math.max(all.draws, f.draws)
      all.hits = Math.max(all.hits, f.hits)
      all.shown += f.shown
      all.views.push(...f.views)
      if (f.lens) all.lens = f.lens
    }
    const left = await frames(3)
    const px = all.views.length > 2 ? moved(all.views, all.lens) : 0
    const seen = JSON.stringify({ draws: all.draws, hits: all.hits, frames: all.shown, ...(on ? {} : { moved: +px.toFixed(2) }) })
    say(`${name}: shown in one draw call${on ? '' : ', and gone again'}`, all.draws === 1 && all.shown > 3 && (on || !left.draws), seen)
    const made = await page.evaluate((k) => window.ours.names.slice(k), from)
    // (what the game still has to load comes when it comes, with this feature or without)
    say(`${name}: no shader is made for it`, !made.includes('combat-impacts'), made.length ? `the game made some of its own meanwhile: ${made.join(', ')}` : '')
    return { ...all, px }
  }
  const quit = async () => {
    await page.evaluate(() => { const h = window.__bastions; h.hold({}); h.pinCamera(null); h.pauseAction('quit') })
    await frames(3)
    const { draws } = await frames(3)
    say('nothing is left in the menu', !draws, `${draws} draws`)
  }
  const bare = () => page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf], [class^=ebsg], .ebct-root > :not(canvas), .ebct-root > :not(canvas) * { visibility: hidden !important }' })

  if (mode === 'attack' || mode === 'defend') {
    const side = mode === 'attack' ? 'attacker' : 'defender'
    await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [side, faction, foe])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300 })
    for (let i = 0; i < 30 && (await page.evaluate(() => { window.__bastions.siegeSkip(); return window.__bastions.snapshot().state })) !== 'play'; i++) await frames(6, 1 / 20)
    line('     siege on')
    // on until somebody of theirs is near, and the hero before them
    const met = await page.evaluate((side) => {
      const h = window.__bastions
      if (side === 'attacker') h.siegeMatch().command({ command: 'shield-march', lane: 'center' })
      for (let i = 0; i < 80; i++) {
        h.advanceSim(1)
        h.setHealth(1)
        const t = h.siegeMatch().heroTargets(side).find((q) => !q.thing)
        if (t) return { x: t.x, z: t.z }
      }
      return null
    }, side)
    say('somebody to strike', !!met, JSON.stringify(met))
    await bare()
    // a whole chain of the hero's, whoever is next: its last blow, and what the soldiers throw meanwhile
    const chain = () => page.evaluate((side) => {
      const h = window.__bastions
      let k = 0
      h.hold({ yaw: 0, attack: true })
      window.each = () => {
        if (k++ % 9) return
        h.setHealth(1)
        const t = h.siegeMatch().heroTargets(side).find((q) => !q.thing)
        if (t) h.warp(t.x, t.z - t.r - 1.1)
        const { x, z } = h.siegeMatch().hero
        h.pinCamera([x + 3, 2.4, z - 1.6], [x, 0.9, z + 1.1])
      }
    }, side)
    await watch('a chain of blows', chain, { pictures: 16, step: 1 / 30, after: 60, on: true })
    await page.evaluate(() => { window.each = null })
    await quit()
  } else if (mode === 'raid') {
    await page.evaluate((q) => { window.pace = null; window.__bastions.openCity(undefined, { quality: q, time: 'midday' }) }, env.QUALITY || 'medium')
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
    await page.evaluate(() => {
      const h = window.__bastions
      h.cityHold(true)
      h.cityRaid().raid.sound()
      h.cityRun(4)
      h.cityWarp(0, 56, 0, 0)
      h.cityRun(0.1, true)
      h.cityRaid().raid.living.slice(0, 3).forEach((r, i) => Object.assign(r, { x: (i - 1) * 1.5, z: 58.6, wait: 99, stun: 99 }))
      h.cityRun(0.05, true)
    })
    line('     raid on')
    await bare()
    const blow = (damage) => page.evaluate((damage) => { const { raid } = window.__bastions.cityRaid(); raid.hurt(raid.living[0].id, { damage, stagger: 99, knock: 0, dirX: 0, dirZ: 1 }) }, damage)
    await watch('a blow', () => blow(40))
    const hard = await watch('a hard blow', () => blow(64))
    say('a hard blow trembles, a little', hard.px > 0.8 && hard.px < 4, `${hard.px.toFixed(2)} pixels`)
    // (the raid holds its breath in a blow that is not a hard one: less of its clock goes by. Read from the one beside.)
    const clock = () => page.evaluate(() => window.__bastions.cityRaid().raid.living[1].since)
    const went = async (damage) => { await frames(6, 1 / 12); const a = await clock(); if (damage) await blow(damage); await frames(4); return (await clock()) - a }
    const [free, held] = [await went(0), await went(40)]
    say('the raid holds its breath in a blow', free - held > 0.014 && free - held < 0.018, `${((free - held) * 1000).toFixed(1)} ms of ${(free * 1000).toFixed(0)}`)
    await watch('a blow on the hero', () => page.evaluate(() => { window.__bastions.cityRaid().health -= 14 }))
  } else {
    const m = { duel: 'duel', practice: 'trial2', trial: 'trial' }[mode]
    const map = { duel: 'ruined-plain', practice: 'tide-meadow', trial: 'drowned-field' }[mode]
    await page.evaluate(([e, o, m, map, dojo]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: o, rounds: 3, standoff: false, dojo } }) }, [ELEMENT[faction], ELEMENT[foe], m, map, mode === 'practice' ? 'stand' : null])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => {
      const h = window.__bastions
      h.skipIntro()
      for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
    })
    line('     fight on')
    /** the two face to face, the camera beside them */
    const place = () => page.evaluate(() => {
      const h = window.__bastions
      h.stillFoes(999)
      h.setHealth(1)
      h.healFoes()
      const { x, z } = h.duelInfo().player
      h.warpFoe(x, z + 1.5)
      h.hold({ yaw: 0 })
      h.pinCamera([x + 3.4, 1.7, z + 0.75], [x, 1, z + 0.75])
    })
    await place()
    await bare()
    // (the camera swings over from the fight's opening)
    await frames(24, 1 / 12)
    const strike = (share) => page.evaluate((share) => { const h = window.__bastions; const { id, maxHp } = h.duelInfo().foe; h.labStrike(id, null, false, maxHp * share) }, share)
    await watch('a blow', () => strike(0.04))
    await place()
    const hard = await watch('a hard blow', () => strike(0.35))
    say('a hard blow trembles, a little', hard.px > 0.8 && hard.px < 6, `${hard.px.toFixed(2)} pixels, the game's own with it`)
    await place()
    await watch('a hard blow on the player', () => page.evaluate(() => window.__bastions.hurtPlayer(30, 4)))
    await quit()
  }
  const names = await page.evaluate(() => window.ours.names.filter((x) => x === 'combat-impacts').length)
  say('its one shader was made before the fight', names >= 1, `${names} times (again where the lights or the picture differ)`)
  say('no errors', !errors.length, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })

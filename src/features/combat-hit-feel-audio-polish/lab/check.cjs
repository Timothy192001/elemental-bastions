// The feature in the running game (`npm run dev` first): PASS / FAIL. One part a run, so several can go side by side:
// PART=steps (steps a second against the game's prints, slow walk to sprint), duel (blows, a parry, then the phone is locked and opened), siege (the hero's blows on a base siege), raid ("Defend").
// env: PORT (47321)
const { chromium } = require('playwright')
const { env } = process
const part = env.PART || 'duel'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part}: ${what}`, typeof more === 'string' ? more : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.polish = (await import('/src/features/combat-hit-feel-audio-polish/register.ts')).default
    window.lock = (on) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => on })
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') })
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      window.dispatchEvent(new Event(on ? 'pagehide' : 'pageshow'))
    }
  })
  const buttons = await page.evaluate(() => document.querySelectorAll('button').length)
  await page.touchscreen.tap(5, 5) // (sound wants a touch)
  const info = () => page.evaluate(() => window.polish.now.info())
  const frames = (n = 3) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const wait = (ms) => new Promise((go) => setTimeout(go, ms))
  const loaded = () => page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold }, null, { polling: 200 })
  const made = () => page.waitForFunction(() => window.polish.now.info().sound?.ready, null, { polling: 100 })
  say('it found the game\'s sound and feel', (await info()).sound !== null && (await info()).feel, await info())
  const leave = async () => {
    await page.evaluate(() => window.lock(true))
    await wait(400)
    const gone = await page.evaluate(() => ({ audio: window.__bastions.audioDebug().ctxState, ...window.__bastions.flow() }))
    await page.evaluate(() => window.lock(false))
    await wait(1500)
    const back = await page.evaluate(async () => {
      const a = window.__bastions.audioDebug()
      await new Promise((go) => setTimeout(go, 300))
      return { audio: a.ctxState, moves: window.__bastions.audioDebug().currentTime > a.currentTime }
    })
    say('locked: the sound sleeps', gone.audio === 'suspended', gone.audio)
    say('opened again: it runs, and its clock moves', back.audio === 'running' && back.moves, back)
    return gone
  }

  if (part === 'duel') {
    await page.evaluate(() => void window.__bastions.startMode('water', { mode: 'duel', map: 'ruined-plain', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }))
    await page.waitForFunction(() => window.__bastions.duelInfo().active, null, { polling: 200 })
    await loaded()
    await made()
    await page.evaluate(() => { const h = window.__bastions; h.skipIntro(); h.stillFoes(999); h.freezeSim(true); for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25) })
    const a = await info()
    await page.evaluate(() => window.__bastions.hurtPlayer(20, 1))
    await wait(120)
    const b = await info()
    say('a blow on the player is heard', b.sound.played === a.sound.played + 1, b.sound)
    await page.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 40; i++) h.labStrike(h.duelInfo().foe.id, null, false, 1) })
    const c = await info()
    say('forty blows at once are few sounds', c.sound.played - b.sound.played <= 2 && c.sound.dropped > 30, c.sound)
    // a real thumb on the stick as the phone locks, which is never told to have been lifted
    await page.evaluate(() => { const h = window.__bastions; h.advanceSim(2); h.freezeSim(false) })
    const box = await page.evaluate(() => { const r = document.getElementById('stick').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
    const touch = await ctx.newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box[0], y: box[1] }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box[0], y: box[1] + 45 }] })
    await frames(4)
    const speed = () => page.evaluate(async () => { const at = () => window.__bastions.duelInfo().player; const p = at(); const { x, z } = p; window.__bastions.advanceSim(0.5); return Math.hypot(at().x - x, at().z - z) })
    const before = await speed()
    const gone = await leave()
    say('and the match is paused', gone.paused === true)
    await page.evaluate(() => { const h = window.__bastions; h.pause(false); h.advanceSim(1) })
    const after = await speed()
    say('a held stick is let go of: they stand still', before > 0.5 && after < 0.05, { before, after })
  }

  if (part === 'steps') {
    await page.evaluate((el) => void window.__bastions.startMode(el, { mode: 'siege' }), env.EL || 'earth')
    await loaded()
    await page.evaluate(() => window.__bastions.skipIntro())
    await page.waitForFunction(() => window.__bastions.state === 'play' && !window.__bastions.flow().countdown, null, { polling: 100 })
    // (each frame is stepped by hand: as many a second as asked for, whatever this machine draws)
    const rows = await page.evaluate(() => {
      const h = window.__bastions
      const { polish } = window
      h.filmLook(true)
      const run = (s, hz) => { for (let i = 0; i < s * hz; i++) { h.playOut(1 / hz, 1 / hz); polish.update(null, 1 / hz) } }
      const steps = () => Object.entries(h.mixInfo().sounds).filter(([k]) => /^step:.*(walk|run|sprint)\/me/.test(k)).reduce((n, [, v]) => n + v, 0)
      run(3, 60)
      const out = []
      for (const [hz, forward, sprint] of [[60, 0.3, false], [60, 0.75, false], [60, 1, false], [60, 1, true], [30, 0.3, false], [30, 1, true]]) {
        h.warp(0, -40)
        h.hold({ forward, sprint })
        run(1.2, hz)
        const was = [steps(), polish.now.info().steps.boots]
        let way = 0
        let q = h.snapshot().player
        for (let i = 0; i < 12; i++) { run(0.25, hz); const n = h.snapshot().player; way += Math.hypot(n.x - q.x, n.z - q.z); q = n }
        out.push({ hz, sprint, speed: +(way / 3).toFixed(1), heard: +((steps() - was[0]) / 3).toFixed(1), boots: +((polish.now.info().steps.boots - was[1]) / 3).toFixed(1), prints: +(way / 3 / 0.8).toFixed(1) })
      }
      h.hold({})
      h.filmLook(false)
      return out
    })
    for (const r of rows) say(`${r.sprint ? 'sprint' : r.speed < 2 ? 'slow walk' : 'run'} at ${r.hz} frames: the boots are what is heard`, r.heard === r.boots && r.heard >= 1.3 && r.heard <= 4.7, r)
  }

  if (part === 'siege') {
    await page.evaluate(() => void window.__bastions.startSiege('attacker', 'tide', 'flame'))
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 200 })
    await loaded()
    await made()
    await page.evaluate(() => { const h = window.__bastions; h.siegeSkip(); h.skipIntro() })
    await page.waitForFunction(() => window.__bastions.flow().phase === 'play', null, { polling: 100 })
    const strike = await page.evaluate(async () => {
      const h = window.__bastions
      h.freezeSim(true)
      const before = window.polish.now.info()
      const { Stage3 } = await import('/src/bases/integration/stage3/index.ts')
      // (the siege itself is not handed out: caught at its next step)
      const own = Stage3.prototype.update
      let siege = null
      Stage3.prototype.update = function (dt) { siege = this; return own.call(this, dt) }
      for (let i = 0; i < 40 && !siege?.targets().length; i++) h.advanceSim(0.1)
      Stage3.prototype.update = own
      const t = siege.targets()
      let met = 0
      let kick = 0
      for (let i = 0; i < 30; i++) if (siege.strike(t[i % t.length].id, 5, i % 5 ? 1 : 3, 0, 60)) met++
      await new Promise((go) => { let n = 6; const f = () => { kick = Math.max(kick, h.punchInfo().feel.kick); n-- ? requestAnimationFrame(f) : go() }; f() })
      return { met, kick, before, after: window.polish.now.info() }
    })
    say('thirty blows on soldiers are one or two sounds', strike.met > 5 && strike.after.sound.played - strike.before.sound.played >= 1 && strike.after.sound.played - strike.before.sound.played <= 2, strike.after.sound)
    say('and knock the picture, gently', strike.kick > 0.001 && strike.kick <= 0.12, strike.kick)
    say('without more than two jolts', strike.after.jolts.let <= 2, strike.after.jolts)
    await leave()
  }

  if (part === 'raid') {
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityRaid().raid.sound(); h.cityRun(4) })
    await made()
    const r = await page.evaluate(async () => {
      const h = window.__bastions
      h.cityWarp(0, 56, 0, 0)
      h.cityRun(0.1, true)
      const { raid } = h.cityRaid()
      raid.living.slice(0, 3).forEach((o, i) => Object.assign(o, { x: (i - 1) * 1.3, z: 58.6, wait: 9, stun: 9 }))
      h.cityRun(0.05, true)
      const a = window.polish.now.info()
      for (const o of raid.living.slice(0, 3)) raid.hurt(o.id, { damage: 81 })
      h.cityRun(0.04, true)
      const b = window.polish.now.info()
      h.cityRun(2)
      const c = window.polish.now.info()
      h.cityRaid().health -= 20
      h.cityRun(0.04, true)
      return { a, b, c, d: window.polish.now.info() }
    })
    say('three struck at once are one sound and one jolt', r.b.sound.played === r.a.sound.played + 1 && r.b.jolts.let === r.a.jolts.let + 1, [r.a, r.b])
    say('the picture is knocked, and comes to rest', r.b.spring > 0.001 && r.b.spring <= r.b.most && r.c.spring === 0, [r.b.spring, r.c.spring])
    say('a blow on the hero jolts', r.d.jolts.let === r.c.jolts.let + 1 && r.d.spring > 0, r.d)
    // a guard held out in the field, by the part of the game that owns it
    const g = await page.evaluate(async () => {
      const { GuardParryController } = await import('/src/bases/city-expansion/elemental-block-parry/index.ts')
      await new Promise((go) => setTimeout(go, 500))
      const guard = new GuardParryController('tide', {})
      const n = window.polish.now.info().sound.played
      guard.step(1 / 60, { held: true, x: 0, y: 0, z: 0, yaw: 0 })
      const { kind } = guard.receive({ kind: 'melee', attacker: 1, fromX: 0, fromZ: 2, damage: 10 })
      return { kind, more: window.polish.now.info().sound.played - n }
    })
    say('a blow caught on the guard rings', g.kind !== 'hit' && g.more === 1, g)
    await leave()
  }
  const last = await info()
  say('nothing broke', !last.broken && !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  if (part === 'duel') {
    const own = await page.evaluate(() => window.polish.now && document.querySelectorAll('[class*="hit-feel-audio"], [id*="hit-feel-audio"]').length)
    say('nothing of ours on the page', own === 0, `${buttons} buttons in the menu, none of them ours`)
  }
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

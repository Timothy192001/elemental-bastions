// The end of a fight in the running game (`npm run dev`): PASS / FAIL, and pictures with OUT=<folder>.
//   WHAT=duel (duel, trial, trial2, raid)  END=win|lose  EL=fire|water|earth|air (raid: FACTION)  SIZE=844x390  STILL=1 (Reduce Motion)
//   EL=water END=lose OUT=shots node src/features/hero-victory-emotes/lab/check.cjs
const fs = require('fs')
const { chromium } = require('playwright')
const E = process.env
const what = E.WHAT || 'duel'
const end = E.END || 'win'
const el = E.EL || 'fire'
const faction = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }[el]
const [width, height] = (E.SIZE || '844x390').split('x').map(Number)
const name = `${what}-${el}-${end}${E.SIZE ? `-${E.SIZE}` : ''}${E.STILL ? '-still' : ''}`
let bad = 0
const say = (t, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${t}`, ok ? '' : more) }

;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width, height } })
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await p.addInitScript(([f, still]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: still }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 0, essence: 0 } }))
  }, [faction, !!E.STILL])
  await p.goto(`http://127.0.0.1:${E.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await p.evaluate(async () => { window.plugin = (await import('/src/features/hero-victory-emotes/register.ts')).default })
  const info = () => p.evaluate(() => window.plugin.now?.info)
  const shot = async (n) => {
    if (!E.OUT) return
    fs.mkdirSync(E.OUT, { recursive: true })
    await p.screenshot({ path: `${E.OUT}/${name}-${n}.jpg`, type: 'jpeg', quality: 80 })
  }

  if (what === 'raid') {
    await p.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
    await p.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await p.evaluate(() => window.__bastions.cityDefend(true))
    await p.waitForSelector('.ebwp-go')
    await p.click('.ebwp-go')
    await p.waitForSelector('.ebwp', { state: 'detached' })
    await p.evaluate((at) => {
      const h = window.__bastions
      h.cityHold(true)
      if (at) h.cityWarp(...at)
      h.cityRun(0.2, true)
    }, E.AT ? JSON.parse(E.AT) : null)
    const phase = await p.evaluate(([e]) => {
      const { raid } = window.__bastions.cityRaid()
      // (how a raid comes to its end is not looked at here)
      raid.phase = e === 'win' ? 'held' : 'lost'
      return { over: raid.over, phase: raid.phase }
    }, [end])
    say('the raid is over', phase.over, JSON.stringify(phase))
    for (const [n, s] of (E.TIMES || '0.5,1.2,2.2,2.8').split(',').map((t, i, a) => [i, +t - (i ? +a[i - 1] : 0)])) {
      await p.evaluate((s) => { for (let i = 0; i < Math.round(s * 30); i++) window.__bastions.cityRun(1 / 30, false); window.__bastions.cityRun(0.001, true) }, s)
      await shot(n)
    }
    const i = await info()
    say('the hero is in their figure', i.me?.t > 1.5 && i.me.kind === (end === 'win' ? 'victory' : 'sink'), JSON.stringify(i))
    const card = () => p.evaluate(() => { const c = document.querySelector('.ebcw-end'); return { there: !c.hidden, seen: +getComputedStyle(c).opacity } })
    let c = await card()
    say(E.STILL ? 'the card is there at once' : 'the card waits', c.there && (E.STILL ? c.seen === 1 : c.seen === 0), JSON.stringify(c))
    if (!E.STILL) {
      await p.mouse.click(width / 2, height * 0.6)
      await p.waitForTimeout(600)
      c = await card()
      say('one tap brings it, and does nothing else', c.there && c.seen === 1 && (await p.evaluate(() => window.__bastions.cityRaid()?.raid.over)), JSON.stringify(c))
    }
    await shot('card')
    await p.waitForTimeout(500)
    await p.click('.ebct-root [data-end="again"]')
    await p.waitForFunction(() => window.__bastions.cityRaid() && !window.__bastions.cityRaid().raid.over)
    await p.evaluate(() => window.__bastions.cityRun(0.1, true))
    const after = await info()
    say('a new raid begins with nothing left of it', !after.me && !after.shot && !(await p.evaluate(() => document.querySelector('.ebhv-wait'))), JSON.stringify(after))
  } else {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[what]
    const foe = E.FOE || (el === 'fire' ? 'earth' : 'fire')
    await p.evaluate(([e, m, map, foe]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe, rounds: 1, standoff: false, dojo: null } }) }, [el, what, map, foe])
    await p.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && ['play', 'intro'].includes(window.__bastions.snapshot().state) }, null, { polling: 300 })
    const rounds = await p.evaluate(async () => {
      const h = window.__bastions
      h.skipIntro()
      h.freezeSim(true)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
      h.skipIntro()
      for (let i = 0; i < 60 && (i < 6 || h.duelInfo().phase !== 'fight'); i++) h.advanceSim(0.25)
      h.playOut(0.4)
      const f = h.duelInfo().foe
      h.warp(f.x + 1.5, f.z)
      h.playOut(0.3)
      return h.duelInfo()
    })
    say('a duel is on', rounds.phase === 'fight', JSON.stringify(rounds))
    const looks = []
    await p.evaluate((e) => {
      const h = window.__bastions
      for (let i = 0; i < 12 && h.duelInfo().phase === 'fight'; i++) {
        if (e === 'lose') h.hurtPlayer(9999, 4)
        else h.labStrike(h.duelInfo().foe.id, 'fire', false, 9999)
        h.playOut(0.05)
      }
    }, end)
    const t0 = await p.evaluate(() => window.__bastions.duelInfo())
    say('and is decided', t0.status === (end === 'win' ? 'won' : 'lost'), JSON.stringify(t0))
    // real frames from here on: the camera, the clock and the end sheet as a player has them
    await p.evaluate(() => { window.jumps = 0; window.__bastions.freezeSim(false) })
    let n = 0
    for (const t of (E.TIMES || '0.9,1.9,3.4').split(',').map(Number)) {
      await p.waitForFunction((t) => { const i = window.plugin.now.info; return (i.shot?.t ?? 0) >= t - 0.25 }, t, { polling: 30 })
      looks.push(await info())
      await shot(n++)
    }
    const i = looks[looks.length - 1]
    say('the player is in their figure', i.me?.t > 1.5 && i.me.kind === (end === 'win' ? 'victory' : 'rise'), JSON.stringify(i))
    say('and so is the other', i.foe?.t > 1 && i.foe.win === (end === 'lose'), JSON.stringify(i.foe))
    say('each of their own faction', i.me?.faction === faction && i.foe?.faction !== faction)
    const cam = await p.evaluate(() => window.__bastions.snapshot().camera)
    say('the camera is ours', i.pinned, JSON.stringify(cam))
    const left = await p.evaluate(() => [...document.querySelectorAll('#hud *,body>*')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => [e, e.getBoundingClientRect()]).filter(([e, r]) => r.width && r.height && r.top > innerHeight * 0.55 && !e.children.length && e.tagName !== 'CANVAS').map(([e]) => e.id || e.className || e.parentElement.id))
    say('nothing but the call at the foot of the picture', left.every((n) => n === 'ebd-call'), left.join())
    await p.evaluate(() => { window.__bastions.advanceSim(3) }) // (software drawing is slow)
    await p.waitForFunction(() => !document.getElementById('end').hidden && window.__bastions.snapshot().state === 'ended', null, { polling: 200 })
    await shot('sheet')
    await p.evaluate(() => { [...document.querySelectorAll('#end button')].find((b) => /rematch|play again/i.test(b.textContent)).click() })
    await p.waitForFunction(() => !window.plugin.now.info.over, null, { polling: 200 })
    const after = await info()
    say('the next match begins with nothing left of it', !after.me && !after.foe && !after.shot && !after.pinned, JSON.stringify(after))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await b.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message); process.exit(1) })

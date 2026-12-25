// The team duels in the running game (a fresh `npm run dev`), PASS / FAIL, one part a run.
// env: PORT (47321), PART: setup (the question at Duel's Start, by mouse, keys and finger) | base (the Arena doors and what
// they pay) | fight (a fight left to run: who hits whom, what they use) | ends (every way it can end, rematch, quitting),
// N (2 or 3), SIDE (fire), LEVEL (samurai), SIZE (844x390), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, PART = 'setup', N = '3', SIDE = 'fire', SIZE = '844x390', QUALITY = 'low', LEVEL = 'samurai', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const n = Number(N)
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', PART, SIZE, line, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = width < 1000
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: phone, hasTouch: phone })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/WebGLProgram|arena-team-modes|switched off/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  }, [QUALITY])
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.team = (await import('/src/features/arena-team-modes/register.ts')).default
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
  })
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${PART}${n}-${name}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  const up = () => page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 200 })
  const state = () => page.evaluate(() => {
    const f = window.team.fight
    const side = (s) => s.map((m) => ({ name: m.name, el: m.body.faction, up: m.body.alive, hp: Math.round(m.body.hp), x: +m.body.x.toFixed(1), z: +m.body.z.toFixed(1) }))
    return { size: window.team.doors.size, fight: f && { size: f.size, left: f.left, result: f.result, mine: side(f.teams.mine), theirs: side(f.teams.theirs) }, phase: window.__bastions.state, on: document.body.classList.contains('ebtm-on') }
  })
  const start = async (size, more = {}) => {
    await page.evaluate(([el, size, more]) => {
      window.team.doors.size = size
      window.team.doors.pending = true
      return void window.__bastions.startMode(el, { mode: 'duel', duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: true, dojo: null }, ...more })
    }, [SIDE, size, more])
    await up()
  }
  const begun = () => page.waitForFunction(() => window.team.fight && window.team.fight.left < 180, null, { polling: 100 })
  const sheet = () => page.evaluate(() => {
    const cards = [...document.querySelectorAll('.ebtm-veil button')].map((b) => b.getBoundingClientRect())
    return { n: cards.length, small: cards.filter((r) => r.height < 44 || r.width < 44).length, out: cards.filter((r) => r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5).length, focus: document.activeElement?.dataset?.size }
  })
  const setupUp = () => page.evaluate(() => { window.__bastions.menuMode('duel') })

  if (PART === 'setup') {
    await setupUp()
    const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
    await press('.ebq-start')
    const s = await sheet()
    say('Start asks for the size; three cards and Back fit', s.n === 4 && !s.small && !s.out, JSON.stringify(s))
    await shot('sheet')
    await page.keyboard.press('Escape')
    say('Escape closes it and leaves the setup', await page.evaluate(() => !document.querySelector('.ebtm-veil') && !document.querySelector('.ebq-setup').hidden && window.__bastions.state === 'menu'))
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('Enter')
    say('Enter asks too', (await sheet()).n === 4)
    await page.keyboard.press('Escape')
    // practice is one's own
    await press('.ebq-setup [data-key="dojo"]').catch(() => {})
    await press('.ebq-start')
    const dojo = await page.evaluate(() => ({ veil: !!document.querySelector('.ebtm-veil'), size: window.team.doors.size }))
    say('the Dojo starts without the question', !dojo.veil && dojo.size === 1, JSON.stringify(dojo))
    await up()
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await page.waitForFunction(() => window.__bastions.state === 'menu')
    await setupUp()
    await page.evaluate(() => { const d = () => document.querySelector('.ebq-setup [data-key="dojo"]'); for (let i = 0; i < 9 && d().classList.contains('on'); i++) d().click() })
    if (phone) {
      await page.locator('.ebq-start').tap()
      await page.locator(`.ebtm-card[data-size="${n}"]`).tap()
    } else {
      await page.locator('.ebq-start').click()
      await page.locator(`.ebtm-card[data-size="${n}"]`).click()
    }
    await up()
    const got = await state()
    say(`${n}v${n} goes straight into the match`, got.fight?.mine.length === n && got.fight.theirs.length === n && got.on, JSON.stringify(got.fight))
    say('each side in its own element', got.fight.mine.every((m) => m.el === got.fight.mine[0].el) && got.fight.theirs.every((m) => m.el !== got.fight.mine[0].el))
  }

  if (PART === 'base') {
    const enter = async (i) => {
      await page.evaluate((i) => { window.__bastions.openBase('arena'); document.querySelectorAll('.ebag-root:not([hidden]) .ebag-door')[i].click() }, i)
      await page.evaluate(() => document.querySelector('.ebag-root:not([hidden]) .ebag-enter').click())
      await up()
    }
    await enter(n - 1)
    const got = await state()
    const base = await page.evaluate(() => window.__bastions.baseInfo().fight)
    say(`the ${n}v${n} door opens`, got.fight?.size === n, JSON.stringify(got.fight?.mine))
    say('the base knows what it is', base?.state === 'running' && base.what.config.mode === `${n}v${n}` && base.what.config.foes === n, JSON.stringify(base?.what))
    await page.evaluate(() => window.__bastions.skipIntro())
    await begun()
    await page.evaluate(() => { for (const m of window.team.fight.teams.theirs) window.__bastions.labStrike(m.body.id, null, false, 99999) })
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    const end = await page.evaluate(() => ({ title: document.getElementById('endtitle').textContent, text: document.getElementById('eba-end')?.textContent, state: window.__bastions.baseInfo().fight?.state }))
    say('the win is paid', end.state === 'over' && end.title === 'Your team stands', JSON.stringify(end))
    await page.waitForTimeout(600)
    await shot('end')
    await page.evaluate(() => document.getElementById('rematch')?.click())
    await page.waitForFunction(() => window.__bastions.state === 'play' && window.team.fight)
    say('a rematch has the same teams', (await state()).fight?.mine.length === n)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await page.waitForFunction(() => window.__bastions.state === 'menu')
    await enter(0)
    const one = await state()
    say('the 1v1 door is the plain duel', !one.fight && !one.on && one.size === 1)
  }

  if (PART === 'fight') {
    await start(n, { difficulty: LEVEL })
    await page.evaluate(() => window.__bastions.skipIntro())
    await begun()
    await page.waitForTimeout(400)
    await shot('start')
    const over = await page.evaluate(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } }
      const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05 }
      const hud = box(document.getElementById('ebd-hud'))
      const hits = [...document.querySelectorAll('button, .ebm-root, .ebm-wrap, #topbar, #vitals, .ebam-live, #minimap')].filter((e) => seen(e) && !document.getElementById('ebd-hud').contains(e)).filter((e) => { const b = box(e); return b.l < hud.r - 1 && b.r > hud.l + 1 && b.t < hud.b - 1 && b.b > hud.t + 1 })
      return { hud, hits: hits.map((e) => e.id || e.className), bars: document.querySelectorAll('.ebtm-bar').length, rival: !!document.querySelector('#ebw-bar:not([hidden])') && seen(document.getElementById('ebw-bar')) }
    })
    say('the bars lie over nothing', !over.hits.length && over.bars === 2 * n - 1 && !over.rival, JSON.stringify(over))
    // the player only stands there; the match is stepped by hand, this plugin's part of a frame with it, to its end
    const log = await page.evaluate(([level]) => {
      const b = window.__bastions
      const fight = window.team.fight
      const { mine, theirs } = fight.teams
      const all = [...mine.slice(1), ...theirs]
      const me = mine[0].body
      let close = 0, ticks = 0, far = 0, down = null, t = 0
      const falls = [], out = []
      const start = b.botSkill()
      for (; t < 75 && !fight.result; t += 1 / 30) {
        b.advanceSim(1 / 30)
        fight.update(1 / 30, me.id)
        if (!me.alive && down === null) down = +t.toFixed(1)
        for (const m of all) {
          const d = m.body
          if (!d.alive) { if (!falls.some((f) => f.startsWith(m.name))) falls.push(`${m.name} ${t.toFixed(1)}`); continue }
          ticks++
          const r = Math.hypot(d.x, d.z)
          far = Math.max(far, r)
          if (r > 24 && out.length < 12 && ticks % 9 === 0) out.push([m.name, t.toFixed(1), d.x.toFixed(1), d.z.toFixed(1), d.kx.toFixed(1), d.kz.toFixed(1), d.swing.toFixed(2), d.cast].join(' '))
          const foes = (mine.includes(m) ? theirs : mine).filter((o) => o.body.alive).map((o) => Math.hypot(o.body.x - d.x, o.body.z - d.z))
          if (Math.min(...foes) < 1.2) close++
        }
      }
      const end = b.botSkill()
      const diff = {}
      for (const k of ['guards', 'blocks', 'parries', 'dodges', 'chains', 'swings']) diff[k] = end[k] - start[k]
      return { level, seconds: +t.toFixed(1), result: fight.result, playerDown: down, falls, ...diff, kit: b.kitInfo().botKits, tech: b.sigInfo().tech.bots, close: +(close / ticks).toFixed(2), far: +far.toFixed(1), out }
    }, [LEVEL])
    console.log(JSON.stringify(log))
    say('they strike, guard, dodge, and use their element', log.swings > 10 && log.guards > 0 && (log.dodges > 0 || LEVEL === 'recruit') && log.kit + log.tech > 0)
    say('they keep a distance and stay in the ring', log.close < 0.4 && log.far < 27, `${log.close} ${log.far}`)
    await page.waitForTimeout(500)
    await shot('fight')
    const cost = await page.evaluate(() => window.__bastions.frameCost(3, false).calls)
    console.log('calls', cost)
  }

  if (PART === 'ends') {
    await start(n)
    await page.evaluate(() => window.__bastions.skipIntro())
    await begun()
    const kill = (side, from = 0) => page.evaluate(([side, from]) => { for (const m of window.team.fight.teams[side].slice(from)) window.__bastions.labStrike(m.body.id, null, false, 99999) }, [side, from])
    // one enemy down is not the end; the player down is not either
    await kill('theirs', 1)
    await page.evaluate(() => window.__bastions.hurtPlayer(99999))
    await page.waitForTimeout(700)
    const mid = await state()
    const call = await page.evaluate(() => document.querySelector('.ebtm-call').textContent)
    say('with the player down the allies fight on', mid.phase === 'play' && !mid.fight.mine[0].up && mid.fight.mine[1].up && /fights? on/.test(call), call)
    await shot('down')
    await kill('theirs')
    await page.waitForFunction(() => window.team.fight?.result === 'win')
    await shot('won')
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    const read = () => page.evaluate(() => ({ r: document.getElementById('end').dataset.result, k: document.getElementById('endkicker').textContent, t: document.getElementById('endtitle').textContent, b: document.getElementById('endbody').textContent, s: document.getElementById('endstats').textContent, x: document.getElementById('eba-end')?.textContent, on: document.body.classList.contains('ebtm-on') }))
    const won = await read()
    say('all of them down is a win, also without the player', won.t === 'Your team stands' && !won.on && !/Rival/.test(won.x ?? ''), JSON.stringify(won))
    await page.waitForTimeout(700)
    await shot('end')
    await page.evaluate(() => document.getElementById('rematch').click())
    await page.waitForFunction(() => window.__bastions.state === 'play' && window.team.fight)
    const again = await state()
    say('Rematch: all up again', again.fight.mine.length === n && [...again.fight.mine, ...again.fight.theirs].every((m) => m.up))
    await begun()
    await kill('mine', 1)
    await page.waitForTimeout(500)
    say('the allies down, the player up: it goes on', (await state()).phase === 'play')
    await page.evaluate(() => window.__bastions.hurtPlayer(99999))
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    const lost = await read()
    say('all of yours down is a defeat', lost.t === 'Your team has fallen', JSON.stringify(lost))
    await page.evaluate(() => document.getElementById('rematch').click())
    await page.waitForFunction(() => window.__bastions.state === 'play' && window.team.fight)
    await begun()
    await page.evaluate(() => { window.team.fight.teams.theirs[0].body.hp *= 0.2; window.team.fight.left = 0.01 })
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    const late = await read()
    say('time up: the healthier side wins', late.t === 'Your team stands' && /^Time ran out/.test(late.b), late.b)
    await page.evaluate(() => document.getElementById('rematch').click())
    await page.waitForFunction(() => window.__bastions.state === 'play' && window.team.fight)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await page.waitForFunction(() => window.__bastions.state === 'menu')
    await page.waitForTimeout(300)
    const out = await page.evaluate(async () => {
      const { BRAIN } = await import('/src/game/brain.ts')
      const { RIVAL } = await import('/src/game/rival.ts')
      return { engage: BRAIN.engageRange, player: BRAIN.wPlayer, rival: RIVAL.hpK, fight: !!window.team.fight, size: window.team.doors.size, left: document.querySelectorAll('.ebtm-side,.ebtm-call,.ebtm-mid').length }
    })
    say('leaving it puts everything back', out.engage === 11 && out.player === 0.3 && out.rival === 1.2 && !out.fight && out.size === 1 && !out.left, JSON.stringify(out))
  }
  say('nothing failed on the page', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', PART, SIZE, e.message); process.exit(1) })

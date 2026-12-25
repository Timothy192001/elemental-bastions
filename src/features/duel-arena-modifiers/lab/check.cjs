// Arena modifiers in the running game (`npm run dev` first): PASS / FAIL for the setup's button and sheet, each modifier at
// work in a duel, the end screen's coins, and that nothing of it stays behind. The sim is stepped by hand.
// env: PORT (47321), MODE (duel | trial | trial2), SIZE (844x390 | 390x844 | 1280x800), ON (ids, comma; all four),
// QUALITY (low), OUT=<folder> (pictures), PART=setup (stops before the match)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, MODE = 'duel', SIZE = '844x390', ON = 'high-wind,molten-floor,frost-slick,heavy-gravity', QUALITY = 'low', OUT, PART } = process.env
const [width, height] = SIZE.split('x').map(Number)
const on = ON.split(',')
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${MODE} ${SIZE}`, what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = width < 1000
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 900, essence: 200 } }))
  }, QUALITY)
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${MODE}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.evaluate(async () => {
    window.plug = (await import('/src/features/duel-arena-modifiers/register.ts')).default
    window.MOVE = (await import('/src/game/move.ts')).MOVE
    window.STORM = (await import('/src/game/wind.ts')).STORM
    window.was = JSON.stringify(window.MOVE)
  })
  /** What sticks out, is too small for a thumb, is cut off or lies under something. */
  const wrong = (sel, thumb = true) => page.evaluate(([s, t]) => [...document.querySelectorAll(s)].map((b) => {
    b.scrollIntoView({ block: 'nearest' })
    const r = b.getBoundingClientRect()
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    const why = [r.x < 0 || r.right > innerWidth || r.y < 0 || r.bottom > innerHeight ? 'off the page' : '', t && (r.height < 43.5 || r.width < 43.5) ? 'small' : '', t && !b.contains(at) ? 'covered' : '',
      [b, ...b.querySelectorAll('b,span,i')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden') ? 'cut off' : ''].filter(Boolean)
    return why.length ? `${b.textContent.trim().slice(0, 20)}: ${why.join(', ')}` : ''
  }).filter(Boolean).join('; '), [sel, thumb])
  const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)

  await page.evaluate(() => window.__bastions.menuMode('conquest'))
  await page.waitForTimeout(300)
  say('no button in a mode that is no duel', await page.locator('.ebam-open:visible').count() === 0)
  await page.evaluate((m) => window.__bastions.menuMode(m), MODE)
  await page.waitForSelector('.ebam-open:visible')
  let w = await wrong('.ebq-actions button')
  say('the button beside Start', !w, w)
  await shot('setup')
  await press('.ebam-open')
  await page.waitForSelector('.ebam-sheet')
  w = await wrong('.ebam-sheet button')
  say('the sheet, all of it', !w && await page.evaluate(() => { const s = document.querySelector('.ebam-sheet'); return s.scrollHeight <= s.clientHeight + 1 }), w)
  for (const id of on) await press(`[data-mod="${id}"]`)
  say('chosen', await page.locator('.ebam-card[aria-checked=true]').count() === on.length)
  await shot('sheet')
  await page.keyboard.press('Escape')
  say('Escape closes the sheet, not the setup', await page.evaluate(() => !document.querySelector('.ebam-veil') && !document.querySelector('.ebq-setup').hidden && document.activeElement.className.includes('ebam-open')))
  w = await wrong('.ebq-actions button')
  const wide = await page.evaluate(() => { const p = document.querySelector('.ebq-setup'), a = document.querySelector('.ebq-actions'); return p.scrollWidth > p.clientWidth + 1 || a.getBoundingClientRect().right > p.closest('.panel').getBoundingClientRect().right - 4 })
  say('the button with a choice', !w && !wide, `${w}${wide ? ' the panel is too wide' : ''}`)
  await shot('chosen')
  if (PART === 'setup') return done()

  await press('.ebq-start')
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state), null, { polling: 200 })
  await page.evaluate(() => window.__bastions.duelSetup({ standoff: false }))
  await page.evaluate(() => window.__bastions.skipIntro())
  await page.waitForFunction(() => window.plug.run && window.__bastions.state === 'play' && document.getElementById('boot').hidden, null, { polling: 200 })
  const programs = () => page.evaluate(() => window.__bastions.programList().filter((p) => JSON.stringify(p).includes('arena-modifier')).length)
  say('the numbers of the feet are changed', await page.evaluate(() => JSON.stringify(window.MOVE) !== window.was) || !on.some((m) => m !== 'molten-floor'))
  // the sim and the modifiers step together from here; the game's own frames only draw
  await page.evaluate(() => {
    const { run } = window.plug
    const step = run.update.bind(run)
    let ok = true
    run.update = () => ok
    window.step = (s, hold) => {
      if (hold) window.__bastions.hold(hold)
      for (let t = 0; t < s; t += 1 / 30) { window.__bastions.advanceSim(1 / 60, 1 / 30); ok = step(1 / 30) }
    }
  })
  const d = () => page.evaluate(() => window.__bastions.duelInfo())
  await page.evaluate(() => window.step(3.2))
  say('the fight is on', (await d()).phase === 'fight')
  await page.evaluate(() => { window.__bastions.stillFoes(60, true); window.__bastions.duelHeal() })
  if (on.includes('high-wind')) {
    const blown = () => page.evaluate(() => window.plug.run.told.blown[0])
    await page.evaluate(() => { window.step(0.4, { forward: 0, strafe: 0 }); window.plug.run.told.blown = [0, 0]; window.step(1) })
    say('wind: planted feet hold', await blown() < 0.05, String(await blown()))
    await page.evaluate(() => window.step(1.2, { forward: 1 }))
    say('wind: it carries a runner', await blown() > 0.1, String(await blown()))
    await page.evaluate(() => window.step(0.6, { forward: 0 }))
  }
  if (on.includes('molten-floor')) {
    const got = await page.evaluate(() => {
      const { floor, told } = window.plug.run
      const put = (p, s, t) => { floor.quiet(); floor.wait = 99; Object.assign(p, { x: s.x, z: s.z, r: 2.2, t }) }
      const at = window.__bastions.duelInfo()
      window.__bastions.duelHeal()
      told.burns = [0, 0]
      put(floor.pools[0], at.player, 0)
      window.step(1.2)
      const warned = window.__bastions.duelInfo().player.hp
      window.step(1.6)
      const burnt = window.__bastions.duelInfo().player.hp
      const b = window.__bastions.duelInfo()
      put(floor.pools[1], b.foe, 1.5)
      window.step(1.2)
      const c = window.__bastions.duelInfo()
      return { start: at.player.hp, warned, burnt, foe: [b.foe.hp, c.foe.hp], burns: told.burns, alive: c.player.alive && c.foe.alive }
    })
    say('molten: the warning does no harm, the floor does, to both', got.burnt < got.warned && got.burnt > got.warned * 0.7 && got.foe[1] < got.foe[0] && got.foe[1] > got.foe[0] * 0.7 && got.alive, JSON.stringify(got))
    await page.evaluate(() => {
      const { floor } = window.plug.run
      const { player: p, foe: f } = window.__bastions.duelInfo()
      const dx = (f.x - p.x) / 2, dz = (f.z - p.z) / 2
      ;[[dx, dz, 2.3, 3], [dx * 1.6 + 5, dz + 1, 2, 1.1], [dx - 4.6, dz * 1.4 - 2, 1.9, 5.9]].forEach(([x, z, r, t], i) => Object.assign(floor.pools[i], { x: p.x + x, z: p.z + z, r, t }))
      floor.pools[3].t = floor.pools[4].t = -1
    })
  }
  await page.evaluate(() => window.step(0.1))
  await page.waitForTimeout(OUT ? 2500 : 600)
  const n = await programs()
  say('at most two materials', n <= 2, `${n} programs`)
  w = await wrong('.ebam-live', false)
  const over = await page.evaluate(() => {
    const q = document.querySelector('.ebam-live').getBoundingClientRect()
    return [...document.querySelectorAll('#hud *, #touch *, button')].filter((e) => e.getClientRects().length && !e.closest('.ebam-live') && !e.contains(document.querySelector('.ebam-live')) && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0 && (e.children.length === 0 || e.tagName === 'BUTTON') && (e.textContent.trim() || ['BUTTON', 'CANVAS', 'I'].includes(e.tagName))).filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.x < q.right - 0.5 && r.right > q.x + 0.5 && r.y < q.bottom - 0.5 && r.bottom > q.y + 0.5
    }).map((e) => `${e.id || e.className || e.tagName}`).join(', ')
  })
  say('the signs in the match cover nothing', !w && !over && await page.locator('.ebam-live svg').count() === on.length, `${w} ${over}`)
  await shot('match')

  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1') || '{"coins":0}').coins)
  const had = await coins()
  await page.evaluate(() => window.__bastions.forceEnd('win'))
  await page.evaluate(() => { window.plug.run.update = () => false })
  await page.waitForSelector('.ebam-paid')
  const line = await page.evaluate(() => document.querySelector('#ebpg-end .ebpg-foot p').textContent)
  const last = await page.evaluate(() => window.__bastions.progressionInfo().last.coins)
  const rounds = await page.evaluate(() => window.__bastions.snapshot().setup.duel.rounds)
  const k = on.reduce((s, id) => s + (id === 'molten-floor' ? 0.5 : 0.25), 1)
  const want = Math.round(5 * Math.ceil(rounds / 2) * k + last * (k - 1))
  say('the purse', await coins() === had + last + want && line.includes(`+${want} Arena`) && line.includes(String(await coins())), line)
  await page.waitForTimeout(300)
  w = await wrong('.ebam-paid', false)
  say('its line on the end screen', !w, w)
  await shot('end')
  say('nothing stays behind', await page.evaluate(() => !window.plug.run && JSON.stringify(window.MOVE) === window.was && window.STORM.value === 0 && !document.querySelector('.ebam-live')))
  // again without the setup in between, then out of the middle of it: that pays nothing
  await press('#rematch')
  await page.waitForFunction(() => window.plug.run && window.__bastions.state === 'play', null, { polling: 200 })
  say('a rematch has them too', await page.evaluate(() => JSON.stringify(window.MOVE) !== window.was || !window.plug.run.on.some((m) => m !== 'molten-floor')))
  const then = await coins()
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await page.waitForFunction(() => !window.plug.run, null, { polling: 200 })
  say('left: no purse, everything put back', await coins() === then && await page.evaluate(() => JSON.stringify(window.MOVE) === window.was && !document.querySelector('.ebam-live')))
  // a duel that does not come from the setup stays plain
  await page.evaluate(() => { window.plug.onModeChange({}, 'base') })
  await page.evaluate((m) => void window.__bastions.startMode('earth', { mode: m, duel: { foe: m === 'trial2' ? 'water' : 'fire', rounds: 1, standoff: false, dojo: null } }), MODE)
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state), null, { polling: 200 })
  await page.waitForTimeout(3000)
  say('a duel from elsewhere is left alone', await page.evaluate(() => !window.plug.run))
  await done()

  async function done() {
    say('no errors', !errors.length, errors.join(' | '))
    await browser.close()
    process.exit(bad ? 1 : 0)
  }
})().catch((e) => { console.error(e.message); process.exit(1) })

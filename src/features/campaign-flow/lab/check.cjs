// Campaign Flow in the running game (`npm run dev` first). PASS / FAIL: the Towers button on the planning map, the engines
// in the siege and its HUD, the summary, and the way back to the city, by itself and by hand.
// env: PORT (47321), FACTION (tide), PHONE=1 (844x390 touch; PORTRAIT=1 upright), OUT=<folder> (pictures), LOSE=1,
// BACK=auto / report (the button)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const size = phone ? (env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }) : { width: 1280, height: 800 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? (env.PORTRAIT ? '-upright' : '-phone') : ''}.jpg`), type: 'jpeg', quality: 82 })
  }
  await page.evaluate(async (f) => {
    window.st = (await import('/src/features/city-stations/register.ts')).default
    window.cf = (await import('/src/features/campaign-flow/register.ts')).default
    const { loadProfile, saveProfile } = await import('/src/bases/integration/stage2/profile.ts')
    const { newRoster, addTroops } = await import('/src/bases/army/roster/index.ts')
    let r = newRoster(24)
    for (const role of ['vanguard', 'ranged', 'shieldbearer', 'breacher']) r = addTroops(r, { role, tier: 2, count: 5 }).roster
    const p = loadProfile(Date.now())
    saveProfile({ ...p, rosters: { ...p.rosters, [f]: r } })
  }, faction)
  await page.waitForFunction(() => window.st.live && window.cf.live)
  const info = () => page.evaluate(() => { const i = window.cf.live.info(); return { ...i, engines: i.engines.map((e) => ({ id: e.id, role: e.role, state: e.state, wall: e.wall, felled: e.felled, mended: e.mended, gone: e.gone })) } })

  // ---- the plan ----
  await page.evaluate(() => window.st.live.open('planning'))
  await page.waitForSelector('.ebcf-towers:visible')
  await page.waitForTimeout(400)
  const label = () => page.textContent('.ebcf-towers')
  const first = await label()
  await page.click('.ebcf-towers')
  const second = await label()
  const map = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.ebap-head button, .ebap-go')].map((b) => b.getBoundingClientRect())
    return {
      fits: boxes.every((r) => r.x >= 0 && r.right <= innerWidth && r.height >= 43) && document.querySelector('.ebap-root').scrollWidth <= innerWidth,
      towers: [...document.querySelectorAll('.ebap-chip')].filter((c) => getComputedStyle(c.querySelector('span'), '::after').content === '"Tower"').map((c) => c.dataset.key),
    }
  })
  say('the Towers button counts', /^Towers 0\/[1-3]$/.test(first) && /^Towers 1\/[1-3]$/.test(second), `${first} to ${second}`)
  say('the map says which, and it all fits', map.fits && map.towers.length === 1, JSON.stringify(map))
  // the ram is for the gate: a plan down the middle, by the map's own buttons
  await page.click('[data-key="clear"]')
  for (let i = 0; i < 3 && !(await page.textContent('[data-key="target-center"]')).includes('Gate'); i++) await page.click('[data-key="target-center"]')
  for (const id of ['squad-1', 'squad-2', 'squad-3', 'squad-4', 'ram-1', 'catapult-1', 'catapult-2']) {
    if (!(await page.locator(`.ebap-chip[data-key="${id}"]`).count())) continue
    await page.click(`.ebap-chip[data-key="${id}"]`)
    await page.click('[data-key="lane-center"]')
  }
  await page.waitForTimeout(300)
  await shot('1-plan')
  await page.click('.ebap-go')

  // ---- the siege ----
  await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 300 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const run = (seconds) => page.evaluate((s) => { const b = window.__bastions; b.filmLook(true); for (let i = 0; i < s * 2; i++) b.advanceSim(0.5); b.filmLook(false) }, seconds)
  await run(12)
  await page.waitForTimeout(700)
  let i = await info()
  say('the engines are on the field', !!i.mission && i.engines.length > 0 && i.engines.some((e) => e.role === 'ram') && i.engines.some((e) => e.gone > 0), JSON.stringify(i))
  const hud = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.ebcf-engines li')]
    const hit = rows.filter((r) => {
      const a = r.getBoundingClientRect()
      return a.x < 0 || a.right > innerWidth || a.bottom > innerHeight || [...document.querySelectorAll('#touch button, .ebsg-map, .ebsg-status, .ebsg-order, .ebsg-card')].filter((e) => e.getClientRects().length).some((e) => {
        const q = e.getBoundingClientRect()
        return q.x < a.right && q.right > a.x && q.y < a.bottom && q.bottom > a.y
      })
    })
    return { rows: rows.map((r) => `${r.textContent}${r.getClientRects().length ? '' : ' (hidden)'}`), hit: hit.length }
  })
  say('the HUD tells of each, over nothing else', hud.rows.length === i.engines.length && !hud.hit, JSON.stringify(hud))
  await shot('2-siege')
  await run(45)
  await page.waitForTimeout(600)
  i = await info()
  say('they do their work', i.engines.some((e) => e.wall > 0 || e.felled || e.mended), JSON.stringify(i.engines))
  await shot('3-siege-later')

  // ---- the end ----
  await page.evaluate((lose) => window.__bastions.siegeMatch().end(lose ? 'defender' : 'attacker', lose ? 'troops-lost' : 'core-destroyed'), !!env.LOSE)
  await page.waitForSelector('.ebcf-root', { timeout: 60000 })
  await page.waitForTimeout(500)
  const b = await page.evaluate(() => {
    const card = document.querySelector('.ebcf-card').getBoundingClientRect()
    const go = document.querySelector('.ebcf-home')
    const r = go.getBoundingClientRect()
    return { text: document.querySelector('.ebcf-card').innerText.replace(/\n+/g, ' | '), fits: card.y >= 0 && card.bottom <= innerHeight && card.x >= 0 && card.right <= innerWidth, top: go.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), focus: document.activeElement === go }
  })
  say('the summary is up, and fits', b.fits && b.top && b.focus && (env.LOSE || /gold/.test(b.text)), JSON.stringify(b))
  await shot('4-summary')
  if (env.BACK === 'report') {
    await page.click('.ebcf-acts button:last-child')
    await page.waitForTimeout(300)
    say('the full report lies underneath', await page.evaluate(() => !document.querySelector('.ebcf-root') && !document.getElementById('end').hidden && document.getElementById('rechoose').textContent === 'Back to your city'))
    await shot('5-report')
    await page.click('#rechoose')
  } else if (env.BACK === 'auto') {
    // (a software renderer has a frame a second or less, and a frame counts as a tenth of one at most: the clock is run here)
    await page.evaluate(() => { for (let i = 0; i < 100; i++) window.cf.live.update(0.1) })
    say('it waits', await page.evaluate(() => !!document.querySelector('.ebcf-root') && !!window.__bastions.siegeMatch()))
    await page.evaluate(() => { for (let i = 0; i < 30; i++) window.cf.live.update(0.1) })
  } else await page.click('.ebcf-home')
  await page.waitForFunction(() => { const c = window.__bastions.cityInfo(); return c && (c.ready || c.failed) }, null, { polling: 200, timeout: 60000 })
  await page.waitForTimeout(500)
  const home = await page.evaluate(() => ({ faction: window.__bastions.cityInfo().faction, banner: !!document.querySelector('.ebcf-root'), siege: !!window.__bastions.siegeMatch(), left: document.querySelectorAll('.ebcf-engines').length }))
  say('home, in the walkable city', home.faction === faction && !home.banner && !home.siege && !home.left, JSON.stringify(home))
  await shot('6-city')
  const z0 = await page.evaluate(() => { window.__bastions.cityWarp(0, 17, Math.PI); return window.__bastions.cityInfo().at.z })
  await page.keyboard.down('w')
  await page.waitForTimeout(1500)
  await page.keyboard.up('w')
  say('the hero walks', Math.abs(await page.evaluate(() => window.__bastions.cityInfo().at.z) - z0) > 0.5)

  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

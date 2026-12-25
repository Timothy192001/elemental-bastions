// Campaign progression in the running game (`npm run dev` first). PASS / FAIL: a duel and sieges won by hook raise the rank,
// the base and the campaign map; the note and the map's line lie over nothing; a reload has it all; New game starts anew.
// env: PORT (47321), SIZE (844x390), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const KEY = 'eb_campaign_rank_v1'

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && /campaign/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((key) => {
    if (localStorage.getItem(key)) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 900, essence: 200 } }))
    // two wins short of rank 3
    localStorage.setItem(key, JSON.stringify({ version: 1, rank: 2, wins: { duel: 4, attack: 1, defend: 0 }, beaten: { stone: 1 } }))
  }, KEY)
  const open = async () => {
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(async () => {
      window.cp = (await import('/src/features/campaign-progression-flow/register.ts')).default
      window.st = (await import('/src/features/city-stations/register.ts')).default
    })
    await page.waitForFunction(() => window.cp.live && window.st.live)
  }
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${n}-${width}x${height}.jpg`, type: 'jpeg', quality: 80 })
  }
  const base = () => page.evaluate((key) => {
    const { levels } = window.__bastions.baseInfo().profile
    return { citadel: levels['citadel-vault'], training: levels['training-ground'], save: JSON.parse(localStorage.getItem(key)) }
  }, KEY)
  // (a software renderer draws a frame a second or less: the note's own clock is run here)
  const note = () => page.evaluate(() => {
    for (let i = 0; i < 20; i++) window.cp.live.note.update(0.1, true)
    const e = document.querySelector('.ebcg-note')
    const r = e.getBoundingClientRect()
    const over = [...document.querySelectorAll('button,h1,h2,h3,p,dt,dd,li')].filter((o) => {
      if (o === e || !o.textContent.trim() || !o.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
      const q = o.getBoundingClientRect()
      return q.width > 0 && q.x < r.right && q.right > r.x && q.y < r.bottom && q.bottom > r.y
    }).map((o) => o.textContent.trim().slice(0, 40))
    return { on: e.classList.contains('on'), text: e.innerText.replace(/\n+/g, ' | '), over, inside: r.x >= 0 && r.right <= innerWidth && r.y >= 0 && r.bottom <= innerHeight }
  })

  await open()
  let b = await base()
  say('rank 2 raises a base that was behind it', b.citadel === 2 && b.training === 2, JSON.stringify(b))

  // ---- a duel ----
  await page.evaluate(() => void window.__bastions.startMode('water', { mode: 'duel', difficulty: 'recruit', weather: 'clear', duel: { foe: 'fire', rounds: 1, standoff: false, dojo: null } }))
  await page.waitForFunction(() => document.body.dataset.state === 'play' || document.body.dataset.state === 'intro', null, { polling: 300 })
  await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.forceEnd('win') })
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).wins.duel === 5, KEY, { polling: 300 })
  b = await base()
  say('a duel won over Flame is entered once', b.save.beaten.flame === 1 && b.save.rank === 2, JSON.stringify(b.save))
  await page.waitForTimeout(1500)
  const n1 = await note()
  await shot('1-duel-end')
  say('the end screen has the note where it is free, or it waits', !n1.on || (n1.inside && !n1.over.length), JSON.stringify(n1))
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await page.waitForFunction(() => document.body.dataset.state === 'menu', null, { polling: 200 })

  // ---- an attack ----
  await page.evaluate(() => void window.__bastions.startSiege('attacker', 'tide', 'stone'))
  await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 300 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await page.evaluate(() => window.__bastions.siegeMatch().end('attacker', 'core-destroyed'))
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).wins.attack === 2, KEY, { polling: 300 })
  b = await base()
  say('an attack won brings rank 3: tier 2, 40 soldiers', b.save.rank === 3 && b.citadel === 4 && b.training === 3, JSON.stringify(b))
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await page.waitForFunction(() => document.body.dataset.state === 'menu', null, { polling: 200 })
  await page.waitForTimeout(800)
  const n2 = await note()
  await shot('2-menu-note')
  say('the menu tells of the rank, over nothing', n2.on && /Stronghold/.test(n2.text) && n2.inside && !n2.over.length, JSON.stringify(n2))

  // ---- the campaign map, after a reload ----
  await open()
  b = await base()
  say('a reload has it all', b.save.rank === 3 && b.citadel === 4, JSON.stringify(b.save))
  await page.evaluate(() => void window.__bastions.openCity('tide'))
  await page.waitForFunction(() => { const c = window.__bastions.cityInfo(); return c && (c.ready || c.failed) }, null, { polling: 300 })
  await page.evaluate(() => window.st.live.open('campaign'))
  await page.waitForSelector('.ebsc-root:not([hidden]) .ebcg-line')
  await page.click('[data-mission="gale-citadel"]')
  await page.waitForTimeout(400)
  await shot('3-map')
  const map = await page.evaluate(() => {
    const line = document.querySelector('.ebcg-line').getBoundingClientRect()
    const go = document.querySelector('.ebsc-go').getBoundingClientRect()
    const nodes = [...document.querySelectorAll('.ebsc-node')].map((e) => e.getBoundingClientRect())
    const hit = nodes.some((a, i) => nodes.some((q, j) => j > i && a.x < q.right && a.right > q.x && a.y < q.bottom && a.bottom > q.y))
    return {
      text: document.querySelector('.ebcg-line').innerText, why: document.querySelector('.ebsc-why').textContent,
      fits: line.x >= 0 && line.right <= innerWidth && go.bottom <= innerHeight && document.querySelector('.ebsc-root').scrollWidth <= innerWidth, hit,
    }
  })
  say('the campaign map has the line and asks for 6 stars', /Rank 3 of 5/.test(map.text) && /win 6 more stars/.test(map.why), JSON.stringify(map))
  say('the map still fits', map.fits && !map.hit)

  // ---- New game ----
  await page.evaluate(() => { localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ cosmetics: {} })); window.cp.onModeChange(null, 'city') })
  b = await base()
  say('New game begins the campaign anew', b.save.rank === 1 && b.citadel === 1, JSON.stringify(b.save))
  say('no button of its own', await page.evaluate(() => !document.querySelector('button[class*="ebcg-"]')))
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

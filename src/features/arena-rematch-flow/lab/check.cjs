// Rematch and Change mode in the built game (`npm run build` first): PASS / FAIL, one part a run (they can run side by side).
// env: PART: 1v1 | 2v2 | 3v3 | menu (a duel from the main menu) | city (set out on foot), SIZE (844x390), FACTION (flame), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIZE = '844x390', FACTION = 'flame', PART = '1v1', OUT, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const touch = Math.min(width, height) < 700
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', PART, SIZE, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, FACTION)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true)))
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${PART}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 85 })
  }
  const playing = () => page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 100 })
  const match = () => page.evaluate(() => {
    const { setup } = window.__bastions.snapshot()
    const { config, foe } = window.__bastions.baseInfo().fight.what
    return JSON.stringify([setup.duel, setup.difficulty, config.mode, foe, document.querySelectorAll('.ebtm-bar').length])
  })
  const enter = async (i) => {
    await page.evaluate((i) => document.querySelectorAll('.ebag-root:not([hidden]) .ebag-door')[i].click(), i)
    await press('.ebag-enter')
    await playing()
    await page.evaluate(() => window.__bastions.skipIntro())
    await page.waitForFunction(() => window.__bastions.state === 'play')
    await page.waitForTimeout(500)
  }
  // A real end where the size has one: a duel's card only comes for rounds that were fought out. The button is pressed at
  // once as it comes up, which must do nothing.
  const finish = async (early) => {
    await page.evaluate((early) => {
      if (early) {
        const o = new MutationObserver(() => {
          const b = document.querySelector('#end .ebrm-change')
          if (!b) return
          o.disconnect()
          b.click()
          window.early = window.__bastions.state
        })
        o.observe(document.getElementById('end'), { childList: true, subtree: true })
      }
      const h = window.__bastions
      for (let i = 0; i < 600 && h.duelInfo().status === 'play' && !document.querySelector('.ebtm-bar'); i++) {
        if (h.duelInfo().phase === 'fight') h.labStrike(h.duelInfo().foe.id, null, false, 9999)
        h.advanceSim(0.1)
      }
      if (document.querySelector('.ebtm-bar')) h.forceEnd('win')
    }, early)
    await page.waitForFunction(() => window.__bastions.state === 'ended' && document.querySelector('#end .ebrm-change'), null, { polling: 100 })
    await page.waitForTimeout(1200)
  }
  // every button of the row the player sees: at least 44 px, on the page, over no other, its words inside it
  const row = (q) => page.evaluate((q) => {
    const all = [...document.querySelectorAll(`${q} button`)].filter((b) => b.getClientRects().length)
    const out = []
    for (const b of all) {
      const r = b.getBoundingClientRect()
      if (r.width < 43.5 || r.height < 43.5) out.push(`small ${b.textContent} ${r.width}x${r.height}`)
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(`off the page ${b.textContent}`)
      if (b.scrollWidth > b.clientWidth + 1) out.push(`text runs out ${b.textContent}`)
      const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
      if (at !== b) out.push(`${b.textContent} is under ${at?.className || at?.id}`)
      for (const o of all) { const p = o.getBoundingClientRect(); if (o !== b && r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`${b.textContent} on ${o.textContent}`) }
    }
    return { names: all.map((b) => b.textContent).join('|'), out: out.join('; ') }
  }, q)
  const gone = () => page.evaluate(() => !document.querySelector('.ebrm-change'))
  const doors = (i) => page.evaluate((i) => {
    const g = document.querySelector('.ebag-root:not([hidden])')
    return !!g && [...g.querySelectorAll('.ebag-door')].findIndex((d) => d.getAttribute('aria-checked') === 'true') === i
  }, i)

  const i = ['1v1', '2v2', '3v3'].indexOf(PART)
  if (i >= 0) {
    await page.evaluate(() => void window.__bastions.openBase('arena'))
    await enter(i)
    const was = await match()
    say(`nothing of it in the match`, await gone())
    await finish(true)
    say(`a press in the first moment does nothing`, await page.evaluate(() => window.early === 'ended' && window.__bastions.state === 'ended'))
    const card = await page.evaluate(() => !!document.querySelector('.ebdw'))
    let r
    if (i === 0) say('the duel card is up', card)
    if (card) {
      r = await row('.ebdw-row')
      say(`the card has both, all in reach`, r.names === 'Rematch|Change mode|Return to Base|Full record' && !r.out, JSON.stringify(r))
      await shot(`card`)
      await press('.ebdw-more')
    }
    r = await row('#end .row')
    say(`the end screen has both, all in reach`, r.names === 'Rematch|Change mode|Back to base' && !r.out, JSON.stringify(r))
    await shot(`end`)
    const t = Date.now()
    await press('#rematch')
    await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 50 })
    const took = Date.now() - t
    await page.waitForTimeout(500)
    say(`Rematch is the same match (${took} ms), with no loading screen`, (await match()) === was && await page.evaluate(() => window.__bastions.loadInfo().log.at(-1).stages.rematch === 1), `${was} ${await match()}`)
    say(`and the buttons are gone, the old name back`, await gone() && await page.evaluate(() => document.getElementById('rematch').textContent === 'Instant Rematch'))
    await finish(false)
    await press((await page.$('.ebdw')) ? '.ebdw .ebrm-change' : '#end .ebrm-change')
    await page.waitForTimeout(300)
    say(`Change mode stands at the Arena doors, that door picked`, await doors(i) && await gone())
    await shot(`doors`)
  }

  if (PART === 'menu') {
    // a duel from the main menu keeps its own buttons
    await page.evaluate(() => void window.__bastions.startMode('fire', { mode: 'duel', duel: { foe: 'water', rounds: 3, standoff: true, dojo: null } }))
    await playing()
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.forceEnd('win') })
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    await page.waitForTimeout(800)
    say('a duel from the menu is left alone', await gone())
    await page.evaluate(() => document.getElementById('rechoose').click())
  }

  if (PART === 'city') {
    const ready = () => page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
    await page.evaluate(() => void window.__bastions.openCity())
    await ready()
    await page.evaluate(() => void window.__bastions.openBase('arena'))
    await enter(1)
    await finish(false)
    await press('#end .ebrm-change')
    await page.waitForFunction(() => document.querySelector('.ebag-root:not([hidden])'), null, { polling: 200 })
    say('from the city: the doors, over the city', await doors(1) && await page.evaluate(() => !!window.__bastions.cityInfo()?.ready))
    await shot('city-doors')
    await press('.ebag-back:not(.eblt-toggle)')
    await page.waitForTimeout(500)
    say('and Back leaves the player in the city', await page.evaluate(() => !document.querySelector('.ebag-root:not([hidden])') && !!window.__bastions.cityInfo()))
  }
  say('nothing failed on the page', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', PART, SIZE, e.message); process.exit(1) })

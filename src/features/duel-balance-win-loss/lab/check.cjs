// The card at the end of a duel in the built game (npm run build first): PASS / FAIL and pictures.
// env: SIZE=844x390 | 390x844 | 1280x800, SIDE (tide), FOE (stone), MODE (duel; trial, trial2), OUT=<folder>, ROOT (dist)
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
const EL = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const mode = env.MODE || 'duel'
const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const phone = Math.min(width, height) < 500
const [me, foe] = [env.SIDE || 'tide', env.FOE || 'stone']
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height} ${mode}: ${what}`, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(280000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 300 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${mode}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  const frames = (n = 4) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const start = () => page.evaluate(([e, f, m, map]) => { const h = window.__bastions; h.freezeSim(false); return h.startMode(e, { mode: m, map, difficulty: 'samurai', duel: { foe: f, rounds: 3, standoff: false, dojo: null } }) }, [EL[me], EL[foe], mode, map])
  const ready = async () => {
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && !i.launching && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' }, null, { polling: 100 })
    await page.evaluate(() => { const h = window.__bastions; h.freezeSim(true); for (let i = 0; i < 60 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.1) })
    await frames()
  }
  /** plays the match to its end screen: `mine`: whose rounds they are */
  const finish = async (mine) => {
    for (let r = 0; r < 3; r++) {
      await page.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 90 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.1) })
      await frames(3)
      const state = await page.evaluate((mine) => {
        const h = window.__bastions
        for (let i = 0; i < 40 && h.duelInfo().phase === 'fight'; i++) {
          if (mine) { h.setHealth(1); h.labStrike(h.duelInfo().foe.id, null, false, 45) } else { h.healFoes(); h.hurtPlayer(45, 0) }
          h.advanceSim(0.6)
        }
        return h.duelInfo().status
      }, mine)
      await frames(3)
      if (state !== 'play') break
    }
    await page.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 40 && h.duelInfo().phase !== 'done'; i++) h.advanceSim(0.1); h.freezeSim(false) })
    await page.waitForSelector('.ebdw', { state: 'visible' })
    await page.waitForTimeout(700)
  }
  /** the card and its buttons: on the picture, big enough, clear of each other, nothing over them */
  const boxes = () => page.evaluate(() => {
    const out = []
    const all = [...document.querySelectorAll('.ebdw button, .ebdw h2, .ebdw dl div, .ebdw-line, .ebdw-tip, .ebdw-rounds, .ebdw-pay')].map((e) => [e, e.getBoundingClientRect()])
    for (const [e, r] of all) {
      const n = e.textContent.slice(0, 24)
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${n} sticks out`)
      if (e.tagName === 'BUTTON') {
        if (r.height < 44) out.push(`${n} is ${Math.round(r.height)} px high`)
        if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== e) out.push(`${n} is covered`)
      }
      for (const [o, q] of all) if (o !== e && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push(`${n} lies on ${o.textContent.slice(0, 24)}`)
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) out.push(`${n} is cut off`)
    }
    return out
  })
  const text = () => page.evaluate(() => document.querySelector('.ebdw')?.innerText.replace(/\n+/g, ' | ') ?? '')

  say('nothing of it in the menu', await page.evaluate(() => !document.querySelector('.ebdw') && !document.querySelector('.ebdw-sign.on')))
  void start()
  await ready()
  say('no button is added to the fight', await page.evaluate(() => !document.querySelector('[class^=ebdw] button, button[class^=ebdw]')))
  // staggered: OPEN over the foe, clear of the HUD
  await page.evaluate(() => { const h = window.__bastions; const d = h.duelInfo(); h.warpFoe(d.player.x + 3, d.player.z); h.stillFoes(1.2, true) })
  await frames(4)
  const sign = await page.evaluate(() => {
    const e = document.querySelector('.ebdw-sign.on')
    if (!e) return null
    const r = e.getBoundingClientRect()
    const over = [...document.querySelectorAll('button, #ebd-hud *, .ebm-minimap, .ebe-stam')].filter((o) => { const c = getComputedStyle(o); const q = o.getBoundingClientRect(); return o.checkVisibility() && c.opacity !== '0' && q.width > 2 && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top }).map((o) => o.id || o.className)
    return { text: e.textContent, over, touch: getComputedStyle(e).pointerEvents }
  })
  say('a staggered foe is marked OPEN, clear of every control', sign?.text === 'OPEN' && !sign.over.length && sign.touch === 'none', JSON.stringify(sign))
  await shot('open')
  await page.evaluate(() => { const h = window.__bastions; h.stillFoes(0); h.advanceSim(0.1) })
  await frames(3)
  say('and no longer', await page.evaluate(() => !document.querySelector('.ebdw-sign.on')?.textContent.includes('OPEN')))

  await finish(true)
  say('two rounds won: Victory', /^Victory.*rounds two to none.*Round 1 won.*Round 2 won/.test(await text()), await text())
  let b = await boxes()
  say('everything on the card fits', !b.length, b.join('; '))
  say('the old end screen is not seen through it', await page.evaluate(() => { const e = document.getElementById('end'); return !e.hidden && getComputedStyle(e).visibility === 'hidden' }))
  await shot('victory')
  await page.click('.ebdw [data-do=again]')
  await page.waitForFunction(() => !document.querySelector('.ebdw') && ['intro', 'play'].includes(window.__bastions.state), null, { polling: 100 })
  await ready()
  const d = await page.evaluate(() => window.__bastions.duelInfo())
  say('Rematch: a new match, from nothing', d.round === 1 && !d.wins[0] && !d.wins[1] && d.foe.hp === d.foe.maxHp && Math.abs(Math.hypot(d.foe.x - d.player.x, d.foe.z - d.player.z)) > 4, JSON.stringify(d.wins))

  await finish(false)
  say('two rounds lost: Defeat', /^Defeat.*rounds none to two.*Round 1 lost.*Round 2 lost/.test(await text()), await text())
  b = await boxes()
  say('everything on the card fits', !b.length, b.join('; '))
  await shot('defeat')
  await page.keyboard.press('Escape')
  await frames(3)
  say('Full record: the game\'s own end screen, whole', await page.evaluate(() => !document.querySelector('.ebdw') && getComputedStyle(document.getElementById('end')).visibility === 'visible'))
  await page.waitForTimeout(500)
  say('and the card does not come back over it', await page.evaluate(() => !document.querySelector('.ebdw')))
  await page.evaluate(() => document.getElementById('rematch').click())
  await page.waitForFunction(() => window.__bastions.state !== 'ended', null, { polling: 100 })
  await ready()
  await finish(true)
  await page.click('.ebdw [data-do=base]')
  await page.waitForSelector('.ebct-root', { state: 'attached' })
  await frames(4)
  say('Return to Base: the walkable base', await page.evaluate(() => !document.querySelector('.ebdw') && !document.body.classList.contains('ebdw-on') && window.__bastions.state === 'menu'))
  await shot('base')
  say('no errors', !errors.length, errors.join(' / '))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} FAILED` : 'all PASS')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

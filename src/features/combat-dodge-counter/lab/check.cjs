// The timed dodge in the built game (npm run build first): PASS / FAIL and pictures.
// env: MODE duel | siege, N 1 | 2 | 3 (a duel's size), SIDE earth | water | fire | air, VIEW=WxH, OUT=<folder>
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
const mode = env.MODE || 'duel'
const n = Number(env.N || 1)
const side = env.SIDE || 'water'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', mode, mode === 'duel' ? `${n}v${n}` : '', side, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('dodge-counter')) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', autoBlock: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const setup = { mode: 'duel', map: 'ruined-plain', teams: 'ffa', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: side === 'water' ? 'earth' : 'water', rounds: 5, standoff: false, dojo: null } }
  if (mode === 'siege') await page.evaluate((el) => void window.__bastions.startSiege('attacker', { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[el], el === 'water' ? 'stone' : 'tide'), side)
  else if (n === 1) await page.evaluate(([el, s]) => void window.__bastions.startMode(el, s), [side, setup])
  else {
    await page.evaluate(() => window.__bastions.menuMode('duel'))
    await page.evaluate(() => document.querySelector('.ebq-start').click())
    await page.evaluate((n) => document.querySelector(`.ebtm-card[data-size="${n}"]`).click(), n)
  }
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(async () => {
    const H = window.__bastions
    H.siegeSkip?.()
    for (let i = 0; i < 200; i++) {
      const d = H.duelInfo()
      if (H.snapshot().state === 'play' && !H.flow().countdown && (!d.active || d.phase === 'fight')) break
      H.skipIntro()
      await new Promise((r) => setTimeout(r, 100))
    }
    H.freezeSim(true)
  })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').map((b) => b.id || b.className.split(' ').slice(0, 2).join('.')))
  const before = await buttons()

  /** Dodges `late` seconds after a blow has been begun (a siege's soldiers strike at once: there, that long before it), then
   *  goes on for `after` seconds. What the chime counted, and what the player lost (a burn from before may
   *  still nibble: less than 1 is no blow). */
  const dodge = (late, after = 0.5) => page.evaluate(async ([mode, late, after]) => {
    const H = window.__bastions
    const step = (s) => { for (let t = 0; t < s - 1e-6; t += 1 / 60) H.advanceSim(1 / 60 - 1e-6, 1 / 60) }
    const chimes = () => H.mixInfo().sounds.chime ?? 0
    H.healFoes?.()
    H.setHealth(1)
    step(1.5)
    H.setHealth(1)
    let swung = true
    if (mode === 'siege') {
      const c = chimes()
      H.trial2Press('dodge')
      step(late)
      const p = H.snapshot().player
      const hp = p.hp
      H.siegeMatch().onHero(12, p.x + 1, p.z, 2)
      step(after)
      return { swung, rang: chimes() - c, hurt: hp - H.snapshot().player.hp }
    }
    // stand in front of the nearest foe until they strike
    let c = 0
    let hp = 0
    swung = false
    for (let i = 0; i < 1500 && !swung; i++) {
      const p = H.snapshot().player
      const f = H.nearestFoe()
      if (i % 20 === 0 && f && Math.hypot(f.x - p.x, f.z - p.z) > 2.2) H.warpFoe(p.x + Math.sin(p.yaw) * 1.8, p.z + Math.cos(p.yaw) * 1.8)
      H.setHealth(1)
      const was = H.botSkill().swings
      step(1 / 60)
      swung = H.botSkill().swings > was
      if (i % 200 === 0) await new Promise((r) => setTimeout(r))
    }
    c = chimes()
    step(late)
    hp = H.snapshot().player.hp
    H.trial2Press('dodge')
    step(after)
    return { swung, rang: chimes() - c, hurt: hp - H.snapshot().player.hp }
  }, [mode, late, after])
  /** What one blow of the hand takes off a foe who stands still. */
  const punch = () => page.evaluate(() => {
    const H = window.__bastions
    const step = (s) => { for (let t = 0; t < s - 1e-6; t += 1 / 60) H.advanceSim(1 / 60 - 1e-6, 1 / 60) }
    const p = H.snapshot().player
    H.healFoes?.()
    H.stillFoes(3)
    H.warpFoe(p.x + Math.sin(p.yaw) * 1.4, p.z + Math.cos(p.yaw) * 1.4)
    const me = H.duelInfo().player.id
    H.combatLog(true)
    H.hold({ attack: true })
    step(0.05)
    H.hold({})
    step(0.4)
    // (the player's own only: in a team fight an ally may strike the same foe)
    return H.combatLog().filter((e) => e.kind === 'hit' && e.dmg && e.by === me).reduce((sum, e) => sum + e.dmg, 0)
  })
  await page.evaluate(() => window.__bastions.advanceSim(1, 1 / 60))
  const plain = mode === 'duel' ? await punch() : 0
  await page.evaluate(() => { window.__bastions.stillFoes(0); window.__bastions.advanceSim(2, 1 / 60) })
  // (with allies about, half the blows that begin are not for the player: more tries)
  const tries = []
  for (let i = 0; i < (n > 1 ? 24 : 8); i++) {
    const r = await dodge(mode === 'siege' ? 0.12 : [0.05, 0.15, 0.25, 0.35][i % 4], 0.32)
    tries.push(r)
    if (r.rang) break
  }
  say('a blow slipped just in time rings', tries.at(-1).rang === 1 && tries.at(-1).hurt < 1, JSON.stringify(tries))
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    for (const i of [0, 1, 2]) {
      await page.evaluate(() => {
        const H = window.__bastions
        const p = H.snapshot().player
        const y = Number(H.groundHere?.(p.x, p.z)) || 0
        H.pinCamera([p.x + 3.2, y + 2.6, p.z + 3.2], [p.x, y + 0.7, p.z])
      })
      await page.waitForTimeout(700)
      await page.screenshot({ path: path.join(env.OUT, `${mode}${n}-${side}-${i}.jpg`), type: 'jpeg', quality: 88 })
      await page.evaluate(() => window.__bastions.advanceSim(0.4, 1 / 60))
    }
    await page.evaluate(() => window.__bastions.pinCamera(null))
  }
  if (mode === 'duel' && tries.at(-1).rang) {
    let r = tries.at(-1)
    for (let i = 0; env.OUT && i < 8 && (i === 0 || !r.rang); i++) r = await dodge([0.15, 0.25, 0.35][i % 3], 0.32)
    // (the frame loop draws the count of blows, and the count takes the counter)
    const strong = await punch()
    say('the blow after it hits harder', r.rang === 1 && strong > plain * 1.3 && strong < plain * 1.7, `${plain.toFixed(1)} -> ${strong.toFixed(1)}`)
  }
  if (mode === 'siege') {
    await page.evaluate(() => window.__bastions.advanceSim(2, 1 / 60))
    const early = await dodge(0.4)
    say('pressed long before it: slipped, but no counter', !early.rang && early.hurt < 1, JSON.stringify(early))
  }
  const more = (await buttons()).filter((b) => !before.includes(b))
  // (the game's own Challenge and Break Free come and go)
  say('no button more', more.every((b) => b === 'ebb-challenge' || b === 'ebe-free'), more.join())
  say('no errors', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

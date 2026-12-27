// Elemental Bases Stage 2 in the built game (npm run build first). PASS / FAIL: the base screen from the main menu, one
// purse, upgrades, skills, looks, the queue and its AI base, an Arena match and a siege with what they pay, and that it
// is all there after a reload.  env: ROOT (dist), PHONE=1 (844x390 touch), OUT=<folder> (pictures), ONLY=screens|fights
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const size = phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
  })
  const ready = () => page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  // a player some way in: a hero with points to spend, a purse, an army on its way
  await page.evaluate(() => {
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({
      version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {}, mastery: { level: 9, xp: 120, insight: 0, spent: 0 },
      rosters: { flame: { capacity: 30, troops: { vanguard: { 1: 4 }, shieldbearer: { 1: 3 }, ranged: { 1: 3 } }, fallen: {} } }, rating: { rating: 460, lossStreak: 0 }, at: Date.now(),
    }))
    localStorage.setItem('eb_shop_v1', JSON.stringify({ shards: 24 }))
  })
  await page.reload()
  await ready()
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 82 }) } }
  const info = () => page.evaluate(() => window.__bastions.baseInfo())
  const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  const tab = (name) => page.evaluate((n) => [...document.querySelectorAll('.ebst-tabs button')].find((b) => b.textContent === n).click(), name)
  const said = () => page.evaluate(() => document.querySelector('.ebst-say').textContent)
  /** (the walk-up takes no Skip in its first second) */
  const walkedUp = () => page.waitForFunction(() => { window.__bastions.siegeSkip(); return window.__bastions.snapshot().state === 'play' }, null, { polling: 100 })
  const queued = () => page.evaluate(() => window.__bastions.stage4Info().queue !== 'closed')
  const phase = () => page.evaluate(() => document.body.dataset.state)
  /** nothing sticks out sideways, no button is under 44 px, none lies over another */
  const fits = () => page.evaluate(() => {
    const root = document.querySelector('.ebst-root')
    const out = []
    if (root.scrollWidth > innerWidth || root.querySelector('.ebst-main').scrollWidth > root.querySelector('.ebst-main').clientWidth) out.push('wide')
    const all = [...root.querySelectorAll('button')].filter((b) => b.getClientRects().length)
    for (const b of all) { const r = b.getBoundingClientRect(); if (r.height < 43.5) out.push(`${b.textContent.slice(0, 20)} ${r.height}`) }
    for (const b of root.querySelectorAll('.ebst-top button')) { const r = b.getBoundingClientRect(); if (b !== document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) out.push(`covered: ${b.textContent}`) }
    return out.join('; ')
  })
  const started = () => page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const PLACES = { army: '.ebtr-root', blacksmith: '.ebbs-root', arena: '.ebag-root', 'war-gate': '.ebwg-root' }

  await click('[data-act="modes"]')
  await shot('menu')
  await click('.ebhub-foot [data-do="base"]')
  let i = await info()
  say('"Your Base" opens from the main menu', i.open && i.tab === 'grounds')

  if (env.ONLY !== 'fights') {
    say('the bar shows the purse, trophies, hero and army', await page.evaluate(() => { const t = document.querySelector('.ebst-root .ebph-root').textContent; return ['420', '80', '24', '460', '10'].every((x) => t.includes(x)) }), await page.evaluate(() => document.querySelector('.ebph-root').textContent))
    for (const name of ['Grounds', 'Upgrades', 'Skills', 'Gear', 'Looks']) {
      await tab(name)
      const wrong = await fits()
      say(`${name} fits`, !wrong, wrong)
      await shot(name.toLowerCase())
    }
    await tab('Grounds')
    for (const [id, root] of Object.entries(PLACES)) {
      await click(`[data-act="enter:${id}"]`)
      say(`${id} opens over the base`, (await info()).building === id && await page.evaluate((r) => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest(r), root))
      await shot(id)
      await page.keyboard.press('Escape')
      i = await info()
      say(`${id}: Escape goes back to the base`, i.building === null && i.open)
    }
    await tab('Upgrades')
    await click('[data-act="upgrade:citadel-vault"]')
    i = await info()
    say('an upgrade is paid for', i.profile.levels['citadel-vault'] === 2 && i.profile.wallet.gold === 300, JSON.stringify(i.profile.wallet))
    await tab('Skills')
    await click('[data-act="learn:flame-hero-1"]')
    await click('[data-act="learn:flame-squad-1"]')
    await click('[data-act="learn:flame-base-1"]')
    i = await info()
    say('a move, a formation and a perk are learned', i.profile.skills.flame.length === 3 && i.profile.mastery.spent === 3)
    await tab('Looks')
    await click('[data-act="buy:eb-flame-lantern"]')
    i = await info()
    say('a look costs Shards and no gold', i.shards === 10 && i.profile.wallet.gold === 300 && i.profile.cosmetics.worn.flame.outfit === 'eb-flame-lantern', JSON.stringify([i.shards, i.profile.cosmetics]))
    say('the menu wallet has the same Shards', (await page.evaluate(() => document.querySelector('[data-shards]').textContent)) === '10')
    await page.keyboard.press('Escape')
    say('Escape leaves for the menu', !(await info()).open)
    const before = (await info()).profile
    await page.reload()
    await ready()
    const after = (await info()).profile
    say('all of it is there after a reload', JSON.stringify([before.wallet.gold, before.levels, before.skills, before.cosmetics]) === JSON.stringify([after.wallet.gold, after.levels, after.skills, after.cosmetics]))
  } else {
    // ---- the Arena ----
    await click('[data-act="enter:arena"]')
    await click('.ebag-door:nth-child(2)')
    await click('.ebag-enter')
    i = await info()
    say('a team door says it is not open yet', i.open && !i.fight && /not open/.test(await said()), await said())
    const setupWas = await page.evaluate(() => localStorage.getItem('eb_match'))
    await click('[data-act="enter:arena"]')
    await click('.ebag-door:nth-child(1)')
    await click('.ebag-enter')
    await started()
    i = await info()
    say('the 1v1 door starts a duel', i.fight?.state === 'running' && await page.evaluate(() => window.__bastions.snapshot().mode === 'duel'))
    say('unlearned moves are locked in it', i.fight.edge.locked.length === 5)
    say('pressing one says where to learn it', await page.evaluate(() => {
      const b = window.__bastions
      b.skipIntro()
      b.advanceSim(5)
      b.trial2Press('fire-ball')
      b.advanceSim(0.1)
      return document.body.innerText.includes('Fireball is not learned yet') && b.trial2Info().me.move === null
    }))
    say('the menu keeps its own last setup', (await page.evaluate(() => localStorage.getItem('eb_match'))) === setupWas)
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.forceEnd('win') })
    const won = await info()
    const line = await page.evaluate(() => document.querySelector('#ebst-end').textContent)
    say('a win pays XP, gold and the first-win Shards', won.profile.wallet.gold > i.profile.wallet.gold && won.shards > i.shards && /Mastery XP/.test(line), line)
    await shot('arena-end')
    const ends = () => page.evaluate(() => [...document.querySelectorAll('#end .row button')].filter((b) => b.getClientRects().length).map((b) => b.textContent).join('|'))
    say('its end screen leads back to the base', (await ends()) === 'Instant Rematch|Back to base', await ends())
    await click('#rematch')
    await started()
    say('a rematch is a base fight again', (await info()).fight?.state === 'running')
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    i = await info()
    say('leaving it pays nothing and opens the base', i.open && !i.fight && i.profile.wallet.gold === won.profile.wallet.gold && (await phase()) === 'menu')

    // ---- the War Gate, the queue, a siege ----
    await click('[data-act="enter:war-gate"]')
    await click('.ebwg-attack .ebwg-go')
    say('Attack opens the queue', await queued())
    say('it has an estimated wait', /Estimated wait/.test(await page.evaluate(() => document.querySelector('.ebqs-facts').textContent)))
    await page.waitForFunction(() => window.__bastions.stage4Info().queue === 'stopped', null, { polling: 100 }) // (this build knows no server)
    await shot('queue')
    await page.keyboard.press('Escape')
    i = await info()
    say('Cancel goes back to the base', i.open && !(await queued()))
    await click('[data-act="enter:war-gate"]')
    await click('.ebwg-attack .ebwg-go')
    await click('.ebqs-ai')
    await started()
    i = await info()
    say('the AI base is attacked at once', i.fight?.what.side === 'attacker' && await page.evaluate(() => !!window.__bastions.siegeInfo()))
    await walkedUp()
    await page.evaluate(() => window.__bastions.pause(true))
    say('a siege cannot be restarted from the pause menu', await page.evaluate(() => document.querySelector('[data-pause="restart"]').hidden && document.querySelector('[data-pause="quit"]').textContent === 'Give up the siege'))
    await page.evaluate(() => { window.__bastions.pause(false); window.__bastions.siegeMatch().end('attacker', 'citadel-captured') })
    await page.waitForFunction(() => document.body.dataset.state === 'ended', null, { polling: 100 })
    const held = await info()
    say('a won siege pays gold, trophies and soldiers', held.profile.wallet.gold > i.profile.wallet.gold && held.profile.rating.rating > i.profile.rating.rating, await page.evaluate(() => document.querySelector('#ebst-end').textContent))
    say('it can be fought again, and leads back', (await ends()) === 'Rematch|Return to Base', await ends())
    await shot('siege-end')
    await click('#rechoose')
    i = await info()
    say('back in the base', i.open && !i.fight)
    await click('[data-act="enter:war-gate"]')
    await click('.ebwg-defend .ebwg-go')
    say('Defend opens the queue too', await queued())
    await click('.ebqs-ai')
    await started()
    say('a defense runs', await page.evaluate(() => window.__bastions.siegeInfo()?.side === 'defender'))
    await walkedUp()
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    const gone = await info()
    say('giving up is a loss', gone.profile.rating.rating < i.profile.rating.rating && gone.profile.rating.lossStreak === 1 && /gave up/.test(await said()), await said())
    await shot('after-loss')
  }
  say('no page errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

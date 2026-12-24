// Stage 4 (src/bases/integration/stage4) in the built game. PASS / FAIL.
//   PART=new     a new player: title screen, New game, a faction, the city with its guide, the practice siege
//   PART=away    raids while away with the saved layout and what holding pays, the Defense button, a backup code to
//                another device, a damaged save that comes back
//   PART=online  two players find each other on the real server and each meets the other's own base; a quiet queue and a
//                dead server end with the computer. Needs a build that knows a server: 
//                VITE_DUEL_SERVER=ws://127.0.0.1:47399 npx vite build --outDir <folder>, then ROOT=<folder>
// env: ROOT (dist), PHONE=1 (844x390 touch), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const { spawn } = require('child_process')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const repo = path.resolve(__dirname, '../..')
const root = path.resolve(repo, env.ROOT || 'dist')
const PART = env.PART || 'new'
const phone = !!env.PHONE
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${phone ? 'phone' : 'desktop'} ${PART}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []

  /** A device of its own, with what it has stored. */
  async function device(store = {}) {
    const ctx = await browser.newContext({ ...(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }), deviceScaleFactor: env.OUT ? 2 : 1, serviceWorkers: 'block' })
    const page = await ctx.newPage()
    page.setDefaultTimeout(240000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript((s) => {
      if (localStorage.getItem('eb_tutorial_seen')) return
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
    }, store)
    const d = {
      page,
      up: async () => {
        await page.goto(`http://127.0.0.1:${server.address().port}/`)
        await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
      },
      info: () => page.evaluate(() => window.__bastions.stage4Info()),
      base: () => page.evaluate(() => window.__bastions.baseInfo()),
      // (clicked from inside the page: the software renderer keeps Playwright's own clicks waiting)
      click: (sel) => page.evaluate((s) => document.querySelector(s).click(), sel),
      text: (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel),
      until: (f, a) => page.waitForFunction(f, a, { polling: 100 }),
      shot: async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 82 }) } },
      /** buttons under this root that are too small, off the screen or under something */
      lost: (sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} button`)].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').flatMap((b) => {
        const r = b.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return r.height >= 43.5 && r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && hit && b.contains(hit) ? [] : [`${b.textContent.slice(0, 20)} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`]
      }).join('; '), sel),
    }
    return d
  }
  const profile = (f, more = {}) => ({
    version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: { 'outer-walls': 4, 'elemental-turrets': 3 }, mastery: { level: 9, xp: 120, insight: 0, spent: 0 },
    rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 5 }, ranged: { 1: 5 } }, fallen: {} } }, rating: { rating: 460, lossStreak: 0 }, at: Date.now(), ...more,
  })
  const owner = (f, more) => ({ 'elemental-bases-save-v1': { version: 1, faction: f, resources: { gold: 420, essence: 80 }, base: { level: 3 }, hero: { level: 9 } }, 'elemental-bases-progress-v1': profile(f, more) })

  if (PART === 'new') {
    const d = await device()
    await d.up()
    say('the title screen says Elemental Bases', (await d.info()).title && /Elemental Bases/i.test(await d.text('.ebmn h1')) && (await d.page.title()) === 'Elemental Bases')
    say('no picker over it, and every button can be pressed', !(await d.page.evaluate(() => window.__bastions.factionInfo().open)) && !(await d.lost('.ebmn')), await d.lost('.ebmn'))
    await d.shot('title-new')
    await d.click('[data-act="new"]')
    await d.click('.ebfp-card[data-faction="tide"]')
    await d.page.waitForTimeout(800)
    await d.shot('picker')
    await d.click('.ebfp-confirm')
    await d.until(() => window.__bastions.cityInfo()?.ready)
    say('New game leads through the picker into the city', (await d.page.evaluate(() => window.__bastions.cityInfo().faction)) === 'tide')
    await d.page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) })
    await d.page.waitForTimeout(800)
    say('the guide begins', (await d.info()).guide === 'walk', JSON.stringify(await d.info()))
    say('the city\'s buttons and the guide\'s fit', !(await d.lost('.ebct-root')), await d.lost('.ebct-root'))
    await d.shot('guide')
    for (let i = 0; i < 9 && !(await d.info()).practice; i++) {
      await d.page.keyboard.press('KeyN')
      await d.page.evaluate(() => window.__bastions.cityRun(0.2))
    }
    let i = await d.info()
    say('it ends in the practice siege', i.practice && i.guide === 'siege', JSON.stringify(i))
    await d.page.waitForTimeout(600)
    say('whose buttons fit', !(await d.lost('.ebgd-play')), await d.lost('.ebgd-play'))
    await d.shot('practice')
    await d.click('.ebgd-head button')
    await d.page.evaluate(() => window.__bastions.cityRun(0.2))
    i = await d.info()
    say('after it the player walks on', !i.practice && i.guide === null, JSON.stringify(i))
    await d.page.evaluate(() => window.__bastions.closeCity())
    say('leaving leads to the title screen with Continue', !!(await d.page.evaluate(() => document.querySelector('[data-act="continue"]')?.getClientRects().length)))
    await d.up()
    await d.click('[data-act="continue"]')
    await d.until(() => window.__bastions.cityInfo()?.ready)
    await d.page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.3) })
    say('Continue opens the city, and the guide stays away', (await d.info()).guide === null)
  }

  if (PART === 'away') {
    const d = await device({ ...owner('stone'), 'elemental-bases-defense-v1': { version: 1, saved: {}, lastSeen: Date.now() - 13 * 3600e3, reports: [], done: [], salt: 7 } })
    await d.up()
    await d.until(() => window.__bastions.stage4Info().defense)
    let i = await d.info()
    const reports = await d.page.evaluate(() => JSON.parse(localStorage.getItem('elemental-bases-defense-v1')).reports)
    const held = reports.filter((r) => r.held).length
    const purse = (await d.base()).profile.wallet
    say('raids came while the player was away', reports.length > 0 && reports.every((r) => r.by === 'raiders'), `${held} of ${reports.length} held`)
    say('what was held pays, what was lost takes nothing', held ? purse.gold > 420 : purse.gold === 420, `${purse.gold} gold; ${i.note}`)
    await d.shot('raids')
    await d.page.keyboard.press('Escape')
    await d.click('[data-act="continue"]')
    await d.until(() => window.__bastions.cityInfo()?.ready)
    await d.page.waitForTimeout(700)
    await d.page.evaluate(() => window.__bastions.cityHold(true))
    await d.click('.ebct-top [data-do="defense"]')
    say('Defense opens from the city', (await d.info()).defense)
    await d.page.waitForTimeout(400)
    await d.shot('defense')
    await d.page.keyboard.press('Escape')
    say('Escape closes it, not the city', !(await d.info()).defense && !!(await d.page.evaluate(() => window.__bastions.cityInfo())))
    await d.page.evaluate(() => window.__bastions.closeCity())

    await d.click('[data-act="backup"]')
    const code = await d.page.evaluate(() => document.querySelector('.ebs4-sheet textarea').value)
    say('the backup code is there, its buttons fit', code.startsWith('EBS1-') && !(await d.lost('.ebs4-sheet')), await d.lost('.ebs4-sheet'))
    await d.shot('backup')
    const other = await device()
    await other.up()
    await other.click('[data-act="backup"]')
    const put = (v) => other.page.evaluate((v) => { const t = document.querySelectorAll('.ebs4-sheet textarea')[1]; t.value = v; t.dispatchEvent(new Event('input')); document.querySelector('.ebs4-sheet [data-do="look"]').click() }, v)
    await put(code.slice(0, -5))
    say('a cut code is refused', /typo|cut/.test(await other.text('.ebs4-say')) && (await other.page.evaluate(() => document.querySelector('.ebs4-sheet [data-do="use"]').hidden)))
    await put(code)
    say('a whole one says what is in it', /Stone/.test(await other.text('.ebs4-say')), await other.text('.ebs4-say'))
    await Promise.all([other.page.waitForNavigation(), other.click('.ebs4-sheet [data-do="use"]')])
    await other.page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    const there = (await other.base()).profile
    const here = (await d.base()).profile
    say('and the other device has the same base', JSON.stringify([there.wallet.gold, there.levels, there.rosters.stone.troops, there.rating]) === JSON.stringify([here.wallet.gold, here.levels, here.rosters.stone.troops, here.rating]))

    await d.page.evaluate(() => localStorage.setItem('elemental-bases-progress-v1', '{"version":1,"wal'))
    // (the page copies the save when it is left; a damaged text is not copied over the good one)
    await d.up()
    const back = (await d.base()).profile
    say('a damaged save comes back from its copy', back.wallet.gold === here.wallet.gold && back.levels['outer-walls'] === 4, JSON.stringify(back.wallet))
  }

  if (PART === 'online') {
    const live = spawn(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'server/main.ts'], { cwd: repo, env: { ...env, PORT: '47399', HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] })
    process.on('exit', () => live.kill())
    await new Promise((r, no) => { live.stdout.once('data', r); live.once('exit', (c) => no(new Error(`the server stopped (${c})`))) })
    const [a, b] = await Promise.all([device({ ...owner('flame'), eb_account: '' }), device(owner('tide', { levels: { 'outer-walls': 7, 'elemental-turrets': 6 } }))])
    await Promise.all([a.up(), b.up()])
    const gate = async (d, side) => {
      await d.page.evaluate(() => window.__bastions.openBase('war-gate'))
      if (side === 'attack') await d.shot('war-gate')
      await d.click(`.ebwg-${side} .ebwg-go`)
    }
    await gate(a, 'attack')
    await a.until(() => /online/i.test(document.querySelector('.ebqs-link')?.textContent ?? ''))
    say('the search is online', (await a.info()).queue === 'searching', await a.text('.ebqs-link'))
    await a.page.waitForTimeout(500)
    say('the queue\'s buttons fit', !(await a.lost('.ebqs-root')), await a.lost('.ebqs-root'))
    await a.shot('queue')
    await gate(b, 'defend')
    await a.until(() => ['found', 'closing', 'loading'].includes(window.__bastions.stage4Info().queue))
    await a.shot('found')
    const running = (d) => d.until(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up)
    // (each page's own note as it comes: the software renderer keeps the two far apart)
    const note = async (d) => (await d.until(() => window.__bastions.stage4Info().note)).jsonValue()
    const [[na], [nb]] = await Promise.all([a, b].map(async (d) => { const n = await note(d); if (d === a) await d.shot('matched'); return [n, await running(d)] }))
    const [ia, ib] = await Promise.all([a.info(), b.info()])
    const [fa, fb] = (await Promise.all([a.base(), b.base()])).map((x) => x.fight)
    say('two players are matched and swap their bases', ia.met?.real && ib.met?.real && ia.met.room === ib.met.room, JSON.stringify([ia.met, ib.met]))
    say('the attacker meets the defender\'s own walls, turrets and soldiers', fa.what.opponent.wallLevel === 7 && fa.what.opponent.turretLevel === 6 && fa.what.opponent.faction === 'tide' && fa.what.opponent.garrison.flatMap((s) => s.troops).reduce((n, t) => n + t.count, 0) === 18, JSON.stringify([fa.what.opponent.wallLevel, fa.what.opponent.turretLevel]))
    say('the defender meets the attacker\'s own army', fb.what.side === 'defender' && fb.what.opponent.faction === 'flame' && fb.what.opponent.garrison.length === 3)
    say('both are told that the computer leads it', /computer leads/.test(na) && /computer leads/.test(nb), `${na} / ${nb}`)
    await b.page.context().close()
    // (the walk-up takes no Skip in its first second)
    const walkedUp = () => a.until(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' })
    await walkedUp()
    await a.page.evaluate(() => window.__bastions.advanceSim(12))
    await a.page.waitForTimeout(1500)
    await a.shot('siege')
    const crowd = (await a.info()).crowd
    say('the siege\'s crowd is kept in bounds', crowd?.on && crowd.near > 0, JSON.stringify(crowd))
    await a.page.evaluate(() => { const m = window.__bastions.siegeMatch(); m.end('attacker', 'citadel-captured') })
    await a.until(() => document.body.dataset.state === 'ended')
    say('a win pays', /gold/.test(await a.text('#ebst-end')), await a.text('#ebst-end'))
    await a.click('#rechoose')
    say('and leads back to the base', (await a.base()).open)

    await gate(a, 'attack')
    await a.until(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up)
    say('a quiet queue ends with an AI base', (await a.base()).fight.what.opponent.id.startsWith('ai-'))
    await walkedUp()
    await a.page.evaluate(() => window.__bastions.pauseAction('quit'))
    live.kill()
    await gate(a, 'attack')
    await a.until(() => window.__bastions.stage4Info().queue === 'stopped')
    await a.shot('offline')
    await a.click('.ebqs-ai')
    await a.until(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up)
    say('with the server gone the AI base is there', (await a.base()).fight.what.opponent.id.startsWith('ai-'))
  }

  say('no page errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

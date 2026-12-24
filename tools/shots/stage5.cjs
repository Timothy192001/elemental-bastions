// Visits (src/bases/integration/stage5) in the built game. PASS / FAIL.
//   PART=alone   no server: the button in the menu and in the city, the list, an outpost, the way home
//   PART=meet    two players and the real server: open gates, a visit, each sees the other walk, voice, a trade both
//                confirm, a live duel, a block. Needs a build that knows the server:
//                VITE_DUEL_SERVER=ws://127.0.0.1:47399 npx vite build --outDir <folder>, then ROOT=<folder>
// env: ROOT (dist), PHONE=1 (844x390 touch), OUT=<folder> (pictures), SERVER_PORT (47399)
const { chromium } = require('playwright')
const { spawn } = require('child_process')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const repo = path.resolve(__dirname, '../..')
const root = path.resolve(repo, env.ROOT || 'dist')
const PART = env.PART || 'alone'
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] })
  const errors = []

  /** A device of its own, with what it has stored. */
  async function device(store) {
    const ctx = await browser.newContext({ ...(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }), deviceScaleFactor: env.OUT ? 2 : 1, serviceWorkers: 'block', permissions: ['microphone'] })
    const page = await ctx.newPage()
    page.setDefaultTimeout(240000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript((s) => {
      if (localStorage.getItem('eb_tutorial_seen')) return
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v))
    }, store)
    const d = {
      page,
      up: async () => {
        await page.goto(`http://127.0.0.1:${server.address().port}/`)
        await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
      },
      info: () => page.evaluate(() => window.__bastions.visitInfo()),
      // (clicked from inside the page: the software renderer keeps Playwright's own clicks waiting)
      click: (sel, text) => page.evaluate(([s, t]) => { const b = [...document.querySelectorAll(s)].find((x) => !t || (t.startsWith('=') ? x.textContent.trim() === t.slice(1) : x.textContent.trim().startsWith(t))); if (!b) throw new Error(`no ${s} ${t ?? ''}`); b.click() }, [sel, text]),
      text: (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel),
      until: (f, a) => page.waitForFunction(f, a, { polling: 100, timeout: 60000 }),
      run: (s, draw) => page.evaluate(([s, draw]) => window.__bastions.visitRun(s, draw), [s, draw]),
      shot: async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 82 }) } },
      /** buttons under this root that are too small, off the screen or under something */
      lost: (sel, least = 43.5) => page.evaluate(([s, least]) => [...document.querySelectorAll(`${s} button`)].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').flatMap((b) => {
        const r = b.getBoundingClientRect()
        // (further down a list that scrolls)
        const col = b.closest('.ebso-col')?.getBoundingClientRect()
        if (col && (r.bottom > col.bottom || r.top < col.top)) return []
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return r.height >= least && r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && hit && b.contains(hit) ? [] : [`${b.textContent.slice(0, 20)} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`]
      }).join('; '), [sel, least]),
      there: async () => {
        await d.until(() => window.__bastions.visitInfo().tour?.ready)
        // from here on a frame is only drawn when it is asked for
        await page.evaluate(() => window.__bastions.visitHold(true))
      },
    }
    return d
  }
  const owner = (f, name, looks = []) => ({
    'elemental-bases-save-v1': { version: 1, faction: f, resources: { gold: 420, essence: 80 }, base: { level: 3 }, hero: { level: 9 } },
    eb_account: { version: 1, id: `eb-0000000${name.toLowerCase()}`, name, crest: 'earth', created: '2026-01-01', xp: 0, matches: 0, wins: 0, kills: 0 },
    eb_shop_v1: { owned: looks },
  })
  const box = () => ['.ebvi-bar', '.ebso-bar', '.ebvc-dock', '.ebwk-prompt:not([hidden])'].map((s) => document.querySelector(s)?.getBoundingClientRect()).filter(Boolean).map((r) => [r.left, r.top, r.right, r.bottom])
  const overlap = async (d) => {
    const b = await d.page.evaluate(box)
    return b.flatMap((p, i) => b.slice(i + 1).filter((q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]).map((q) => JSON.stringify([p.map(Math.round), q.map(Math.round)]))).join(' ')
  }

  if (PART === 'alone') {
    const d = await device(owner('tide', 'Aki'))
    await d.up()
    say('the title screen has Visit Bases, and all its buttons fit', !!(await d.page.evaluate(() => document.querySelector('.ebmn [data-act="visit"]')?.getClientRects().length)) && !(await d.lost('.ebso-links')) && !(await d.lost('.ebmn', 34)), await d.lost('.ebmn', 34)) // (the title screen's own are lower on a phone)
    await d.shot('title')
    await d.click('.ebmn [data-act="visit"]')
    say('the list opens with the four outposts', (await d.page.evaluate(() => document.querySelectorAll('.ebso-row').length)) === 4 && !(await d.lost('.ebso-list')), await d.lost('.ebso-list'))
    say('without a server it says so', /not up yet/.test(await d.text('.ebso-list')))
    await d.shot('list-alone')
    await d.page.keyboard.press('Escape')
    say('Escape closes it, back to the title', !(await d.info()).list && !!(await d.page.evaluate(() => document.querySelector('.ebmn').getClientRects().length)))
    await d.page.evaluate(() => window.__bastions.openVisits())
    await d.click('.ebso-row .go')
    await d.there()
    await d.run(0.5, true)
    let i = (await d.info()).tour
    say('an outpost can be visited', i.phase === 'visiting' && i.base.owner === 'Stone Outpost' && i.hero, i.base.owner)
    say('nobody is to be met there', (await d.page.evaluate(() => document.querySelector('.ebso-bar').hidden)) && !i.voice)
    await d.page.waitForTimeout(700)
    say('the way home can be pressed', !(await d.lost('.ebvi-bar')), await d.lost('.ebvi-bar'))
    await d.shot('outpost')
    const from = i.at
    await d.page.keyboard.down('KeyW')
    await d.run(3, true)
    await d.page.keyboard.up('KeyW')
    i = (await d.info()).tour
    say('one walks about', Math.hypot(i.at.x - from.x, i.at.z - from.z) > 4, `${Math.hypot(i.at.x - from.x, i.at.z - from.z).toFixed(1)} m`)
    await d.click('.ebvi-home')
    say('Return home leads back to the list', (await d.info()).list && !(await d.info()).tour)
    await d.page.keyboard.press('Escape')
    await d.click('[data-act="continue"]')
    await d.until(() => window.__bastions.cityInfo()?.ready)
    await d.page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.2, true) })
    await d.page.waitForTimeout(700)
    say('the city has the door too, and its bar fits', !(await d.lost('.ebct-top')) && !!(await d.page.evaluate(() => document.querySelector('.ebct-top [data-do="visit"]'))), await d.lost('.ebct-top'))
    await d.shot('city')
    await d.click('.ebct-top [data-do="visit"]')
    say('it leads out of the city to the list', (await d.info()).list && !(await d.page.evaluate(() => window.__bastions.cityInfo())))
    await d.page.evaluate(() => window.__bastions.visitBase('neighbour-gale'))
    await d.page.evaluate(() => (window.__bastions.menuSide('water'), document.querySelector('.ebq-start').click()))
    say('a match that starts takes everybody home', !(await d.info()).tour && !(await d.info()).list && !(await d.page.evaluate(() => document.querySelector('.ebso-root'))))
  }

  if (PART === 'meet') {
    const live = spawn(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'server/main.ts'], { cwd: repo, env: { ...env, PORT: env.SERVER_PORT || '47399', HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] })
    process.on('exit', () => live.kill())
    await new Promise((r, no) => { live.stdout.once('data', r); live.once('exit', (c) => no(new Error(`the server stopped (${c})`))) })
    const [a, b] = await Promise.all([device(owner('flame', 'Aki', ['flame-cinder', 'flame-steps'])), device(owner('tide', 'Boro', ['tide-moon']))])
    await Promise.all([a.up(), b.up()])
    const looks = [(await a.info()).looks, (await b.info()).looks]
    // ---- open gates, the list, the visit ----
    await Promise.all([a, b].map((d) => d.page.evaluate(() => window.__bastions.openVisits())))
    await a.until(() => window.__bastions.visitInfo().state === 'on')
    await a.click('.ebso-own .ebso-btn', 'Open')
    await a.shot('gates')
    await b.until(() => window.__bastions.visitInfo().bases?.length === 1)
    say('Aki\'s open base is in Bo\'s list', /Aki/.test(await b.text('.ebso-list')) && !(await b.lost('.ebso-list')), await b.lost('.ebso-list'))
    await b.shot('list')
    await a.click('.ebso-own .ebso-btn', 'Meet')
    await b.click('.ebso-row .go')
    await Promise.all([a.there(), b.there()])
    const step = (s = 0.3, draw = false) => Promise.all([a.run(s, draw), b.run(s, draw)])
    const both = async (f, what) => {
      for (let i = 0; i < 60; i++) {
        await step(0.1)
        const [x, y] = await Promise.all([a.info(), b.info()])
        if (f(x, y)) return [x, y]
        await a.page.waitForTimeout(150)
      }
      say(what, false, JSON.stringify([await a.info(), await b.info()]).slice(0, 1500))
      return Promise.all([a.info(), b.info()])
    }
    let [ia, ib] = await both((x, y) => x.tour.seen.length === 1 && y.tour.seen.length === 1 && x.tour.bodies === 1 && y.tour.bodies === 1, 'they see each other')
    say('each sees the other, by name, and who the owner is', ia.tour.seen[0].name === 'Boro' && ib.tour.seen[0].name === 'Aki' && ib.tour.seen[0].host && !ia.tour.seen[0].host)
    const spot = ib.tour.at
    await b.page.keyboard.down('KeyW')
    for (let i = 0; i < 12; i++) { await b.run(0.2); await b.page.waitForTimeout(120) }
    await b.page.keyboard.up('KeyW')
    const near = (x, y) => Math.hypot(x.tour.seen[0].x - y.tour.at.x, x.tour.seen[0].z - y.tour.at.z)
    ;[ia, ib] = await both((x, y) => near(x, y) < 0.3, 'Bo\'s walk is seen')
    say('Bo walks, and Aki sees where', Math.hypot(ib.tour.at.x - spot.x, ib.tour.at.z - spot.z) > 2 && near(ia, ib) < 0.3, `${near(ia, ib).toFixed(2)} m off`)
    // (side by side for the picture, Aki looking at Bo)
    const at = ib.tour.at
    await a.page.evaluate(([x, z]) => window.__bastions.visitWarp(x + 1, z + 4.5, Math.PI), [at.x, at.z])
    await both((x, y) => Math.hypot(y.tour.seen[0].x - x.tour.at.x, y.tour.seen[0].z - x.tour.at.z) < 0.4, 'they stand together')
    await step(1, true)
    await a.page.waitForTimeout(600)
    say('the visit\'s buttons fit and do not lie on each other', !(await a.lost('.ebso-root')) && !(await b.lost('.ebso-root')) && !(await overlap(a)) && !(await overlap(b)), `${await a.lost('.ebso-root')} ${await overlap(a)} ${await overlap(b)}`)
    await a.shot('visit')

    // ---- voice ----
    const voiceBtn = async (d, text) => d.page.evaluate((t) => { const x = [...document.querySelectorAll('.ebvc-dock button, .ebvc-panel button')].find((q) => q.getClientRects().length && new RegExp(t, 'i').test(q.textContent + (q.ariaLabel ?? ''))); if (!x) throw new Error(`no voice button ${t}: ` + [...document.querySelectorAll('.ebvc-dock button, .ebvc-panel button')].map((q) => q.textContent).join('|')); x.click() }, text)
    for (const d of [a, b]) { await d.page.mouse.click(400, 200); await voiceBtn(d, '^voice'); await voiceBtn(d, 'join') }
    ;[ia, ib] = await both((x, y) => x.tour.voice.people[0]?.link === 'on' && y.tour.voice.people[0]?.link === 'on', 'voices are linked')
    say('voice: both are in, linked to each other, with the mic off', ia.tour.voice.people[0]?.name === 'Boro' && ia.tour.voice.muted && ib.tour.voice.muted)
    await a.shot('voice')
    say('the voice panel\'s buttons fit', !(await a.lost('.ebvc-panel')), await a.lost('.ebvc-panel'))
    for (const d of [a, b]) await d.page.keyboard.press('Escape')

    // ---- a trade: asked, both ready, both confirm ----
    await b.click('.ebso-bar button', 'Players')
    say('Bo sees Aki in the list of players', /Aki/.test(await b.text('.ebso-people')) && /Owner/.test(await b.text('.ebso-people')) && !(await b.lost('.ebso-people')), await b.lost('.ebso-people'))
    await b.shot('players')
    await b.click('.ebso-people .ebso-row button', 'Trade')
    await a.until(() => window.__bastions.visitInfo().asks.length)
    say('the question\'s buttons fit', !(await a.lost('.ebso-cards')), await a.lost('.ebso-cards'))
    await a.shot('asked')
    await a.click('.ebso-card button', 'Trade')
    await Promise.all([a, b].map((d) => d.until(() => window.__bastions.visitInfo().trading)))
    const tradeButtons = (d) => d.page.evaluate(() => [...document.querySelectorAll('.ebtd-root button')].filter((x) => x.getClientRects().length && !x.disabled).map((x) => x.textContent.trim()))
    const put = (d) => d.click('.ebtd-root [data-key^="look:"]:not([disabled])')
    await put(a); await put(b)
    await a.page.waitForTimeout(500)
    await a.shot('trade')
    say('the trade\'s buttons fit', !(await a.lost('.ebtd-root')), await a.lost('.ebtd-root'))
    for (const d of [a, b]) await d.click('.ebtd-root button:not([disabled])', 'Ready').catch(async (e) => { throw new Error(`${e.message} ${await tradeButtons(d)}`) })
    await a.until(() => /Confirm in/.test(document.querySelector('.ebtd-root').textContent))
    say('nobody can confirm before they have had time to look', (await a.page.evaluate(() => [...document.querySelectorAll('.ebtd-root button')].find((x) => /Confirm in/.test(x.textContent)).disabled)))
    for (const d of [a, b]) {
      await d.until(() => !/Confirm in/.test(document.querySelector('.ebtd-root').textContent))
      await d.page.evaluate(() => document.querySelector('.ebtd-root input[type="checkbox"]')?.click())
    }
    await a.shot('confirm')
    await a.click('.ebtd-root button:not([disabled])', 'Confirm trade')
    await a.page.waitForTimeout(400)
    say('one confirm changes nothing', JSON.stringify((await a.info()).looks) === JSON.stringify(looks[0]))
    await b.click('.ebtd-root button:not([disabled])', 'Confirm trade')
    await Promise.all([a, b].map((d) => d.until(() => /Trade complete/.test(document.querySelector('.ebtd-root').textContent))))
    await a.page.waitForTimeout(300)
    const now = [(await a.info()).looks, (await b.info()).looks]
    say('both confirmed: the looks have changed hands', now[0].length === looks[0].length && now[1].length === looks[1].length && now[1].some((x) => looks[0].includes(x)) && now[0].some((x) => looks[1].includes(x)) && !now[0].some((x) => now[1].includes(x)), JSON.stringify([looks, now]))
    for (const d of [a, b]) await d.page.keyboard.press('Escape')

    // ---- friends ----
    await b.click('.ebso-bar button', 'Players')
    await b.click('.ebso-people .ebso-row button', 'More')
    await b.shot('player')
    say('friend, block and report fit', !(await b.lost('.ebsf-root')), await b.lost('.ebsf-root'))
    await b.click('.ebsf-root button', 'Add')
    await a.until(() => window.__bastions.visitInfo().friends.length)
    say('Aki hears that Bo wants to be friends', JSON.stringify((await a.info()).friends) === '[["Boro","in"]]')
    for (const _ of [1, 2, 3]) if (await b.page.evaluate(() => !!document.querySelector('.ebsf-root:not([hidden]), .ebso-people'))) await b.page.keyboard.press('Escape')

    // ---- the arena: a challenge, accepted, and both in the ring ----
    await b.click('.ebso-bar button', 'Arena')
    await b.click('.ebal-who')
    await b.page.waitForTimeout(300)
    await b.shot('arena')
    say('the arena\'s buttons fit', !(await b.lost('.ebal-root')), await b.lost('.ebal-root'))
    await b.click('.ebal-root button:not([disabled])', 'Challenge')
    await a.until(() => [...document.querySelectorAll('[data-do^="yes:"]')].some((x) => x.getClientRects().length))
    await a.shot('challenged')
    await a.click('[data-do^="yes:"]')
    await Promise.all([a, b].map((d) => d.until(() => document.querySelector('.ebi') && /Aki|Boro/.test(document.querySelector('.ebi').textContent))))
    say('the challenge leads both into one duel', true)
    await a.page.waitForTimeout(2500)
    await a.shot('duel')
    await b.page.evaluate(() => window.__bastions.leaveVisit())
    await b.until(() => !window.__bastions.visitInfo().tour)
    say('leaving the base ends the duel\'s screen', !(await b.page.evaluate(() => document.querySelector('.ebi'))))
    await a.until(() => window.__bastions.visitInfo().here.length === 0)
    say('Aki sees that Bo is gone', true)

    // ---- a block: Bo is out and stays out ----
    await a.page.evaluate(() => window.__bastions.leaveVisit())
    await a.until(() => !window.__bastions.visitInfo().tour)
    await a.click('.ebso-own .ebso-btn', 'Meet')
    await b.until(() => window.__bastions.visitInfo().bases?.length === 1)
    await b.click('.ebso-row .go')
    await Promise.all([a.there(), b.there()])
    await both((x, y) => x.here.length === 1 && y.here.length === 1, 'they meet again')
    await a.click('.ebso-bar button', 'Players')
    await a.click('.ebso-people .ebso-row button', 'More')
    await a.click('.ebsf-root button', '=Block')
    await b.until(() => !window.__bastions.visitInfo().tour)
    await b.shot('out')
    say('a block shows the blocked player out', (await a.info()).blocked[0] === 'Boro' && /closed its gates/.test(await b.text('.ebso-note')), await b.text('.ebso-note'))
    await b.page.waitForTimeout(6000)
    say('and the base is not in their list any more', (await b.info()).bases?.length === 0, JSON.stringify((await b.info()).bases))
    live.kill()
  }

  say('no page errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// A brand-new player's first minutes on a phone, in the built game (`npm run build` first), PASS / FAIL, from an empty
// phone and with fingers only: New game, a faction, the base, its hint, both doors, and back.
//
//   node src/features/mobile-first-run-polish/lab/first-run.cjs            all parts, JOBS at a time (about 4 minutes)
//   PART=hint,fight,siege,loop,leave,lost   only these     SIZE=844x390|390x844   JOBS=2   ROOT=dist   OUT=<folder> (pictures)
//     hint   the thumbs: there, in nobody's way, touches pass through, gone once moving, never again
//     fight  the same in the first match
//     siege  the hint again, where a siege is the first fight
//     loop   Base > Arena > training > Attack > Defend > back into the base
//     leave  out of the base while it still loads, twice, and in again
//     lost   the phone takes the base's picture away: under the War Gate's question, and under a building's screen
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { SIZE = '844x390', PART = 'loop,hint,lost,leave,fight,siege', JOBS = '2', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const HERE = path.resolve(__dirname, '../../../..')
const root = path.resolve(HERE, process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})

let bad = 0
const t0 = Date.now()

async function play(browser, part) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${part}: ${what}`, ok ? '' : more) }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)))
  // (the browser's remark on a touch it is scrolling with is no error of the game's)
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|Ignored attempt to cancel/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  // (nothing else is on this phone; Low, for a software renderer draws the pictures here)
  await page.addInitScript(() => { if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
  await page.goto(`http://127.0.0.1:${server.address().port}/?smoke=1`)
  await page.waitForFunction(() => window.__smoke && window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })

  const cdp = await ctx.newCDPSession(page)
  const b = (name, ...a) => page.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const until = (f, arg) => page.waitForFunction(f, arg ?? null, { polling: 100 })
  const press = (sel) => page.locator(sel).first().tap({ timeout: 30000 })
  const finger = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) })
  const shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${part}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 80 }) } }
  const at = async () => (await b('cityInfo')).at

  const newGame = async () => {
    await page.locator('button').filter({ hasText: /^New game/ }).first().tap()
    await page.locator('.ebfp-card').filter({ hasText: 'Tide' }).tap()
    await page.waitForTimeout(400)
    await press('.ebfp-confirm')
  }
  const arrived = async (what) => {
    await until(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) })
    const i = await b('cityInfo')
    say(what, i.ready && i.hero, i.failed || JSON.stringify(i).slice(0, 200))
    return i.ready
  }
  /** Back into the base the way a player goes: by its button in the menu. */
  const walkIn = async () => { await page.locator('button').filter({ hasText: /^(Continue|Walk your city)/ }).filter({ visible: true }).first().tap() }
  const door = async (label) => {
    await b('cityHold', true)
    const [, x, z] = (await b('cityPoints')).find(([l]) => l.toLowerCase().includes(label))
    await b('cityWarp', x, z, 0)
    await b('cityRun', 0.2)
    await press('.ebwk-prompt')
    await b('cityRun', 0.1)
  }
  const thumbs = () => page.evaluate(() => {
    const e = document.querySelector('.ebfr')
    if (!e) return null
    const boxes = [...e.querySelectorAll('.ebfr-thumb,.ebfr-thumb b')].map((x) => x.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom])
    // whatever a player reads or presses: no part of a thumb over it
    const hit = []
    for (const o of document.querySelectorAll('button,[role=button],p,h2,h3,.ebgd-hint,#vitals,#radar,canvas.ebm-canvas')) {
      if (e.contains(o) || !o.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const r = o.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      for (const [l, t, R, B] of boxes) if (l < r.right - 1 && R > r.left + 1 && t < r.bottom - 1 && B > r.top + 1) hit.push(`${o.tagName}.${o.className || o.id} "${(o.textContent || '').trim().slice(0, 20)}"`)
    }
    return { on: e.classList.contains('on') && !e.hidden, hit, off: boxes.some(([l, t, R, B]) => l < 0 || t < 0 || R > innerWidth || B > innerHeight), passes: getComputedStyle(e).pointerEvents === 'none' }
  })
  const judge = async (where) => {
    await until(() => document.querySelector('.ebfr.on:not([hidden])'))
    await page.waitForTimeout(600)
    const t = await thumbs()
    say(`${where}: the thumbs are shown, on the page, over nothing`, t?.on && !t.off && !t.hit.length && t.passes, JSON.stringify(t))
    await shot(`${where}-hint`)
  }
  const running = () => until(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up)
  const home = async (what) => {
    await until(() => window.__bastions.state === 'ended')
    // (the end screen takes no press while it comes in; a campaign siege lays its own summary over it)
    await page.waitForTimeout(what === 'arena' ? 700 : 3000)
    await press((await page.locator('.ebcf-home').first().isVisible()) ? '.ebcf-home' : '#rechoose')
    // (whoever set out on foot comes back on foot)
    await until(() => { const i = window.__bastions.cityInfo(); return i ? i.ready || i.failed : window.__bastions.baseInfo().open })
    const i = await b('cityInfo')
    say(`${what}: back in the base, nothing left running`, !(await b('baseInfo')).fight && !i?.failed, i?.failed)
    await page.waitForTimeout(500)
  }
  const enter = async (id) => { await page.locator(`[data-act="enter:${id}"]`).first().scrollIntoViewIfNeeded(); await press(`[data-act="enter:${id}"]`) }
  /** Into a building, from wherever in the base the player is now. */
  const go = async (id, label) => {
    if (!(await b('cityInfo'))) return enter(id)
    await door(label)
    if (id === 'war-gate') await press('.ebga-all')
  }
  const shown = (sel) => page.locator(sel).first().isVisible()
  /** The gate's button, and a tactic where one is asked for (`war-gate-tactics`); then the queue or the practice siege is up, or the
   *  siege of a rival bastion begins at once (`siege-campaign-progress`). */
  const march = async (side) => {
    await press(side === 'attacker' ? '.ebwg-attack .ebwg-go' : '.ebwg-defend .ebwg-go')
    for (let i = 0; !(await shown('.ebqs-ai')) && !(await shown('.ebgd-play')) && (await b('baseInfo')).fight?.state !== 'running' && (await page.evaluate(() => window.__bastions.state)) === 'menu'; i++) {
      if (i > 300) throw new Error('no fight comes of the War Gate')
      if (await shown('.ebtk-way')) await press('.ebtk-way')
      await page.waitForTimeout(100)
    }
  }
  /** The picture was taken: the base comes back by itself (`loop-qa-polish`), or is walked into from the menu. */
  const backIn = async () => {
    await page.waitForTimeout(1500)
    if (!(await b('cityInfo'))) await walkIn()
  }
  const siege = async (side) => {
    await march(side)
    if (await shown('.ebgd-play')) {
      await press('.ebgd-play .ebgd-head button')
      await until(() => document.querySelector('.ebgd-play').hidden)
      return false
    }
    if (await shown('.ebqs-ai')) await press('.ebqs-ai')
    await running()
    await until(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' })
    say(`${side}: the siege runs`, (await b('siegeInfo'))?.side === side)
    await b('advanceSim', 1)
    await shot(side)
    await page.evaluate((s) => window.__bastions.siegeMatch().end(s, s === 'attacker' ? 'citadel-captured' : 'time-up'), side)
    await home(side)
    return true
  }
  const lose = async () => {
    await page.evaluate(() => document.querySelector('.ebct-root canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await until(() => !window.__bastions.cityInfo())
    await page.waitForTimeout(400)
  }

  const parts = {
    async hint() {
      await newGame()
      await arrived('a new game opens the base')
      await judge('base')
      const from = await at()
      const [x, y] = [width * 0.2, height * 0.72]
      await finger('touchStart', [x, y])
      await finger('touchMove', [x, y - 75])
      await until(() => !document.querySelector('.ebfr.on'))
      const to = await at()
      say('the touch goes through to the stick', Math.hypot(to.x - from.x, to.z - from.z) > 1, JSON.stringify([from, to]))
      await until(() => !document.querySelector('.ebfr'))
      say('moving, the thumbs fade and are gone', true)
      await finger('touchEnd')
      await b('closeCity')
      await walkIn()
      await arrived('the base opens again')
      await page.waitForTimeout(2500)
      say('and they do not come back', !(await thumbs()))
    },
    async fight() {
      // (only the faction is chosen: the way through the base is `loop`'s)
      await page.evaluate(() => localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } })))
      await b('openBase', 'base')
      await enter('arena')
      await press('.ebag-door')
      await press('.ebag-enter')
      await running()
      await b('skipIntro')
      await until(() => window.__bastions.state === 'play')
      await judge('fight')
      await finger('touchStart', [110, height - 90])
      await finger('touchMove', [110, height - 150])
      await until(() => !document.querySelector('.ebfr'))
      await finger('touchEnd')
      say('moving in the fight, they are gone', true)
    },
    async siege() {
      await page.evaluate(() => localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } })))
      await b('openBase', 'base')
      await enter('war-gate')
      await march('defender')
      await press('.ebqs-ai')
      await running()
      await until(() => { window.__bastions.siegeSkip(); return window.__bastions.state === 'play' })
      await judge('siege')
    },
    async loop() {
      await newGame()
      if (!(await arrived('a new game opens the base'))) return
      await door('arena')
      await press('.ebag-door')
      await press('.ebag-enter')
      await running()
      await b('skipIntro')
      await b('advanceSim', 1)
      say('arena: the match runs', (await b('baseInfo')).fight?.state === 'running')
      await b('forceEnd', 'win')
      await home('arena')
      await go('army', 'train army')
      await press('.ebtr-train')
      await until(() => /^[1-9]\d* trained/.test(document.querySelector('.ebtr-soldier h3 span').textContent))
      say('the first soldier is trained with the gold a new player has', true)
      await press('.ebtr-close')
      await go('war-gate', 'war gate')
      if (!(await siege('attacker'))) {
        say('the practice siege can be skipped', !(await b('baseInfo')).fight)
        if (!(await page.locator('.ebwg-attack .ebwg-go').first().isVisible())) await go('war-gate', 'war gate')
        await siege('attacker')
      }
      await go('war-gate', 'war gate')
      await siege('defender')
      if (await b('cityInfo')) await b('closeCity')
      else await b('closeBase')
      await page.waitForTimeout(300)
      await walkIn()
      await arrived('and the base opens again after all of it')
      await shot('return')
    },
    async leave() {
      await newGame()
      for (const wait of [1500, 400]) {
        await until(() => window.__bastions.cityInfo())
        await page.waitForTimeout(wait)
        say('it is still loading', !(await b('cityInfo')).ready)
        await press('.ebct-root [data-do="leave"], .ebct-root button:has-text("Leave")')
        await until(() => !window.__bastions.cityInfo())
        await page.waitForTimeout(300)
        await walkIn()
      }
      if (!(await arrived('left while it loaded, the base opens the third time'))) return
      await page.waitForTimeout(2500)
      await b('closeCity')
      await page.waitForTimeout(300)
      await walkIn()
      await arrived('and once more')
    },
    async lost() {
      await newGame()
      if (!(await arrived('a new game opens the base'))) return
      await door('war gate')
      say('the War Gate asks', await page.locator('.ebga-gate').first().isVisible())
      await lose()
      await backIn()
      if (!(await arrived('its picture lost under the question, the base opens again'))) return
      await door('war gate')
      say('and the War Gate asks again', await page.locator('.ebga-gate').first().isVisible().catch(() => false) || (await b('baseInfo')).open)
      await press('.ebga-x')
      await b('cityHold', false)
      await page.waitForTimeout(1200)
      await b('openBase', 'army')
      await page.waitForTimeout(500)
      await lose()
      await b('closeBase')
      await backIn()
      await arrived('its picture lost under a building\'s screen, it opens again')
    },
  }
  try {
    await parts[part]()
  } catch (e) {
    say('it can be played to the end', false, e.message.split('\n').slice(0, 5).join(' '))
    await shot('stuck')
  }
  const real = errors.filter((e) => !(part === 'lost' && /context lost/i.test(e)))
  say('no error at all', !real.length, real.slice(0, 4).join(' | '))
  await ctx.close()
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const todo = PART.split(',')
  // (a browser each: pages of one share its picture process)
  const worker = async () => {
    for (let part = todo.shift(); part; part = todo.shift()) {
      const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
      await play(browser, part).catch((e) => { bad++; console.log('FAIL', part, e.message) })
      await browser.close()
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Number(JOBS)) }, worker))
  server.close()
  console.log(bad ? `${bad} FAILED` : 'the first minutes pass', `${((Date.now() - t0) / 1000).toFixed(0)} s`)
  process.exit(bad ? 1 : 0)
})()

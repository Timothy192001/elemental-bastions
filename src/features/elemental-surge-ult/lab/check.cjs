// The surge finisher in the built game (npm run build first): PASS / FAIL and pictures, about a minute. The line is filled by
// the player's own fists, then a move is held to its full charge and let go.
// env: MODE duel | trial | siege | depth, SIDE earth | water | fire | air, VIEW=WxH, OUT=<folder>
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
const side = env.SIDE || 'water'
const mode = env.MODE || 'duel'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${mode} ${side} ${width}x${height} ${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('surge-ult')) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const B = (f, a) => page.evaluate(f, a)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([mode, el]) => {
    const duel = mode === 'duel' || mode === 'trial'
    window.__bastions.startMode(el, { mode, map: mode === 'duel' ? 'ruined-plain' : mode === 'trial' ? 'drowned-field' : 'bastions', teams: 'duo', difficulty: 'recruit', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false,
      duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: duel && mode === 'duel' ? 'stand' : null } })
  }, [mode, side])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    H.freezeSim(true)
    for (let i = 0; i < 80; i++) {
      const d = H.duelInfo()
      if (H.snapshot().state === 'play' && !H.flow().countdown && ((d.phase === 'fight' && !d.standoff) || (i > 12 && !d.active))) break
      H.skipIntro()
      if (d.active) H.duelSetup({ standoff: false })
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.stillFoes(600, true)
  })
  const line = () => B(() => Number((/scaleX\(([\d.]+)/.exec(document.querySelector('.ebzu-line')?.style.transform ?? '') ?? [0, 0])[1]))
  // the game's own frames, for they draw the count of blows and the line; the fight itself is stepped by hand, `every` seconds a frame
  const run = (s, every = 0.1) => B(async ([s, every]) => {
    for (let t = 0; t < s - 1e-6; t += every) {
      const t0 = performance.now()
      window.__bastions.playOut(every, 1 / 60)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      // (what is drawn runs on the page's clock: it keeps step with the fight)
      await new Promise((r) => setTimeout(r, t0 + every * 1000 - performance.now()))
    }
  }, [s, every])
  /** The nearest foe `d` metres ahead of the player, whole again. */
  const put = (d) => B((d) => {
    const H = window.__bastions
    const p = H.snapshot().player
    const y = Math.atan2(-p.x, -p.z)
    H.healFoes?.()
    H.stillFoes(600, true)
    H.warpFoe(p.x + Math.sin(y) * d, p.z + Math.cos(y) * d)
  }, d)
  const shot = async (n, close = true) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await B((close) => {
      const H = window.__bastions
      if (close) {
        const p = H.snapshot().player
        const f = H.nearestFoe() ?? { x: 0, z: 0 }
        const d = Math.hypot(f.x - p.x, f.z - p.z) || 1
        const [x, z] = [(f.x - p.x) / d, (f.z - p.z) / d]
        const y = Number(H.groundHere?.(p.x, p.z)) || 0
        H.pinCamera([p.x + z * 9 - x * 7, y + 5.5, p.z - x * 9 - z * 7], [p.x + x * 2.5, y + 1.6, p.z + z * 2.5])
      }
      H.frameCost(1, false, H.filmClock())
    }, close)
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${side}-${width}-${n}.jpg`), type: 'jpeg', quality: 86 })
  }
  const buttons = () => B(() => [...document.querySelectorAll('button,[role=button]')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').length)

  await run(0.2)
  const n0 = await buttons()
  const cdp = await page.context().newCDPSession(page)
  const small = (on) => cdp.send('Emulation.setDeviceMetricsOverride', { ...(on ? { width: 320, height: 180 } : { width, height }), deviceScaleFactor: 1, mobile: true })
  const steps = [await line()]
  // (small while nothing is looked at: the drawing is done in software)
  await small(true)
  for (let i = 0; i < 24 && steps.at(-1) < 1; i++) {
    await put(1.5)
    await B(() => window.__bastions.hold({ attack: true }))
    await run(1.8, 0.2)
    await B(() => window.__bastions.hold({ attack: false }))
    steps.push(await line())
    if (env.VERBOSE) console.log(steps.at(-1), await B(() => JSON.stringify(window.__bastions.punchInfo().count)), `${Math.round((Date.now() - t0) / 1000)}s`)
  }
  await small(false)
  await run(0.1)
  say('combos fill the line', steps[0] === 0 && steps.at(-1) === 1, steps.join(' '))
  // full: the words over the bar cover no button (the stick's field lies under the bar itself, and the words let a touch through)
  const over = await B(() => {
    const s = document.querySelector('.ebzu-say')
    const a = s.getBoundingClientRect()
    const hit = [...document.querySelectorAll('button,[role=button]')].filter((b) => {
      const r = b.getBoundingClientRect()
      return r.width && getComputedStyle(b).visibility !== 'hidden' && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top
    }).map((b) => b.id || b.className)
    return { on: s.classList.contains('on'), text: s.textContent, box: [a.left, a.top, a.right, a.bottom].map(Math.round), hit }
  })
  say('its words are seen, on the page and over no button', over.on && !over.hit.length && over.box[0] >= 0 && over.box[2] <= width && over.box[1] >= 0, JSON.stringify(over))
  say('no button more', (await buttons()) === n0, String(n0))
  await shot('0-full', false)

  // from here each frame is drawn on its own: only those looked at
  await B(() => window.__bastions.filmLook(true))
  await run(1)
  await put(4.5)
  await run(0.1)
  const id = await B(() => window.__bastions.nearestFoe().id)
  const hp = () => B((id) => window.__bastions.unit(id)?.hp ?? 0, id)
  const before = await hp()
  const press = (down) => page.locator('.ebe-mv:visible').first().dispatchEvent(down ? 'pointerdown' : 'pointerup', { pointerId: 7, pointerType: 'touch', button: 0, isPrimary: true, bubbles: true })
  await press(true)
  await run(1.5)
  await press(false)
  let gone = -1
  const cost = []
  for (let i = 0; i < 26; i++) {
    await run(0.1)
    if (gone < 0 && (await line()) === 0) gone = i
    if (gone >= 0 && [2, 5, 8, 11, 14, 18].includes(i - gone)) {
      await shot(`${i - gone}`)
      cost.push(await B(() => { const c = window.__bastions.frameCost(1, false); return c.calls }))
    }
  }
  say('a full charge spends it', gone >= 0, `after ${gone / 10} s`)
  say('the foe is hurt', (await hp()) < before, `${before.toFixed(0)} -> ${(await hp()).toFixed(0)}`)
  const heard = await B(() => Object.keys(window.__bastions.mixInfo().sounds).filter((k) => k.startsWith('finish:')))
  say('it is heard', heard.length > 0, heard.join())
  console.log('     draw calls while it is out:', cost.join(' '))
  say('no errors', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

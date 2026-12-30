// Punch pressed at different moments of a jump, in the built game (npm run build first): the page's own Jump and Punch buttons
// under a finger, in a duel. PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/jump-in-strike/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE fire | water | earth | air,
//   VIEW=WxH (844x390), OUT=<folder> for pictures: a strip from the side and the page as it is played, as the blow lands (then only two presses are tried)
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
const side = env.SIDE || 'fire'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${side}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const small = { width: Math.round(width / 3), height: Math.round(height / 3) }
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate((el) => {
    window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } })
  }, side)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.setViewportSize(small)
  await page.evaluate(async () => {
    const H = window.__bastions
    const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)) }
    H.skipIntro()
    H.freezeSim(true)
    for (let i = 0; i < 80; i++) {
      const d = H.duelInfo()
      if (H.snapshot().state === 'play' && !H.flow().countdown && d.phase === 'fight' && !d.standoff) break
      H.skipIntro()
      H.advanceSim(0.2)
      await frames(1)
    }
    H.freezeSim(false)
    // a finger on a button: what the browser sends for one
    window.__finger = (id, down) => {
      const el = document.getElementById(id)
      const o = { bubbles: true, cancelable: true, pointerType: 'touch' }
      el.dispatchEvent(new PointerEvent(down ? 'pointerdown' : 'pointerup', o))
      const b = el.getBoundingClientRect()
      const t = new Touch({ identifier: id === 'btn-jump' ? 1 : 2, target: el, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 })
      el.dispatchEvent(new TouchEvent(down ? 'touchstart' : 'touchend', { bubbles: true, cancelable: true, changedTouches: [t], touches: down ? [t] : [], targetTouches: down ? [t] : [] }))
    }
    window.__ready = async (gap) => {
      // (the breath a blow costs is counted by the frames that are drawn, not by `playOut`)
      H.filmLook(false)
      H.release()
      await frames(14)
      H.filmLook(true)
      H.stillFoes(999, true)
      H.duelHeal()
      H.warp(0, 6)
      H.warpFoe(0, 6 + gap, true)
      H.playOut(0.5, 1 / 60)
    }
    /** a jump, and Punch for 0.08 s from tick `at` on: when a blow began and how high up, when the ground was there again, how many blows */
    window.__try = (at) => {
      let blow = -1, high = 0, land = -1, n = 0, was = -1
      window.__finger('btn-jump', true)
      for (let i = 0; i < 75; i++) {
        if (i === 3) window.__finger('btn-jump', false)
        if (i === at) window.__finger('btn-attack', true)
        if (i === at + 5) window.__finger('btn-attack', false)
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H.snapshot().player
        const { step } = H.punchInfo()
        if (step >= 0 && step !== was) { n++; if (blow < 0) { blow = i; high = p.y } }
        was = step
        if (land < 0 && i > 10 && p.grounded) land = i
      }
      return { blow, high, land, n }
    }
  })
  // (with pictures to take, the two presses that used to be lost will do)
  for (const at of env.OUT ? [8, 14] : [8, 14, 20, 26, 32, 38]) {
    await page.evaluate(() => window.__ready(3))
    const r = await page.evaluate((a) => window.__try(a), at)
    say(`Punch ${(at / 60).toFixed(2)} s into the jump: one blow, with the landing`, r.n === 1 && r.high < 0.5 && Math.abs(r.blow - r.land) < 6, r.n ? `${r.n} blow, ${((r.blow - r.land) / 60).toFixed(2)} s from the landing, ${(r.high * 100).toFixed(0)} cm up` : 'nothing')
  }
  await page.evaluate(() => window.__ready(3))
  const none = await page.evaluate(() => window.__try(999))
  say('a jump without Punch has no blow', none.n === 0)
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.setViewportSize({ width: 230, height: 260 })
    await page.evaluate(() => window.__ready(3.2))
    const strip = await page.evaluate(() => {
      const H = window.__bastions
      const c = document.getElementById('view')
      const out = document.createElement('canvas')
      out.width = 230 * 9
      out.height = 260
      window.__finger('btn-jump', true)
      let shot = 0
      for (let i = 0; i <= 54; i++) {
        if (i === 3) window.__finger('btn-jump', false)
        if (i === 14) window.__finger('btn-attack', true)
        if (i === 19) window.__finger('btn-attack', false)
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        if (![6, 14, 24, 34, 40, 43, 46, 49, 53].includes(i)) continue
        const p = H.snapshot().player
        const y = H.groundHere(p.x, p.z).h
        H.pinCamera([p.x + 4.2, y + 1.5, p.z + 0.7], [p.x, y + 1.25, p.z + 0.7])
        H.frameCost(1, false, H.filmClock())
        out.getContext('2d').drawImage(c, 0, 0, c.width, c.height, shot++ * 230, 0, 230, 260)
      }
      H.pinCamera(null)
      return out.toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.__ready(3))
    await page.evaluate(() => {
      const H = window.__bastions
      window.__finger('btn-jump', true)
      for (let i = 0; i < 49; i++) {
        if (i === 3) window.__finger('btn-jump', false)
        if (i === 14) window.__finger('btn-attack', true)
        if (i === 19) window.__finger('btn-attack', false)
        H.playOut(1 / 60 - 1e-5, 1 / 60)
      }
      H.freezeSim(true)
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

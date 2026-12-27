// The responsive sprint in the running game (npm run dev first). PASS / FAIL, and with OUT a strip of a cut and of a reversal.
// env: WHERE=city / match, PORT (47321), FACTION (flame), MODE (match: duel), QUALITY (low), SIZE=844x390 / 390x844 (a phone),
//      BEFORE=1 (the same without this feature; dev server only), OUT=<folder>
// Against a built game (npm start) the feature cannot be asked: speeds, pictures, buttons and errors are still checked.
const fs = require('fs')
const { chromium } = require('playwright')
const env = process.env
const faction = env.FACTION || 'flame'
const [width, height] = (env.SIZE || '720x480').split('x').map(Number)
const name = `${env.WHERE === 'match' ? env.MODE || 'duel' : 'city'}-${faction}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
const DT = env.WHERE === 'match' ? 1 / 60 : 1 / 30

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const page = await browser.newPage({ viewport: { width, height }, ...(env.SIZE ? { isMobile: true, hasTouch: true } : {}) })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/ref-sprint|Shader Error|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(9000)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  const dev = await B(async () => {
    // (the page's own copy: vite puts a time on the address of a file that was edited since it started)
    const own = performance.getEntriesByType('resource').find((e) => /ref-sprint-responsiveness\/register\.ts/.test(e.name))
    if (own) window.resp = (await import(own.name)).default
    return !!own
  })
  if (env.BEFORE) await B(() => window.resp.now.dispose())
  const made = () => B(() => { const n = window.resp?.now; return n && { ...n.made, dust: { ...n.dust.made }, beat: n.pulse && { ...n.pulse.made } } })
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  const shot = (n) => page.screenshot({ path: `${env.OUT}/${name}-${n}.jpg`, type: 'jpeg', quality: 90 })

  if (env.WHERE !== 'match') {
    await B(() => document.querySelector('[data-act="modes"]').click())
    await B((q) => window.__bastions.openCity(undefined, { quality: q, time: 'midday' }), env.QUALITY || 'low')
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityHold(true))
    await page.mouse.click(5, height / 2)
    await page.waitForTimeout(500)
    const keys = async (down, up = []) => { for (const k of up) await page.keyboard.up(k); for (const k of down) await page.keyboard.down(k) }
    /** speeds over `s` seconds, a tick at a time */
    const run = (s) => B(([n, dt]) => {
      const out = []
      // (on the walls the stand has its own walker)
      const where = () => { const i = window.__bastions.cityInfo(); return i.defense?.on ?? i.at }
      let at = where()
      for (let i = 0; i < n; i++) {
        window.__bastions.cityRun(dt - 1e-6)
        const to = where()
        out.push(Math.hypot(to.x - at.x, to.z - at.z) / dt)
        at = to
      }
      return out
    }, [Math.round(s / DT), DT])
    /** pictures of the next half second from where the runner comes from */
    const strip = async (what, side) => {
      if (!env.OUT) return void (await run(0.5))
      const from = await B(() => window.__bastions.cityInfo().at)
      for (let i = 0; i < 6; i++) {
        await run(1 / 10)
        await B(([f, s]) => {
          const { x, y, z } = window.__bastions.cityInfo().at
          const [sin, cos] = [Math.sin(f), Math.cos(f)]
          const to = s ? [x + cos * 3.4, y + 1, z - sin * 3.4] : [x - sin * 3.4, y + 1.1, z - cos * 3.4]
          window.__bastions.cityView(to, [x, y + 0.85, z])
          window.__bastions.cityRun(1e-3, true)
        }, [from.yaw, side])
        await page.locator('.ebct-root canvas').first().screenshot({ path: `${env.OUT}/${name}-${what}-${i}.jpg`, type: 'jpeg', quality: 90 })
        await B(() => window.__bastions.cityView(null))
      }
    }
    const last = (a) => a[a.length - 1]
    await B(() => window.__bastions.cityWarp(0, 28, Math.PI))
    await run(0.5)
    await keys(['KeyW'])
    const walk = last(await run(1.5))
    say('a relaxed walk', Math.abs(walk - 1.6) < 0.05, `${walk.toFixed(2)} m/s`)
    const w = await made()
    await keys(['ShiftLeft'])
    const up = await run(1.2)
    const full = up.findIndex((v) => v > 5.04) * DT
    say('into the sprint', env.BEFORE ? full > 0.6 : full > 0.25 && full < 0.55, `${full.toFixed(2)} s to ${last(up).toFixed(2)} m/s`)
    if (env.OUT) { await B(() => window.__bastions.cityRun(1e-3, true)); await shot('sprint') }
    await keys(['KeyD'], ['KeyW'])
    await strip('cut', false)
    await run(0.4)
    await B(() => window.__bastions.cityWarp(0, 28, Math.PI))
    await keys(['KeyW'], ['KeyD'])
    await run(1)
    await keys(['KeyS'], ['KeyW'])
    await strip('back', true)
    await keys([], ['KeyS', 'ShiftLeft'])
    const stop = await run(1)
    say('and stands', last(stop) < 0.02)
    if (dev && !env.BEFORE) {
      const m = await made()
      say('boots, dust and digs', w.down > 1 && m.down - w.down > 8 && m.dust.push > 3 && m.dust.plant > 3 && m.digs >= 2, JSON.stringify(m))
      say('the beat', !!m.beat && w.beat.drive === 0 && m.beat.walk + m.beat.plant > 0 && m.beat.drive > 0, JSON.stringify([w.beat, m.beat]))
    }
    await page.evaluate(() => document.querySelector('.ebct-views [data-do="defend"]').click())
    await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
    await run(0.5)
    const a = await made()
    await keys(['KeyD'])
    const wall = await run(1.2)
    await keys(['KeyA'], ['KeyD'])
    await run(0.5)
    await keys([], ['KeyA'])
    const b = await made()
    say('on the walls too', Math.max(...wall) > 1 && (!a || env.BEFORE || b.down > a.down), JSON.stringify([Math.max(...wall).toFixed(2), b?.down - a?.down]))
    if (env.OUT) { await B(() => window.__bastions.cityRun(1e-3, true)); await shot('walls') }
  } else {
    await B((m) => window.__bastions.menuMode(m), env.MODE || 'duel')
    await page.waitForSelector('.ebq-start')
    await B((s) => document.querySelector(`[data-key="side:${s}"]`)?.click(), { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction])
    await B(() => document.querySelector('.ebq-start').click())
    // (a duel asks first how many a side)
    if ((env.MODE || 'duel') === 'duel') await page.getByRole('button', { name: /^1v1/ }).or(page.getByText('1v1', { exact: true })).first().click()
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await B(async () => {
      const H = window.__bastions
      H.skipIntro()
      H.freezeSim(true)
      for (let i = 0; i < 60 && (H.snapshot().state !== 'play' || H.flow().countdown || i < 14); i++) {
        H.skipIntro()
        if (H.duelInfo()?.active) H.duelSetup({ standoff: false })
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.stillFoes(600, true)
      // (the page's own frames would pose the body as well, without moving it on)
      H.filmLook(true)
      H.playOut(1.5)
    })
    const play = (s, hold) => B(async ([s, dt, hold]) => {
      const H = window.__bastions
      H.hold(hold)
      const out = []
      let a = H.snapshot().player
      for (let t = 0; t < s - 1e-6; t += dt) {
        H.playOut(dt, dt)
        const b = H.snapshot().player
        out.push(Math.hypot(b.x - a.x, b.z - a.z) / dt)
        a = b
      }
      await new Promise((r) => requestAnimationFrame(r))
      return out
    }, [s, DT, hold])
    const still = { forward: 0, strafe: 0, sprint: false }
    const up = await play(1, { forward: 1, strafe: 0, sprint: true })
    const top = Math.max(...up)
    say('at a full sprint at once', top > 6 && up.findIndex((v) => v > top * 0.95) * DT < 0.35, `${top.toFixed(2)} m/s after ${(up.findIndex((v) => v > top * 0.95) * DT).toFixed(2)} s`)
    for (const [what, go] of [['cut', { forward: 0, strafe: 1, sprint: true }], ['back', { forward: 0, strafe: -1, sprint: true }]])
      for (let i = 0; i < 6; i++) {
        await play(5 * DT, go)
        if (!env.OUT) continue
        await B(() => {
          const H = window.__bastions
          const { x, z } = H.snapshot().player
          H.pinCamera([x, 1.2, z - 3.6], [x, 0.9, z])
          H.frameCost(1, false, H.filmClock())
        })
        await shot(`${what}-${i}`)
        await B(() => window.__bastions.pinCamera(null))
      }
    await play(0.6, still)
    if (dev && !env.BEFORE) {
      const m = await made()
      say('boots, dust and digs', m.down > 5 && m.dust.push > 2 && m.dust.held > 2 && m.digs >= 1, JSON.stringify(m))
    }
    say('somebody is still in the fight', await B(() => window.__bastions.snapshot().state === 'play'))
  }
  say('nothing on the page', (await B(() => document.querySelectorAll('[class*=ref-sprint],[id*=ref-sprint]').length)) === 0)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

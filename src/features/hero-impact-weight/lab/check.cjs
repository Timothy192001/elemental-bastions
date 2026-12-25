// The hero's weight in the running game (npm run dev first). PASS / FAIL and pictures.
// env: WHERE=city / match, PORT (47321), FACTION (stone), MODE (match: trial), QUALITY (low), TIME (midday), PHONE=1, OUT=<folder>
const { chromium } = require('playwright')
const env = process.env
const faction = env.FACTION || 'stone'
const quality = env.QUALITY || 'low'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const page = await browser.newPage({ viewport: env.PHONE ? { width: 844, height: 390 } : { width: 720, height: 480 }, ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/hero-impact-weight|Shader Error|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    window.__stick = 0
    performance.setResourceTimingBufferSize(9000)
    const up = { pressed: false, touched: false, value: 0 }
    navigator.getGamepads = () => (window.__stick ? [{ connected: true, id: 'check', index: 0, mapping: 'standard', timestamp: 0, axes: [0, -window.__stick, 0, 0], buttons: Array(17).fill(up) }] : [])
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    // (the page's own copy: vite puts a time on the address of a file that was edited since it started)
    const own = performance.getEntriesByType('resource').find((e) => /hero-impact-weight\/register\.ts/.test(e.name))
    window.weight = (await import(own ? own.name : '/src/features/hero-impact-weight/register.ts')).default
  })
  const B = (f, a) => page.evaluate(f, a)
  const shot = async (name) => {
    if (!env.OUT) return
    require('fs').mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${faction}-${name}.jpg`, type: 'jpeg', quality: 88 })
  }

  if (env.WHERE !== 'match') {
    await B(() => document.querySelector('[data-act="modes"]').click())
    await B(([q, time]) => window.__bastions.openCity(undefined, { quality: q, time }), [quality, env.TIME || 'midday'])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityHold(true))
    const controls = await B(() => document.querySelectorAll('button').length)
    /** seconds on; how many steps on what, and the lowest the knees gave (mm) */
    const run = (seconds, stick = 0) => B(([n, s]) => {
      const { boots, settle } = window.weight.now
      if (!boots) return null
      const was = { ...boots.made.steps, land: boots.made.landings, release: boots.made.releases }
      window.__stick = s
      let low = 0
      let dust = 0
      for (let i = 0; i < n; i++) {
        window.__bastions.cityRun(1 / 30 - 1e-6)
        low = Math.max(low, settle.now * 1000)
        if (boots.dust.kicks.info().alive) dust++
      }
      window.__stick = 0
      const m = boots.made
      return { dirt: m.steps.dirt - was.dirt, stone: m.steps.stone - was.stone, wood: m.steps.wood - was.wood, land: m.landings - was.land, release: m.releases - was.release, dust, low: Math.round(low * 10) / 10, at: boots.hero.root.position.toArray().map((v) => +v.toFixed(2)) }
    }, [Math.round(seconds * 30), stick])
    const warp = (x, z, yaw = 0, y = 0) => B((a) => window.__bastions.cityWarp(...a), [x, z, yaw, y])
    /** from the side, near the boots */
    const near = async (name) => {
      if (!env.OUT) return
      await B(() => {
        const g = window.__bastions
        const { root } = window.weight.now.boots.hero
        const { x, y, z } = root.position
        const yaw = root.rotation.y
        const s = Math.sin(yaw), c = Math.cos(yaw)
        g.cityView([x + c * 2.6 - s * 0.7, y + 0.9, z - s * 2.6 - c * 0.7], [x - s * 0.5, y + 0.55, z - c * 0.5])
        g.cityRun(0.001, true)
      })
      await page.locator('.ebct-root canvas').first().screenshot({ path: `${env.OUT}/${faction}-${name}.jpg`, type: 'jpeg', quality: 90 })
      await B(() => window.__bastions.cityView(null))
    }
    if (env.OUT) require('fs').mkdirSync(env.OUT, { recursive: true })
    const programs = () => B(() => { window.__bastions.cityRun(0.001, true); return window.__bastions.cityInfo().programs })

    const still = await run(2)
    say('the hero of the city has its steps', !!still)
    if (still) {
      const made = await programs()
      say('standing still: silence', still.dirt + still.stone + still.wood === 0 && still.low === 0, JSON.stringify(still))
      await warp(0, 28, Math.PI)
      const street = await run(3, 1)
      say('running up the avenue of a young base: earth', street.dirt >= 6 && street.dirt <= 11 && street.dust > 0, JSON.stringify(street))
      await near('run-dirt')
      await run(1)
      await B(() => { window.weight.now.boots.ground.level = 10 })
      await warp(0, 28, Math.PI)
      const paved = await run(3, 1)
      say('and paved, at a high Citadel: stone', paved.stone >= 6 && paved.stone <= 11 && paved.dust > 0, JSON.stringify(paved))
      await near('run-stone')
      await run(1)
      say('nothing compiled on the way', made === (await programs()), made)

      // sound: the pack is made once somebody has touched the page
      await page.mouse.click(5, 240)
      const heard = await B(async () => {
        for (let i = 0; i < 40 && !(window.weight.now.sound.info().played > 3); i++) {
          await new Promise((r) => setTimeout(r, 100))
          window.__stick = 1
          for (let k = 0; k < 20; k++) window.__bastions.cityRun(1 / 30 - 1e-6)
          window.__stick = 0
        }
        return window.weight.now.sound.info()
      })
      say('the steps are heard', heard.state === 'running' && heard.played > 0, JSON.stringify(heard))

      // on the walls
      await page.evaluate(() => document.querySelector('.ebct-views [data-do="defend"]').click())
      await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
      await B(() => window.__bastions.cityRun(0.3, true))
      await run(1)
      const wall = await run(1.2, 1)
      say('on the wall walk: stone', wall.stone > 0 && wall.dirt === 0, JSON.stringify(wall))
      await run(1)
      await page.keyboard.press('Space')
      const jump = await run(1.4)
      say('a jump lands once, and the knees give', jump.land === 1 && jump.low > 8 && jump.low <= 40, JSON.stringify(jump))
      await page.keyboard.press('Space')
      for (let i = 0; i < 40; i++) if ((await run(1 / 30)).land) break
      await run(3 / 30)
      await near('land')
      await run(2)
      await page.keyboard.down('KeyR')
      await run(2)
      await page.keyboard.up('KeyR')
      const thrown = await run(1.6)
      say('a full charge from the wall: thump, dust and give', thrown.release === 1 && thrown.low > 15, JSON.stringify(thrown))
    }
    say('no new buttons', (await B(() => [...document.querySelectorAll('[class*=impact-weight],[id*=impact-weight]')].length)) === 0, controls)
    await B(() => window.__bastions.closeCity())
    say('gone with the city', await B(() => window.weight.now.boots === null))
  } else {
    await B((m) => window.__bastions.menuMode(m), env.MODE || 'trial')
    await page.waitForSelector('.ebq-start')
    await B((s) => document.querySelector(`[data-key="side:${s}"]`)?.click(), { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction])
    await B(() => document.querySelector('.ebq-start').click())
    // (a duel asks first how many a side)
    if ((env.MODE || 'trial') === 'duel') await page.getByRole('button', { name: /^1v1/ }).or(page.getByText('1v1', { exact: true })).first().click()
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
      H.filmLook(true)
      H.stillFoes(600, true)
      H.playOut(1.5)
    })
    const play = (s) => B(async (s) => {
      let low = 0
      for (let t = 0; t < s - 1e-6; t += 1 / 30) {
        window.__bastions.playOut(1 / 30, 1 / 60)
        low = Math.max(low, window.weight.now.settle.now * 1000)
        await new Promise((r) => requestAnimationFrame(r))
      }
      return Math.round(low * 10) / 10
    }, s)
    const still = await play(1)
    say('the player\'s own body is found', await B(() => !!window.weight.now.mine))
    say('no give while standing, and no second dust or steps', still === 0 && (await B(() => window.weight.now.boots === null)), still)
    await B(() => window.__bastions.act('jump'))
    const land = await play(1.8)
    say('a landing gives', land > 5 && land <= 40, `${land} mm`)
    await play(1)
    await page.keyboard.down('Digit1')
    await play(1.8)
    await page.keyboard.up('Digit1')
    const heavy = await play(1.6)
    say('a full charge gives', heavy > 12 && heavy <= 40, `${heavy} mm`)
    await shot('match')
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

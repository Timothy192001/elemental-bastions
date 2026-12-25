// The hero's face in the running game (`npm run dev` first, freshly started: an edit while it runs leaves the page with two
// copies of the plugin). PASS / FAIL, and close-ups.
//   PART=city   the walkable city: every mood and the lids half way and shut, in one sheet
//   PART=fight  a duel (Trial 2): whose face it is, a move, a blow; the wardrobe (the character designer) before it
// env: PORT (47321), FACTION (stone), TIME (midday), OUT=<folder> for the pictures
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, more) }

async function open(browser, size = 400) {
  const ctx = await browser.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 1, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off|could not be moved/.test(m.text())) page.errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.fe = (await import('/src/features/hero-facial-expressions/register.ts')).default
    window.fm = await import('/src/features/hero-facial-expressions/mood.ts')
    const { restWeights } = await import('/src/features/hero-facial-expressions/face-shape.ts')
    // holds the face still in one mood (null: lets it live again)
    window.holdFace = (mood, more) => {
      const c = window.fe.faces[0].clock
      delete c.step
      if (mood !== null) { const w = { ...restWeights(), ...window.fm.MOOD[mood], ...more }; c.step = () => w }
    }
  })
  return page
}

async function sheet(page, shots, name, w = 300) {
  if (!env.OUT) return
  fs.mkdirSync(env.OUT, { recursive: true })
  const s = await page.context().newPage()
  const cols = 4
  await s.setViewportSize({ width: cols * w, height: Math.ceil(shots.length / cols) * (w + 18) })
  await s.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px);font:13px sans-serif">${shots.map(([t, b]) => `<div><img width=${w} height=${w} style="display:block" src="data:image/png;base64,${b}">${t}</div>`).join('')}`)
  await s.screenshot({ path: path.join(env.OUT, name) })
  await s.close()
}

async function city(browser) {
  const page = await open(browser, 1200)
  await page.evaluate((time) => { window.__bastions.openCity(undefined, { quality: 'medium', time }) }, env.TIME || 'midday')
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.fe.faces.length, null, { polling: 100 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-root > :not(canvas)')) e.style.visibility = 'hidden' })
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shoot = async (turn = 0.3, far = 0.62) => {
    await run(1 / 30)
    await page.evaluate(([turn, far]) => {
      const r = window.fe.faces[0].root
      r.updateWorldMatrix(true, true)
      const V = r.position.constructor
      const head = r.getObjectByName('Head').getWorldPosition(new V())
      const e = r.parent.matrixWorld.elements
      const a = Math.atan2(e[8], e[10]) + turn
      const y = head.y + 0.06
      window.__bastions.cityView([head.x + Math.sin(a) * far, y + 0.02, head.z + Math.cos(a) * far], [head.x, y, head.z])
    }, [turn, far])
    await run(1 / 30, true)
    return (await page.screenshot({ type: 'png', clip: { x: 360, y: 640, width: 400, height: 400 } })).toString('base64')
  }
  await run(1)
  const f = await page.evaluate(() => window.fe.faces.map((x) => x.info))
  say('the city\'s hero has a face, calm', f.length === 1 && f[0].mood === 'calm', JSON.stringify(f[0]))
  const post = await page.evaluate(() => window.__bastions.cityPosture())
  const shots = []
  await page.evaluate(() => window.holdFace('calm', { lid: 0, knit: 0, inner: 0, smileL: 0, smileR: 0 }))
  shots.push(['as modelled', await shoot()])
  for (const [t, m, w] of [['calm', 'calm'], ['focus', 'focus'], ['flinch', 'flinch'], ['smirk', 'smirk'], ['lids half way', 'calm', { lid: 0.5 }], ['shut', 'calm', { lid: 1 }], ['looks aside', 'calm', { yaw: 0.055, pitch: 0.02 }]]) {
    await page.evaluate(([m, w]) => window.holdFace(m, w), [m, w])
    shots.push([t, await shoot()])
  }
  await sheet(page, shots, `${faction}-city.png`, 400)
  await page.evaluate(() => window.holdFace(null))
  const programs = await page.evaluate(() => window.__bastions.cityInfo().programs)
  const blinks = await page.evaluate(() => window.fe.faces[0].info.blinks)
  await run(20)
  await run(1 / 30, true)
  const after = await page.evaluate(() => ({ b: window.fe.faces[0].info.blinks, p: window.__bastions.cityInfo().programs, post: window.__bastions.cityPosture() }))
  say('blinks in 20 s', after.b - blinks >= 3 && after.b - blinks <= 7, after.b - blinks)
  say('no other program on the card', after.p === programs, `${programs} ${after.p}`)
  console.log('NOTE', faction, 'posture', JSON.stringify(post), JSON.stringify(after.post))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('gone with the city', await page.evaluate(() => window.fe.faces.length === 0))
  say('no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

async function fight(browser) {
  const page = await open(browser)
  const shots = []
  const shot = async (t) => shots.push([t, (await page.screenshot({ type: 'png' })).toString('base64')])
  await page.evaluate(() => window.__bastions.openDesigner())
  await page.waitForFunction(() => window.fe.faces.length === 1, null, { polling: 100 }).then(() => say('the designer\'s figure has a face', true), () => say('the designer\'s figure has a face', false))
  for (let i = 0; i < 12; i++) await page.mouse.move(120, 200), await page.mouse.wheel(0, -300)
  await page.waitForTimeout(1500)
  await shot('designer')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  await page.evaluate((el) => { window.__bastions.menuMode('trial2') ; document.querySelector(`.ebq-panel [data-side="${el}"]`)?.click() }, element)
  await page.evaluate((el) => window.__bastions.menuSide(el), element).catch(() => {})
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(start|begin|fight)/i.test(x.textContent.trim()) && x.getClientRects().length); b?.click() })
  await page.waitForFunction(() => window.__bastions.state !== 'menu' && !window.__bastions.loadInfo().up && window.fe.faces.length === 1, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.skipIntro?.() })
  const me = () => page.evaluate(() => ({ ...window.fe.faces[0]?.info, mode: window.__bastions.snapshot().mode }))
  await page.waitForTimeout(2500)
  const m = await me()
  say('the player\'s face in a match, set', m.mood === 'focus', JSON.stringify(m))
  const cam = async () => {
    await page.evaluate(() => {
      const r = window.fe.faces[0].root
      const V = r.position.constructor
      const h = r.getObjectByName('Head').getWorldPosition(new V())
      const e = r.parent.matrixWorld.elements
      const a = Math.atan2(e[8], e[10]) + 0.3
      window.__bastions.pinCamera([h.x + Math.sin(a) * 0.75, h.y + 0.08, h.z + Math.cos(a) * 0.75], [h.x, h.y + 0.05, h.z])
      document.getElementById('hud').style.visibility = 'hidden'
    })
    await page.waitForTimeout(400)
  }
  await cam()
  await shot('fight')
  await page.evaluate(() => { window.seen = []; const t = setInterval(() => window.seen.push(window.fe.faces[0]?.info.mood), 8); setTimeout(() => clearInterval(t), 4000); window.__bastions.hurtPlayer(12, 4) })
  await page.waitForTimeout(150)
  await shot('struck')
  await page.waitForTimeout(3000)
  say('a blow shows', await page.evaluate(() => window.seen.includes('flinch')), await page.evaluate(() => [...new Set(window.seen)].join()))
  await page.evaluate(() => window.__bastions.forceEnd('win'))
  await page.waitForFunction(() => window.fe.faces[0]?.info.mood === 'smirk', null, { polling: 50, timeout: 20000 }).then(() => say('a smile after the win', true), async () => say('a smile after the win', false, JSON.stringify(await me()) + JSON.stringify(await page.evaluate(() => window.__bastions.flairInfo().me))))
  await cam()
  await shot('won')
  await sheet(page, shots, `${faction}-fight.png`, 400)
  say('no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  if (env.PART !== 'fight') await city(browser).catch((e) => say('the city', false, e.message.slice(0, 500)))
  if (env.PART !== 'city') await fight(browser).catch((e) => say('the fight', false, e.message.slice(0, 500)))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()

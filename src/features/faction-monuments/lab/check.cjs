// The monuments in the running game, one city a run. PASS / FAIL: the landmark stands in both views of the city, is solid,
// blesses at one tap, the next duel and the next defense are fought with it, and it is used up after.
// env: PORT (47321), FACTION (flame), BUILT=1 (a built game: no imports), PHONE=1 (844 x 390, touch) or PHONE=up (390 x 844),
//      PART (all; city, duel or defend: apart they can run at the same time),
//      MODE (duel; trial, trial2: which duel),
//      PRACTICE=1 (with PART=duel: against a foe that stands still),
//      SHOT=<file> (with a PART: the line on screen),
//      OUT=<folder> (no checks: pictures by day and night)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'flame'
const HERO = { flame: ['dealt', 1.15], tide: ['heal', 1.75], stone: ['taken', 0.85], gale: ['speed', 1.12] }[faction]
const MODE = env.MODE || 'duel'
const part = (p) => !env.PART || env.PART === p
const SPOT = { x: 12.5, z: -4.5 }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}:`, what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: env.PHONE === 'up' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : env.PART === 'duel' && !env.SHOT ? { width: 480, height: 270 } : { width: 960, height: 600 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, quality, blessed, mode, practice]) => {
    if (localStorage.getItem('elemental-bases-save-v1')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    const foe = f === 'tide' ? 'fire' : 'water'
    localStorage.setItem('eb_match', JSON.stringify({ map: mode === 'duel' ? 'ruined-plain' : undefined, mode, teams: 'ffa', duel: { foe, rounds: 3, standoff: false, dojo: practice ? 'stand' : null } }))
    if (blessed) localStorage.setItem('elemental-bases-blessing-v1', f)
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.PART === 'duel' ? 'low' : 'medium', env.PART === 'duel', MODE, !!env.PRACTICE])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const held = () => page.evaluate(() => localStorage.getItem('elemental-bases-blessing-v1'))
  const note = () => page.evaluate(() => document.querySelector('.ebfm-say')?.textContent ?? '')
  const open = async () => {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'medium' }) }, faction)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => {
      window.__bastions.cityHold(true)
      for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden'
    })
  }
  const run = (s, draw = false) => page.evaluate(([t, d]) => window.__bastions.cityRun(t, d), [s, draw])
  // on the plaza's side of it, looking at it
  const near = (gap) => page.evaluate(([s, g]) => {
    const l = Math.hypot(s.x, s.z - 2)
    const [ux, uz] = [-s.x / l, (2 - s.z) / l]
    window.__bastions.cityWarp(s.x + ux * (2.2 + g), s.z + uz * (2.2 + g), Math.atan2(-ux, -uz))
  }, [SPOT, gap])
  if (env.OUT || part('city')) await open()

  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    const shot = async (n) => {
      await run(0.05, true)
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}.jpg`), type: 'jpeg', quality: 88 })
    }
    await near(5)
    for (const time of ['midday', 'night']) {
      await page.evaluate((t) => window.__bastions.cityTime(t), time)
      await page.evaluate(([s]) => window.__bastions.cityView([s.x - 13, 3.4, s.z - 1.5], [s.x, 5, s.z]), [SPOT])
      await run(0.4)
      await shot(time)
    }
    await page.evaluate(() => window.__bastions.cityTime('goldenHour'))
    await page.evaluate((s) => window.__bastions.cityView([s.x - 4.2, 2.4, s.z + 3.6], [s.x, 2.6, s.z]), SPOT)
    await shot('close')
    await page.evaluate(() => window.__bastions.cityView(null))
    await near(1)
    await run(0.4)
    await page.evaluate(() => document.querySelector('.ebwk-prompt, [class*=prompt]')?.click())
    await run(0.3)
    await shot('player')
    console.log(errors.join('\n'))
    await browser.close()
    return
  }
  const prompt = () => page.evaluate(() => { const p = document.querySelector('.ebct-root .ebwk-prompt'); const r = p?.getBoundingClientRect(); return p && r.width && !p.hidden ? { text: p.textContent, h: r.height } : null })
  const leave = async () => {
    await page.evaluate(() => window.__bastions.closeCity())
    await page.waitForFunction(() => !document.querySelector('.ebct-root'), null, { polling: 100 })
  }

  // ---- the city
  /** The line lies wholly on the page, and on nothing that can be read or pressed. */
  const clear = async (where) => {
    await page.waitForTimeout(400)
    if (env.SHOT) await page.screenshot({ path: env.SHOT, type: 'jpeg', quality: 88 })
    const r = await page.evaluate(() => {
      const line = document.querySelector('.ebfm-say')
      const b = line.getBoundingClientRect()
      const hit = [...document.querySelectorAll('body *')].filter((e) => !line.contains(e)
        && (e.tagName === 'BUTTON' || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
        && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).filter((e) => {
        const o = e.getBoundingClientRect()
        const seen = o.width && document.elementsFromPoint(Math.min(innerWidth - 1, Math.max(0, o.x + o.width / 2)), Math.min(innerHeight - 1, Math.max(0, o.y + o.height / 2))).length
        return seen && o.left < b.right && o.right > b.left && o.top < b.bottom && o.bottom > b.top
      }).map((e) => `${e.tagName}#${e.id}.${e.className} ${e.textContent.trim().slice(0, 30)}`)
      return { on: line.classList.contains('on'), box: [b.left, b.top, b.right, b.bottom].map(Math.round), inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, hit }
    })
    say(`the line covers nothing ${where}`, r.on && r.inside && !r.hit.length, JSON.stringify(r))
  }

  if (part('city')) {
    for (const view of ['city', 'outpost']) {
      await page.click(`.ebct-views [data-do="${view}"]`)
      await near(1)
      await run(0.3)
      const p = await prompt()
      say(`${view}: the prompt is there`, !!p && /: take /.test(p.text) && p.h >= 44, JSON.stringify(p))
    }
    await near(6)
    await run(0.2)
    say('and not from further away', !/take/.test((await prompt())?.text ?? ''))
    await near(1)
    await run(0.3)
    say('nothing is held yet', (await held()) === null)
    // a real finger, or a real click
    const box = await page.locator('.ebct-root .ebwk-prompt').boundingBox()
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
    await (env.PHONE ? page.touchscreen.tap(cx, cy) : page.mouse.click(cx, cy))
    await run(0.2, true)
    say('one tap blesses', (await held()) === faction && /next duel/.test(await note()), await note())
    say('and the prompt says so', /^Blessed/.test((await prompt())?.text.trim() ?? ''), JSON.stringify(await prompt()))
    await clear('in the city')
    await leave()
  }

  // ---- a duel
  if (part('duel')) {
    const duel = async () => {
      await page.evaluate((el) => window.__bastions.menuSide(el), { flame: 'fire', tide: 'water', stone: 'earth', gale: 'air' }[faction])
      await page.click('.ebq-start')
      await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
      const before = await held()
      await page.evaluate(() => window.__bastions.skipIntro())
      await page.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { polling: 100 })
      await page.waitForTimeout(300)
      return { before, max: await page.evaluate(() => window.__bastions.snapshot().player.hp), edge: env.BUILT ? null : await page.evaluate(async () => (await import('/src/bases/integration/stage2/index.ts')).stage2.edge) }
    }
    const quit = async () => {
      await page.evaluate(() => { window.__bastions.pause(true); window.__bastions.pauseAction('quit') })
      await page.waitForFunction(() => window.__bastions.snapshot().state === 'menu', null, { polling: 100 })
    }
    const [what, much, health] = MODE === 'trial2' ? ['health', 1.15, 1.15] : [...HERO, { flame: 1.05, tide: 1.1, stone: 1.05, gale: 1 }[faction]]
    const one = await duel()
    if (env.PRACTICE) {
      say('practice leaves it for a real duel', (await held()) === faction && (env.BUILT || one.edge === null))
      await browser.close()
      process.exit(bad ? 1 : 0)
    }
    say('it is the duel that was asked for', (await page.evaluate(() => window.__bastions.snapshot().mode)) === MODE)
    say('a duel starts with it', one.before === faction && (env.BUILT || Math.abs(one.edge[what] - much) < 1e-9), JSON.stringify(one))
    say('it is used up, and said', (await held()) === null && /more|faster|less/.test(await note()), await note())
    await clear('in the duel')
    await quit()
    const two = await duel()
    say('the next duel is plain again', env.BUILT || two.edge === null)
    say('the health it gave was real', Math.abs(one.max / two.max - health) < 1e-6, `${one.max} / ${two.max}`)
    await quit()
  }

  // ---- a defense
  if (part('defend')) {
    await open()
    await near(1)
    await run(0.3)
    await page.keyboard.press('KeyE')
    await run(0.3)
    say('E blesses too', (await held()) === faction)
    await page.click('.ebct-views [data-do="defend"]')
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
    await page.waitForTimeout(300)
    say('standing on the walls keeps it', (await held()) === faction)
    // (the raid is weighed on its own object; a plain raid has none of these)
    const laid = () => page.evaluate(() => { const d = window.__bastions.cityRaid(); return [[d.raid, 'hurt'], [d.city, 'hitWall'], [d.city, 'update']].filter(([o, k]) => Object.hasOwn(o, k)).map(([, k]) => k).join() })
    const want = { flame: 'hurt', tide: 'update', stone: 'hitWall', gale: 'hurt' }[faction]
    say('the raid is blessed', (await laid()) === want, await laid())
    await page.keyboard.press('KeyN')
    for (let i = 0; i < 40 && (await held()); i++) { await run(1); await page.waitForTimeout(50) }
    say('used up when they come', (await held()) === null && (await page.evaluate(() => window.__bastions.cityRaid().raid.wave)) === 1, await note())
    await clear('on the walls')
    say('and still at work', (await laid()) === want)
    await page.click('.ebct-views [data-do="outpost"]')
    await page.waitForTimeout(300)
    await near(1)
    await run(0.3)
    say('back on the plaza it can be taken again', /: take /.test((await prompt())?.text ?? ''), JSON.stringify(await prompt()))
    await leave()
  }

  say('no errors', !errors.length, [...new Set(errors)].slice(0, 6).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

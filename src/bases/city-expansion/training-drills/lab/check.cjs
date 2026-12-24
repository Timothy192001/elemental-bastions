// The drills in the real walkable city, in a real page. Needs `npm run dev`. PASS / FAIL: the door, each drill played and
// drawn, real keys and taps, the result and its pay, what is on screen at every size, and that nothing is left behind.
// env: FACTION (flame), ONLY=keys | touch, PORT (47321), OUT=<folder> for pictures
const { chromium } = require('playwright')
const env = process.env
const faction = env.FACTION || 'flame'
const SIZES = [[1280, 800], [844, 390], [667, 375], [390, 844], [320, 568]]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, ok ? '' : more) }

async function open(browser, o) {
  const page = await browser.newPage(o)
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/training-drills/lab/?faction=${faction}`)
  await page.waitForFunction(() => window.lab, null, { polling: 200 })
  await page.evaluate(() => { window.lab.hold = true; window.lab.door() })
  const shot = async (name) => { if (env.OUT) await page.screenshot({ path: `${env.OUT}/${faction}-${name}.jpg`, type: 'jpeg', quality: 84 }) }
  /** What sticks out of the page, and which buttons are small or lie over another. */
  const fits = () => page.evaluate(() => {
    const out = []
    const shown = [...document.querySelectorAll('.ebdr-root *')].filter((e) => e.offsetWidth && !e.closest('svg') && !e.closest('.ebdr-track') && !e.matches('.ebdr-word'))
    for (const e of shown) {
      const r = e.getBoundingClientRect()
      const panel = e.closest('.ebdr-panel')
      if (r.left < -0.5 || r.right > innerWidth + 0.5 || (!(panel && panel !== e) && (r.top < -0.5 || r.bottom > innerHeight + 0.5))) out.push(`${e.className || e.tagName} off the page`)
    }
    const bs = shown.filter((e) => e.tagName === 'BUTTON').map((e) => [e, e.getBoundingClientRect()])
    bs.forEach(([a, r], i) => {
      if (r.width < 43 || r.height < 43) out.push(`${a.textContent} small`)
      for (const [b, s] of bs.slice(i + 1)) if (r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1) out.push(`${a.textContent} over ${b.textContent}`)
    })
    return out
  })
  const sizes = async (what) => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.lab.run(1 / 60) })
      const f = await fits()
      say(`${what} at ${width}x${height}`, !f.length, f.join(', '))
      await shot(`${what}-${width}`)
    }
    await page.setViewportSize(o.viewport)
    await page.evaluate(() => window.lab.run(1 / 60))
  }
  return { page, errors, shot, sizes, info: () => page.evaluate(() => window.lab.drills.info()) }
}

async function keys(browser) {
  const { page, errors, shot, sizes, info } = await open(browser, { viewport: { width: 1280, height: 800 } })
  say('the door says so', (await page.textContent('.ebwk-prompt')) === 'Practice drills')
  await shot('door')
  await page.keyboard.down('KeyE')
  await page.evaluate(() => window.lab.run(0.1))
  await page.keyboard.up('KeyE')
  say('E opens the drills', (await info()).open)
  await page.evaluate(() => window.lab.run(1))
  await sizes('picker')
  for (const drill of ['combo', 'abilities', 'flips']) {
    await page.evaluate((d) => window.lab.drills.start(d, 'adept', 11), drill)
    await page.evaluate((s) => window.lab.play(s), 4.35)
    await shot(`${drill}-1`)
    await page.evaluate((s) => window.lab.play(s), drill === 'flips' ? 3.15 : 0.35)
    await shot(`${drill}-2`)
    const s = await info()
    say(`${drill} played on the beat`, s.streak > 0 && s.counts.late + s.counts.wrong + s.counts.early === 0, JSON.stringify(s))
    if (drill === 'flips') say('the hero really flips', !s.stage.grounded && s.stage.y > 1, JSON.stringify(s.stage))
    await sizes(drill)
    await page.evaluate(() => window.lab.play(60))
    say(`${drill} ends in its result`, (await info()).showing === 'result')
    if (drill === 'combo') await sizes('result')
    else await shot(`${drill}-result`)
  }
  const purse = await page.evaluate(() => JSON.parse(localStorage.getItem('elemental-bases-drills-v1')))
  say('three S drills are paid within the day', purse.paid.gold === 90 && purse.paid.essence === 12, JSON.stringify(purse.paid))
  await page.evaluate(() => { window.lab.drills.start('combo', 'novice', 1); window.lab.play(60, 0.4) })
  say('a poor drill pays nothing', /Grade C or better/.test(await page.textContent('.ebdr-gain')))
  // real keys: hold the way, then Space, on the beat
  const flip = async (key) => {
    await page.evaluate(() => { window.lab.drills.start('flips', 'novice', 1); window.lab.run(3) })
    for (let i = 0; i < 3; i++) {
      if (i === 2) await page.keyboard.down(key)
      await page.keyboard.press('Space')
      await page.evaluate(() => { const n = window.lab.drills.info(); window.lab.run(Math.max(0, n.next.at - n.t)) })
      if (i === 2) await page.keyboard.up(key)
    }
    await page.evaluate(() => window.lab.run(0.1))
    return info()
  }
  const back = await flip('KeyS')
  say('S and Space flip backwards', back.stage.flipDir === 'back' && back.counts.perfect + back.counts.good === 3, JSON.stringify(back))
  say('A and Space flip to the left', (await flip('KeyA')).stage.flipDir === 'left')
  await page.evaluate(() => { window.lab.drills.start('combo', 'novice', 1); window.lab.run(3) })
  await page.keyboard.press('KeyJ')
  say('J is a punch', (await info()).counts.perfect + (await info()).counts.good === 1)
  await page.evaluate(() => { window.lab.drills.start('abilities', 'novice', 1); window.lab.run(3) })
  await page.keyboard.press(`Digit${(await info()).next.ask.slot + 1}`)
  say('its number key is the move', (await info()).streak === 1)
  await page.keyboard.press('Escape')
  say('Escape stops the drill', (await info()).showing === 'picker')
  await page.keyboard.press('Escape')
  say('Escape again leaves', !(await info()).open)
  const after = await page.evaluate(() => { window.lab.run(0.3); return { page: document.querySelectorAll('[class^="ebdr-"]').length, scene: !!window.lab.hero.root.parent.getObjectByName('training-drills'), prompt: document.querySelector('.ebwk-prompt').hidden } })
  say('leaves nothing behind, and the walk goes on', after.page === 0 && !after.scene, JSON.stringify(after))
  await shot('left')
  say('no errors on the page', !errors.length, errors.join(' | '))
  await page.close()
}

async function touch(browser) {
  const { page, errors, shot, sizes, info } = await open(browser, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  await page.tap('.ebwk-prompt')
  await page.evaluate(() => window.lab.run(1))
  say('a tap opens the drills', (await info()).open)
  await page.tap('[data-do="start:abilities"]')
  await page.evaluate(() => window.lab.run(3))
  await page.tap(`[data-press="${(await info()).next.ask.slot}"]`)
  say('its button is the move', (await info()).streak === 1)
  await sizes('touch-abilities')
  await page.tap('[data-do=stop]')
  await page.tap('[data-do="start:combo"]')
  await page.evaluate(() => window.lab.run(3))
  await page.tap('[data-press=punch]')
  say('Punch is a punch', (await info()).streak === 1)
  await sizes('touch-combo')
  await page.tap('[data-do=stop]')
  await page.tap('[data-do="start:flips"]')
  // two thumbs: the left holds back, the right jumps
  const cdp = await page.context().newCDPSession(page)
  const jump = await page.locator('[data-press=jump]').boundingBox()
  const thumb = { x: 150, y: 250, id: 1 }
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await page.evaluate(() => window.lab.run(3))
  await send('touchStart', [thumb])
  thumb.y = 330
  await send('touchMove', [thumb])
  for (let i = 0; i < 3; i++) {
    const right = { x: jump.x + 40, y: jump.y + 40, id: 2 }
    await send('touchStart', [right])
    await send('touchEnd', [right])
    if (i === 1) await shot('touch-flip')
    await page.evaluate(() => { const n = window.lab.drills.info(); window.lab.run(Math.max(0, n.next.at - n.t)) })
  }
  await send('touchEnd', [thumb])
  const s = await info()
  say('stick and Jump flip backwards', s.stage.flipDir === 'back' && s.counts.wrong + s.counts.early + s.counts.late === 0, JSON.stringify(s))
  await sizes('touch-flips')
  say('no errors on the phone page', !errors.length, errors.join(' | '))
  await page.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all([env.ONLY !== 'touch' && keys(browser), env.ONLY !== 'keys' && touch(browser)])
  await browser.close()
  process.exit(bad ? 1 : 0)
})()

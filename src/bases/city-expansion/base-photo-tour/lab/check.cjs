// The photo mode in a real page: what it hides, what the hands do, the picture, and that nothing is left behind.
// npm run dev, then: node src/bases/city-expansion/base-photo-tour/lab/check.cjs   (SHOTS=<folder> keeps pictures)
const { chromium } = require('playwright')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')

const URL_ = `http://127.0.0.1:${process.env.PORT ?? 47321}/src/bases/city-expansion/base-photo-tour/lab/?auto=0&shadows=0`
const SIZES = [
  { name: 'phone', faction: 'tide', viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
  { name: 'upright', faction: 'gale', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  { name: 'desktop', faction: 'flame', viewport: { width: 1280, height: 800 } },
]
let bad = 0
const run = (p, s) => p.evaluate((t) => window.lab.run(t), s)

async function check(browser, { name, faction, ...size }) {
  const ok = (what, yes, more = '') => {
    if (!yes) bad++
    console.log(`${yes ? 'PASS' : 'FAIL'} ${name}: ${what}${yes ? '' : ` ${JSON.stringify(more)}`}`)
  }
  const page = await browser.newPage(size)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const shot = async (n) => process.env.SHOTS && (await page.screenshot({ path: join(process.env.SHOTS, `${name}-${n}.png`) }))
  await page.goto(`${URL_}&faction=${faction}${name === 'desktop' ? '&save=1' : ''}`)
  await page.waitForFunction(() => window.lab?.ready, null, { timeout: 90000 })
  await run(page, 0.05)
  const [w, h] = [size.viewport.width, size.viewport.height]
  const seen = (sel) => page.evaluate((s) => !!document.querySelector(s)?.getClientRects().length, sel)
  const pose = () => page.evaluate(() => window.lab.pose())
  const state = () => page.evaluate(() => window.lab.photo.state)
  const buttons = () => page.evaluate(() => {
    const b = document.querySelector('.ebpt-bar')
    return !!b && !b.classList.contains('ebpt-off')
  })
  const before = await pose()
  const page0 = await page.evaluate(() => document.documentElement.outerHTML)

  await page.click('#open')
  ok('opens on the free camera', (await state()) === 'free')
  await run(page, 0.05)
  const first = await pose()
  ok('without moving the camera', first.slice(0, 7).every((v, i) => Math.abs(v - before[i]) < 0.02), [first, before])
  await page.evaluate(() => {
    const t = document.createElement('div')
    t.id = 'late'
    t.textContent = 'A late toast'
    document.body.append(t)
  })
  ok('the HUD, its neighbours and a late toast are hidden', !(await seen('#hud')) && !(await seen('#inner')) && !(await seen('#late')) && (await seen('#view')))
  await page.evaluate(() => document.getElementById('late').remove())
  const boxes = await page.$$eval('.ebpt-btn', (all) => all.map((b) => b.getBoundingClientRect().toJSON()))
  ok('its buttons are 44 px and on the screen', boxes.length === 4 && boxes.every((b) => b.height >= 44 && b.left >= 0 && b.right <= w && b.bottom <= h), boxes)

  await page.mouse.move(w / 2, h / 2)
  await page.mouse.down()
  await page.mouse.move(w / 2 + 120, h / 2 + 10, { steps: 4 })
  await page.mouse.up()
  await page.mouse.wheel(0, 400)
  await run(page, 0.8)
  const turned = await pose()
  ok('a drag and the wheel turn it', Math.hypot(turned[0] - first[0], turned[2] - first[2]) > 2)
  await shot('free')

  await page.keyboard.down('w')
  await page.keyboard.press('h')
  ok('H hides the buttons', !(await buttons()))
  await page.keyboard.up('w')
  await page.mouse.click(w / 2, h / 3)
  ok('a tap brings them back', await buttons())
  const heard = await page.evaluate(() => window.lab.heard)
  // (the pointer that pressed the lab's own button does not count)
  ok('the game hears no press, and every release', !heard.some((e) => e.startsWith('down')) && heard.includes('up KeyW') && heard.filter((e) => e === 'pointer').length === 1, heard)

  await page.click('.ebpt-btn:has-text("Play tour")')
  await run(page, 1)
  ok('the tour plays', (await state()) === 'tour' && (await page.textContent('.ebpt-place')) === 'War Gate')
  await shot('tour')
  await run(page, 1.5)
  ok('its buttons go by themselves', !(await buttons()))
  await page.mouse.click(w / 2, h / 3)
  ok('and come with a tap, the tour going on', (await buttons()) && (await state()) === 'tour')
  await page.setViewportSize({ width: h, height: w })
  await run(page, 0.05)
  const mid = await pose()
  await page.setViewportSize({ width: w, height: h })
  await page.mouse.move(w / 2, h / 2)
  await page.mouse.down()
  await page.mouse.move(w / 2 + 14, h / 2, { steps: 2 })
  await page.mouse.up()
  await run(page, 1 / 60)
  const taken = await pose()
  ok('a drag takes over where the tour is', (await state()) === 'free' && Math.hypot(...[0, 1, 2].map((i) => taken[i] - mid[i])) < 1, [mid, taken])

  if (name === 'desktop') {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('.ebpt-btn:has-text("Take photo")')])
    ok('a picture is saved', /^flame-bastion-\d{8}-\d{6}\.png$/.test(file.suggestedFilename()), file.suggestedFilename())
  } else {
    await page.click('.ebpt-btn:has-text("Take photo")')
    await page.waitForFunction(() => window.lab.snaps.length === 1)
    const pic = await page.evaluate(async () => {
      const { png } = window.lab.snaps[0]
      const b = await createImageBitmap(png)
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d')
      c.drawImage(b, 0, 0)
      const d = c.getImageData(0, 0, b.width, b.height).data
      const tones = new Set()
      for (let i = 0; i < d.length; i += 404) tones.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4))
      const v = document.getElementById('view')
      return { type: png.type, same: b.width === v.width && b.height === v.height, tones: tones.size }
    })
    ok('a picture is taken: a PNG of the whole canvas, not a blank one', pic.type === 'image/png' && pic.same && pic.tones > 40, pic)
  }

  await page.keyboard.press('Escape')
  const after = await pose()
  ok('Esc leaves, the camera exactly as it was', (await state()) === 'off' && after.every((v, i) => v === before[i]), [before, after])
  ok('nothing is left on the page', (await page.evaluate(() => document.documentElement.outerHTML)) === page0)
  ok('the HUD and the focus are back', (await seen('#hud')) && (await seen('#inner')) && (await page.evaluate(() => document.activeElement?.id)) === 'open')
  await page.keyboard.press('w')
  ok('the game hears its keys again', (await page.evaluate(() => window.lab.heard)).includes('down KeyW'))
  const said = await page.evaluate(() => {
    const { photo, said } = window.lab
    photo.enter({ tour: true })
    photo.enter()
    photo.exit()
    photo.exit()
    photo.dispose()
    photo.enter()
    return `${said} ${photo.state}`
  })
  ok('enter and exit are told once each', said === 'enter,exit,enter,exit off', said)
  ok('no errors', errors.length === 0, errors)
  await page.close()
}

void (async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all(SIZES.map((s) => check(browser, s).catch((e) => (bad++, console.log(`FAIL ${s.name}: ${e.message}`)))))
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exitCode = bad ? 1 : 0
})()

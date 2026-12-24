// The wardrobe in a real page, PASS / FAIL: live picks, undo, save and load, Escape, a missing gear file, sizes, leaks.
// Start `npm run dev`, then: node src/bases/city-expansion/hero-outfit-wardrobe/lab/check.cjs [out dir]
// env: FACTION (tide), SCREEN (desktop | phone | upright), PORT (47321)
const fs = require('fs')
const { chromium } = require('playwright')
const env = process.env
const out = process.argv[2]
const faction = env.FACTION || 'tide'
const name = env.SCREEN || 'desktop'
const SCREENS = { desktop: { width: 1280, height: 800 }, phone: { width: 844, height: 390 }, upright: { width: 390, height: 844 } }
const URL = `http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/hero-outfit-wardrobe/lab/`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', what, more)
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: SCREENS[name], ...(name === 'desktop' ? {} : { isMobile: true, hasTouch: true }) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404|ERR_FAILED/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  const start = async () => {
    await page.goto(URL)
    await page.waitForFunction(() => window.wardrobeLab)
    return page.evaluate((f) => { window.wardrobeLab.hold = true; document.getElementById('lab-bar').remove(); return window.wardrobeLab.load(f) }, faction)
  }
  const press = (key) => page.click(`[data-key="${key}"]`)
  const info = () => page.evaluate(() => window.wardrobeLab.info())
  const settled = (mantle) => page.waitForFunction((m) => window.wardrobeLab.info().mantle === m, mantle)
  const look = () => page.evaluate(() => { window.wardrobeLab.draw(); return document.querySelector('canvas').toDataURL('image/png') })
  // (`move` 0: the hero holds the pose, for pictures that are compared)
  const shot = async (n, move = 0.4) => {
    await page.evaluate((s) => { window.wardrobeLab.step(s); window.wardrobeLab.draw() }, move)
    // (headless Chromium leaves the canvas out of a screenshot when the sheet covers half of it: its own picture goes behind the panel)
    await page.evaluate(() => {
      const img = document.getElementById('lab-still') || document.body.appendChild(Object.assign(new Image(), { id: 'lab-still' }))
      img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none'
      img.src = document.querySelector('canvas').toDataURL()
      return img.decode()
    })
    if (out) fs.mkdirSync(out, { recursive: true }), await page.screenshot({ path: `${out}/${name}-${faction}-${n}.jpg`, type: 'jpeg', quality: 88 })
  }

  // ---- a device without the gear file: the dyes are worn, and the player is told
  await page.route('**/gear/*.glb*', (r) => r.abort())
  await start()
  await page.evaluate(() => window.wardrobeLab.open())
  await press('tab-mantle')
  await press('mantle-cape')
  await page.waitForFunction(() => document.querySelector('.ebwo-foot p').textContent !== '')
  say('a missing cape is told', /could not be loaded/.test(await page.textContent('.ebwo-foot p')), await page.textContent('.ebwo-foot p'))
  await page.keyboard.press('Escape')
  await page.unroute('**/gear/*.glb*')

  await start()
  await page.evaluate(() => { window.wardrobeLab.open() })
  const plain = await look()
  await shot('outfits', 0)
  const seen = await page.evaluate(() => {
    const p = document.querySelector('.ebwo-root').getBoundingClientRect(), sheet = p.left <= 0
    const free = { right: sheet ? innerWidth : p.left, bottom: sheet ? p.top : innerHeight }
    const at = window.wardrobeLab.place()
    return { ok: at.every((q) => q.x > 0 && q.x < free.right && q.y > 0 && q.y < free.bottom), at, free }
  })
  say('the whole hero stands beside the panel', seen.ok, JSON.stringify(seen))
  say('nothing to save yet', await page.isDisabled('[data-key="save"]') && await page.isDisabled('[data-key="undo"]'))

  // ---- seen from behind: the button, and a drag
  const facing = () => page.evaluate(() => { window.wardrobeLab.settle(); return Math.cos(window.wardrobeLab.hero().root.rotation.y) })
  await press('turn')
  say('turns around', (await facing()) < -0.99)
  await press('turn')
  say('and back', (await facing()) > 0.99)
  await page.mouse.move(60, 200)
  await page.mouse.down()
  await page.mouse.move(160, 200, { steps: 4 })
  await page.mouse.up()
  say('a drag turns the hero', Math.abs((await facing()) - Math.cos(1)) < 0.05)
  await page.mouse.down()
  await page.mouse.move(60, 200, { steps: 4 })
  await page.mouse.up()
  await facing()

  // ---- every tab: big enough to touch, nothing cut off sideways
  for (const tab of ['presets', 'fabric', 'metal', 'sash', 'mantle', 'crest']) {
    await press(`tab-${tab}`)
    const r = await page.evaluate(() => {
      const root = document.querySelector('.ebwo-root')
      const box = root.getBoundingClientRect()
      const list = [...root.querySelectorAll('button')].map((b) => ({ t: b.textContent, r: b.getBoundingClientRect(), wide: b.scrollWidth > b.clientWidth + 1 }))
      for (const e of root.querySelectorAll('.ebwo-title, .ebwo-title > *')) if (e.scrollWidth > e.clientWidth + 1) list.push({ t: e.textContent, r: e.getBoundingClientRect(), wide: true })
      return { n: list.length, small: list.filter((b) => b.r.height < 44 || b.r.width < 40).map((b) => b.t), out: list.filter((b) => b.wide || b.r.left < box.left - 1 || b.r.right > box.right + 1).map((b) => b.t), share: (box.width * box.height) / (innerWidth * innerHeight) }
    })
    say(`${tab}: sizes`, !r.small.length && !r.out.length && r.share <= 0.52, JSON.stringify(r))
  }

  // ---- live picks
  await press('tab-fabric')
  await press('fabric-moss')
  const moss = await look()
  say('a robe colour shows at once', moss !== plain && (await info()).outfit.fabric === 'moss')
  await shot('robe', 0)
  await press('tab-mantle')
  await press('mantle-captain')
  await settled('captain')
  await press('tab-crest')
  await press('crest-both')
  await shot('mix', 0)
  const mixed = await info()
  say('cape, plate and both crests are on', mixed.crests === 2 && mixed.meshes >= 6, JSON.stringify(mixed))
  say('the panel calls it a mix', (await page.textContent('.ebwo-title span')) === 'Your own mix')
  await press('undo')
  say('undo is the saved outfit again', (await look()) === plain && (await info()).mantle === 'none')

  // ---- save, load, Escape
  await press('tab-presets')
  const [id, preset] = await page.evaluate(() => { const b = document.querySelectorAll('.ebwo-opt')[3]; return [b.dataset.key, b.querySelector('b').textContent] })
  await press(id)
  await page.waitForFunction(() => { const i = window.wardrobeLab.info(); return i.mantle === i.outfit.mantle })
  await press('save')
  const saved = await page.evaluate(() => localStorage.getItem('elemental-bases-wardrobe-v1'))
  say('saved', JSON.parse(saved).outfits[faction] && (await page.textContent('[data-key="save"]')) === 'Saved', saved)
  await press('tab-sash')
  await press('sash-ember')
  await page.keyboard.press('Escape')
  say('Escape closes and takes back what was not saved', await page.isHidden('.ebwo-root') && JSON.stringify((await info()).outfit) === JSON.stringify(JSON.parse(saved).outfits[faction]))
  say('dressed again after a reload', (await start()) && JSON.stringify((await info()).outfit) === JSON.stringify(JSON.parse(saved).outfits[faction]), preset)
  await page.evaluate(() => { window.wardrobeLab.open() })
  await press('turn')
  await facing()
  await page.focus('[data-key="tab-presets"]')
  await shot('saved-back')
  await page.keyboard.press('ArrowRight')
  say('arrow keys walk the tabs', (await page.getAttribute('[data-key="tab-fabric"]', 'aria-selected')) === 'true')
  await page.evaluate(() => window.wardrobeLab.close())

  // ---- on the run, further off, again and again, and off for good
  await page.evaluate(() => { window.wardrobeLab.turn(2.2); window.wardrobeLab.run(1.1, 5) })
  await shot('run')
  const cycle = () => page.evaluate(async () => {
    const o = { fabric: 'slate', metal: 'steel', sash: 'wave', crest: 'both' }
    for (const mantle of ['cape', 'guard', 'guards', 'captain', 'none']) { await window.wardrobeLab.wear({ ...o, mantle }); window.wardrobeLab.draw() }
    return window.wardrobeLab.info()
  })
  const a = await cycle()
  const b = await cycle()
  say('changing clothes leaks nothing', a.geometries === b.geometries && a.programs === b.programs, `${a.geometries} shapes, ${a.programs} programs`)
  const quick = await page.evaluate(async () => {
    const o = { fabric: 'own', metal: 'own', sash: 'own', crest: 'none' }
    await Promise.all(['cape', 'guards', 'captain', 'none'].map((mantle) => window.wardrobeLab.wear({ ...o, mantle })))
    return window.wardrobeLab.info()
  })
  say('quick picks end in the last one', quick.mantle === 'none' && quick.meshes === 0)
  for (const level of [1, 2, 3, 0]) await page.evaluate((n) => { window.wardrobeLab.level(n); window.wardrobeLab.draw() }, level)
  const worn = await look()
  await page.evaluate(() => window.wardrobeLab.strip())
  say('without the wardrobe the robe is as tailored', (await look()) === worn)
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

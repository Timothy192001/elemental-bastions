// The loadouts in the running game (`npm run dev` first, freshly started): the row on the War Gate and in the Wardrobe, the
// sheet, what is on afterwards, the aura in the city, keys, boxes and page errors. PASS / FAIL.
// env: PORT (47321), FACTION (stone), VIEW=844x390 | 390x844 | 1280x800, OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const f = env.FACTION || 'stone'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height} ${f}: ${what}`, ok ? '' : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = width < 1000 ? { isMobile: true, hasTouch: true } : {}
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...phone })).newPage()
  page.setDefaultTimeout(150000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /THREE\.WebGLProgram|loadouts|aura/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript((f) => {
    if (localStorage.getItem('elemental-bases-save-v1')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({
      version: 1, items: { [`${f}-hero-weapon`]: { tier: 3, design: 'even' }, [`${f}-hero-bracers`]: { tier: 2, design: 'even' } },
      gear: { [`${f}-hero-weapon-2`]: 4 }, loadouts: { [f]: { weapon: `${f}-hero-weapon` } },
    }))
  }, f)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.hl = (await import('/src/features/hero-loadout-presets/register.ts')).default
    window.outfits = await import('/src/bases/city-expansion/hero-outfit-wardrobe/index.ts')
    window.st = (await import('/src/features/city-stations/register.ts')).default
  })

  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${width}-${f}-${n}.jpg`, type: 'jpeg', quality: 88 })
  }
  /** Buttons and headings that lie over each other, stick out or are too small for a finger. `scrolls`: may be off below. */
  const faults = (root, scrolls = false) => page.evaluate(([root, scrolls]) => {
    const out = []
    const seen = [...document.querySelectorAll(`${root} :is(button,h2,h3,dt,dd)`)].filter((e) => e.getClientRects().length && !e.closest('.ebwo-body'))
    const name = (e) => (e.getAttribute('aria-label') || e.textContent).slice(0, 26)
    const box = document.querySelector(root).getBoundingClientRect()
    for (const [i, a] of seen.entries()) {
      const r = a.getBoundingClientRect()
      if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.right > innerWidth + 0.5 || (!scrolls && (r.top < -0.5 || r.bottom > innerHeight + 0.5))) out.push(`out: ${name(a)}`)
      if (a.tagName === 'BUTTON' && r.height < 44) out.push(`small: ${name(a)}`)
      if (a.tagName === 'BUTTON' && a.scrollWidth > a.clientWidth + 1) out.push(`cut: ${name(a)}`)
      for (const b of seen.slice(i + 1)) {
        const s = b.getBoundingClientRect()
        if (!a.contains(b) && Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) out.push(`${name(a)} over ${name(b)}`)
      }
    }
    return out
  }, [root, scrolls])
  const fits = async (what, root, scrolls) => { const got = await faults(root, scrolls); say(what, !got.length, got) }
  /** What is stored: outfit, weapon, aura and the three places of the slot in use. */
  const now = () => page.evaluate((f) => {
    const s = JSON.parse(localStorage.getItem('elemental-bases-city-slots-v1') || 'null')
    const mine = s?.bases.find((b) => b.id === s.active).extras['hero-loadout-presets']?.[f]
    return { outfit: window.outfits.loadOutfit(f), weapon: window.__bastions.baseInfo().profile.loadouts[f]?.weapon, aura: mine?.aura, places: mine?.places }
  }, f)
  const chip = (n) => page.locator(`.ebhl-bar .ebhl-chip:nth-child(${n})`)
  const run = (s) => page.evaluate((s) => window.__bastions.cityRun(s), s)

  // ---- the War Gate, from the city
  await page.evaluate((f) => window.__bastions.openCity(f, { quality: 'low' }), f)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.hl.live, null, { polling: 200 })
  say('the War Gate opens', await page.evaluate(() => window.__bastions.openBase('war-gate')))
  await page.waitForSelector('.ebwg-root .ebhl-bar')
  await fits('the empty row has its place on the War Gate', '.ebwg-root', height > width)
  await chip(1).click()
  let s = await now()
  say('an empty place keeps what is on', s.places?.[0]?.weapon === `${f}-hero-weapon` && (await chip(1).getAttribute('aria-pressed')) === 'true', s)

  // ---- the sheet
  await page.locator('.ebhl-edit').click()
  await page.locator('[data-key="aura-mantle"]').click()
  say('an aura is chosen', (await now()).aura === 'mantle')
  await page.evaluate((f) => {
    window.outfits.saveOutfit(f, window.outfits.PRESETS[f][3].outfit)
    const key = 'elemental-bases-progress-v1'
    const p = JSON.parse(localStorage.getItem(key))
    p.loadouts[f].weapon = `${f}-hero-weapon-2`
    localStorage.setItem(key, JSON.stringify(p))
  }, f)
  await page.locator('[data-key="save-1"]').click()
  await fits('the sheet fits', '.ebhl-root')
  await shot('sheet')
  await page.locator('[data-key="save-2"]').click()
  await page.locator('[data-key="clear-2"]').click()
  say('clearing asks first', !!(await now()).places[2])
  await page.locator('[data-key="clear-2"]').click()
  s = await now()
  say('and then clears', s.places[2] === null && !!s.places[1], s)
  await page.keyboard.press('Escape')
  say('Escape closes the sheet and nothing else', await page.evaluate(() => document.querySelector('.ebhl-root').hidden && window.__bastions.baseInfo().building === 'war-gate' && document.activeElement.classList.contains('ebhl-edit')))

  // ---- one tap
  await fits('the full row has its place on the War Gate', '.ebwg-root', height > width)
  await shot('gate')
  await chip(1).click()
  s = await now()
  say('one tap puts all of it on', JSON.stringify([s.outfit, s.weapon, s.aura]) === JSON.stringify([s.places[0].outfit, s.places[0].weapon, 'none']), s)
  await page.keyboard.press('2')
  s = await now()
  say('and so does its number', JSON.stringify([s.outfit, s.weapon, s.aura]) === JSON.stringify([s.places[1].outfit, `${f}-hero-weapon-2`, 'mantle']), s)
  await page.keyboard.press('Escape')
  say('the gate\'s own Escape still works', await page.evaluate(() => window.__bastions.baseInfo().building === null))
  await page.evaluate(() => window.__bastions.closeBase())

  // ---- on the hero in the city
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.waitForTimeout(500)
  await run(1.2)
  const aura = () => page.evaluate(() => {
    for (const [hero, w] of window.hl.live.auras.on) return { seen: w.aura.group.visible, parts: w.aura.group.children.filter((o) => o.visible).length, off: w.aura.group.position.distanceTo(hero.root.position) }
    return null
  })
  let a = await aura()
  say('the aura is on the hero in the city', a?.seen && a.parts === 2 && a.off < 0.2, a)
  if (env.OUT) {
    await page.evaluate(() => {
      const [hero] = window.hl.live.auras.on.keys()
      const { x, y, z } = hero.root.position
      const t = hero.root.rotation.y + 0.45
      window.__bastions.cityView([x + Math.sin(t) * 3.4, y + 1.5, z + Math.cos(t) * 3.4], [x, y + 0.95, z])
      window.__bastions.cityRun(0.03, true)
    })
    await shot('city')
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  await page.evaluate(() => window.__bastions.cityHold(false))

  // ---- the Wardrobe
  await page.evaluate(() => window.st.live.open('wardrobe'))
  await page.waitForSelector('.ebwo-root .ebhl-bar')
  await fits('the row has its place in the Wardrobe', '.ebwo-root')
  await page.locator('.ebwo-tab').nth(3).click()
  await page.locator('[data-key="sash-soot"]').click()
  await chip(1).click()
  s = await now()
  const panel = await page.evaluate(() => ({ title: document.querySelector('.ebwo-title span').textContent, save: document.querySelector('.ebwo-save').textContent, tab: document.querySelector('[role=tab][aria-selected=true]').textContent }))
  say('one tap in the Wardrobe puts it on and keeps it', JSON.stringify([s.outfit, s.aura]) === JSON.stringify([s.places[0].outfit, 'none']) && panel.save === 'Saved' && panel.tab === 'Sash', { s, panel })
  await page.locator('[data-key="sash-soot"]').click()
  await chip(3).click()
  s = await now()
  say('an empty place keeps what the panel shows', s.places[2]?.outfit.sash === 'soot' && s.outfit.sash === 'soot', s)
  await chip(2).click()
  await page.waitForTimeout(2500)
  a = await page.evaluate(() => [...window.hl.live.auras.on.values()].map((w) => w.aura.group.visible))
  say('its aura shows in the room too', a.length === 2 && a[1], a)
  await shot('wardrobe')
  await page.locator('.ebhl-edit').click()
  await fits('the sheet with three fits', '.ebhl-root')
  await shot('sheet-full')
  await page.keyboard.press('Escape')
  say('Escape leaves the Wardrobe open', await page.evaluate(() => !!document.querySelector('.ebwo-root:not([hidden])')))
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.ebwo-root'))
  say('and then closes it, room, aura and all', await page.evaluate(() => window.hl.live.auras.count === 1 && !!window.__bastions.cityInfo()))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('nobody has an aura once the city is closed', await page.evaluate(() => window.hl.live.auras.count === 0))
  say('no errors', !errors.length, [...new Set(errors)])
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })

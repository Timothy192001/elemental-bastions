// The one-on-one HUD on a phone in the built game (`npm run build` first), PASS / FAIL: at rest, "Again", charging, a full
// Surge, everything that can stand there at once, and held; the real boxes of all that is drawn. About two minutes a mode.
// env: WHICH (duel, dojo, practice), SIDE (earth), SIZES (390x844,844x390), PORT (47810), ROOT (dist), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { serve } = require('../../../../tools/shots/phone-common.cjs')
const { WHICH = 'duel', SIDE = 'earth', SIZES = '390x844,844x390', PORT = 47810, ROOT, OUT } = process.env

/** in the page: whatever is drawn, as [name, box, is it a button] */
const measure = () => {
  const seen = (e) => {
    if (getComputedStyle(e).visibility === 'hidden') return false
    for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || +c.opacity < 0.05) return false }
    return true
  }
  const out = []
  for (const e of document.querySelectorAll('#hud *, #touch *')) {
    const b = e.closest('button')
    if (e.closest('svg') || (b && b !== e)) continue
    const c = getComputedStyle(e), r = e.getBoundingClientRect()
    if (r.width < 3 || r.height < 2 || r.right < 0 || r.bottom < 0 || r.x > innerWidth || r.y > innerHeight) continue
    if (r.width > innerWidth * 0.97 || r.height > innerHeight * 0.6) continue // (the layers themselves)
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())
    if (!(b || words || e.tagName === 'CANVAS' || c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none') || !seen(e)) continue
    out.push({ name: `${e.id || e.className || e.parentElement.className} "${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"`, x: r.x, y: r.y, w: r.width, h: r.height, button: !!b, home: !!e.querySelector('button') })
  }
  return out
}

;(async () => {
  const server = await serve(+PORT, ROOT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  let bad = 0
  page.on('pageerror', (e) => { bad++; console.log('FAIL', e.message) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[SIDE])
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const practice = WHICH === 'practice'
  await page.evaluate(([el, set]) => {
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
    void window.__bastions.startMode(el, set)
  }, [SIDE, { mode: practice ? 'trial2' : 'duel', map: practice ? 'tide-meadow' : 'ruined-plain', duel: { foe: SIDE === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: WHICH === 'duel' ? null : 'stand' } }])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  await page.evaluate(() => { const H = window.__bastions; H.skipIntro(); H.advanceSim(5, 1 / 30) })
  const frames = (n) => page.evaluate((n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f() }), n)
  const first = await page.evaluate(() => document.querySelector('#ebe-touch [data-move]').dataset.move)
  const STATES = {
    // (a foe that stands still, and the last state's stun over)
    rest: () => page.evaluate(() => { const H = window.__bastions; H.setHealth(1); H.stillFoes(999); H.advanceSim(4, 1 / 30) }),
    again: () => page.evaluate((id) => { const H = window.__bastions; H.trial2Force('me', id, true); H.advanceSim(0.45, 1 / 60) }, first),
    charging: async () => {
      await page.evaluate(() => window.__bastions.advanceSim(3, 1 / 30))
      const r = await (await page.$('#ebe-touch [data-move]')).boundingBox()
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] })
      await page.evaluate(() => window.__bastions.advanceSim(1.6, 1 / 60))
    },
    all: async () => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.evaluate(() => {
        window.__bastions.labSurge(300)
        document.querySelector('#ebb-challenge')?.removeAttribute('hidden')
        const say = (q, text, on = 'on') => { const e = document.querySelector(q); if (e) { e.textContent = text; e.closest('.ebkc,.ebe-note,.ebzu-say')?.classList.add(on) } }
        say('.ebkc span', 'Stone surge')
        say('.ebe-note', 'One pillar a jump: land first')
        const hits = document.querySelector('#ebco')
        if (hits) hits.style.opacity = 1
        document.querySelector('.ebus-gauge')?.classList.add('ebus-full')
      })
    },
    held: () => page.evaluate(() => { const H = window.__bastions; H.hurtPlayer(1, 30); H.advanceSim(0.05, 1 / 60) }),
  }
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  for (const size of SIZES.split(',')) {
    const [width, height] = size.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: width < height ? { top: 47, left: 0, right: 0, bottom: 34 } : { top: 0, left: 47, right: 47, bottom: 21 } })
    await page.waitForTimeout(800)
    for (const [name, go] of Object.entries(STATES)) {
      await go()
      await frames(2)
      if (name === 'rest') await page.waitForFunction(() => getComputedStyle(document.querySelector('#ebe-touch [data-move]')).opacity > 0.95, null, { timeout: 20000, polling: 100 }) // (the moves fade back in after a stun; a slow renderer takes seconds)
      const all = await page.evaluate(measure)
      if (OUT) await page.screenshot({ path: path.join(OUT, `${WHICH}-${SIDE}-${size}-${name}.jpg`), type: 'jpeg', quality: 88 })
      const say = []
      const at = (o) => `${o.name} [${[o.x, o.y, o.w, o.h].map(Math.round)}]`
      const buttons = all.filter((o) => o.button)
      if (buttons.length < (name === 'held' ? 4 : 10)) say.push(`only ${buttons.length} buttons are there`)
      for (const a of buttons) for (const b of all) {
        if (a === b || (b.home && !b.button) || (b.button && buttons.indexOf(b) < buttons.indexOf(a))) continue // (a panel holds its own button)
        const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
        if (w > 1 && h > 1) say.push(`${at(a)} / ${at(b)}`)
      }
      for (const b of buttons) if (b.x < -1 || b.y < 0 || b.x + b.w > width + 1 || b.y + b.h > height) say.push(`off the screen: ${at(b)}`)
      bad += say.length
      console.log(say.length ? 'FAIL' : 'PASS', WHICH, SIDE, size, name, `${buttons.length} buttons`)
      for (const t of say) console.log('     ', t)
    }
  }
  console.log(bad ? `FAIL: ${bad}` : 'PASS')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

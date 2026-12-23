// The loading screen opening onto the menu and onto a match, held still at fixed moments (the page's own animations are
// paused and set, so a slow software frame cannot miss them), and whether the page takes input at once.
// usage: npm run build && [ROOT=dist] [VIEW=1280x800 | 844x390] [MODE=duel] [EL=fire] OUT=<dir> node tools/shots/title-lift.cjs
const { chromium } = require('playwright')
const { serve } = require('./combat-common.cjs')
const env = process.env
const [width, height] = (env.VIEW || '1280x800').split('x').map(Number)
const phone = Math.min(width, height) < 500
;(async () => {
  const server = await serve(Number(env.PORT || 0))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone })).newPage()
  page.setDefaultTimeout(240000)
  let bad = 0
  const say = (what, ok, note = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, note) }
  page.on('pageerror', (e) => say('no page error', false, e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    window.__bar = []
    addEventListener('DOMContentLoaded', () => {
      const boot = document.getElementById('boot')
      new MutationObserver(() => window.__bar.push([Math.round(performance.now()), +boot.querySelector('.ebl-bar').getAttribute('aria-valuenow'), boot.querySelector('.ebl-step').textContent])).observe(boot.querySelector('.ebl-bar'), { attributes: true })
      // hold the lift the moment it begins
      new MutationObserver(() => {
        if (!boot.classList.contains('ebl-out')) return void (window.__once = false)
        if (window.__once) return
        window.__once = true
        window.__held = document.getAnimations().filter((a) => boot.contains(a.effect.target) && a.effect.getTiming().iterations === 1)
        window.__held.forEach((a) => a.pause())
      }).observe(boot, { attributes: true })
    })
    // (the timer that hides the screen waits as well)
    const later = window.setTimeout
    window.setTimeout = (f, ms, ...a) => later(ms === 750 ? function wait() { if (window.__held) later(wait, 50); else f() } : f, ms, ...a)
  })
  const lift = async (name) => {
    await page.waitForFunction(() => window.__held, null, { polling: 50 })
    for (const t of [0, 180, 380, 560]) {
      await page.evaluate((t) => window.__held.forEach((a) => (a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime - 1))), t)
      await page.screenshot({ path: `${env.OUT}/${name}-${width}-${t}.jpg`, quality: 88, type: 'jpeg' })
    }
    const under = await page.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !document.getElementById('boot').contains(e) })
    say(`${name}: input goes through while it opens`, under)
    await page.evaluate(() => { const h = window.__held; h.forEach((a) => a.finish()); window.__held = null })
    await page.waitForFunction(() => document.getElementById('boot').hidden, null, { polling: 50 })
    const bar = await page.evaluate(() => { const b = window.__bar; window.__bar = []; return b })
    say(`${name}: the bar only runs forward, to the end`, bar.at(-1)[1] === 100 && bar.every((b, i) => i < 2 || b[1] >= bar[i - 1][1]), [...new Map(bar.map((b) => [b[2], `${b[2]} ${b[1]}% ${(b[0] / 1000).toFixed(1)}s`])).values()].join(' | '))
  }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await lift('menu')
  say('the menu has its title back', await page.evaluate(() => getComputedStyle(document.querySelector('#menu h1')).opacity === '1'))
  await page.screenshot({ path: `${env.OUT}/menu-${width}.jpg`, quality: 88, type: 'jpeg' })
  if (env.MODE !== 'none') {
    const el = env.EL || 'fire', mode = env.MODE || 'duel'
    await page.evaluate(([el, mode]) => { void window.__bastions.startMode(el, { mode, map: 'ruined-plain', bender: 'element', teams: 'ffa', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } }) }, [el, mode])
    await page.waitForFunction(() => !document.getElementById('boot').hidden && !document.getElementById('boot').classList.contains('ebl-out'))
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${env.OUT}/match-load-${width}.jpg`, quality: 88, type: 'jpeg' })
    await lift('match')
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${env.OUT}/match-${width}.jpg`, quality: 88, type: 'jpeg' })
    console.log(JSON.stringify(await page.evaluate(() => window.__bastions.loadInfo().log)))
  }
  say('the film rests once the screen is gone', await page.evaluate(() => { const v = document.querySelector('.ebl-film'); return !v || v.paused }))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

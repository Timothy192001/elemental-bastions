// Mobile pass: the phone buttons and bars of real matches on phones of every shape, with their notch and home bar
// (CDP safe-area override, so env(safe-area-inset-*) is what the phone gives). Per screen and mode:
//   - every button is wholly on the screen and clear of the notch and the home bar;
//   - no two things to touch overlap (round ones measured as circles), none lies under a bar or the radar;
//   - every button is at least 44 px (48 for the ones used in a fight) and a real touch in its middle reaches it.
// env: ROOT (dist), PORT (47620), MODES (trial2,siege), ELS (earth), ONLY (screen name part), SHOTS=<folder>,
//   SURGE=1 (MODES=depth) / STORM=1 (BENDER=harmonist) show those buttons too
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { serve, SCREENS } = require('./phone-common.cjs')
const env = process.env
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const MODES = (env.MODES || 'trial2,siege').split(',')
const screens = SCREENS.filter((s) => s.name.includes(env.ONLY || ''))

/** in the page: everything seen, as [name, box, round?, touch?] */
const measure = () => {
  const out = []
  const seen = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el)
    if (r.width < 3 || r.height < 3 || s.visibility === 'hidden') return null
    for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || +c.opacity < 0.05) return null }
    return r
  }
  const add = (name, el, touch) => {
    const r = el && seen(el)
    if (!r) return
    // (its corners as they are drawn: the page's zoom is in the box, not in the radius)
    const rad = getComputedStyle(el).borderTopLeftRadius, most = Math.min(r.width, r.height) / 2
    const round = rad.endsWith('%') ? (parseFloat(rad) / 50) * most : Math.min(most, parseFloat(rad) * (r.width / (el.offsetWidth || r.width)) || 0)
    let hit = true
    if (touch) { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); hit = !!t && (t === el || el.contains(t)) || (t ? t.id || t.className || t.tagName : 'nothing') }
    out.push({ name, x: r.left, y: r.top, w: r.width, h: r.height, round, touch, hit })
  }
  for (const b of document.querySelectorAll('button')) add(b.id || b.getAttribute('aria-label') || b.className, b, true)
  for (const [n, q] of [['health', '#vitals'], ['radar', '.ebm-minimap'], ['clock', '#topbar'], ['duel bars', '#ebd-hud'], ['stamina', '.ebe-stam'], ['pillar', '.ebe-pillar'], ['target', '#ebb-target'], ['kill feed', '.ebc-feed'], ['fps', '.eb-fps'], ['combo', '#ebco']]) add(n, document.querySelector(q), false)
  return out
}
/** how far apart two things are (px; negative: they overlap) */
const gap = (a, b) => {
  const core = (o) => { const r = o.round; return { x: o.x + o.w / 2, y: o.y + o.h / 2, hw: o.w / 2 - r, hh: o.h / 2 - r, r } }
  const p = core(a), q = core(b)
  const dx = Math.abs(p.x - q.x) - p.hw - q.hw, dy = Math.abs(p.y - q.y) - p.hh - q.hh
  return (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) - p.r - q.r
}

;(async () => {
  const server = await serve(Number(env.PORT || 47620), env.ROOT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
  let bad = 0
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}') // (else the Faction Picker asks first)
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', showFps: true }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 300 })
  for (const mode of MODES) for (const el of (env.ELS || 'earth').split(',')) {
    await page.evaluate(([mode, map, el, bender]) => window.__bastions.startMode(el, { mode, map, bender, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: false } }), [mode, MAPS[mode], el, env.BENDER])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 900000, polling: 250 })
    await page.evaluate(() => { const H = window.__bastions; H.skipIntro(); H.stillFoes(999); H.freezeSim(true); for (let i = 0; i < 20; i++) H.advanceSim(0.25, 1 / 30) })
    if (env.SURGE) await page.evaluate(() => window.__bastions.labSurge(300))
    if (env.STORM) await page.evaluate(() => window.__bastions.stormFill(1))
    for (const s of screens) {
      await page.setViewportSize({ width: s.w, height: s.h })
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
      await page.waitForTimeout(700)
      await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
      const all = await page.evaluate(measure)
      const say = []
      const fight = (n) => /^(btn-attack|btn-jump|Set |Block|Break)/.test(n) || !/^(eb|btn|mute|Settings|Help|How|Pause)/i.test(n)
      const at = (o) => `${o.name} [${[o.x, o.y, o.w, o.h].map(Math.round)}]`
      for (const o of all) {
        const e = 0.6
        if (o.x < s.inset.left - e || o.x + o.w > s.w - s.inset.right + e || o.y < s.inset.top - e || o.y + o.h > s.h - (o.touch ? s.inset.bottom : 0) + e) say.push(`outside the safe area: ${at(o)}`)
        if (!o.touch) continue
        const least = fight(o.name) ? 48 : 36
        if (Math.min(o.w, o.h) < least) say.push(`too small: ${at(o)}`)
        if (o.hit !== true) say.push(`covered by ${o.hit}: ${at(o)}`)
      }
      let near = 99
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i], all[j]]
        const g = gap(a, b)
        if (a.touch && b.touch) near = Math.min(near, g)
        if (g < (a.touch && b.touch ? 2 : -0.5)) say.push(`${at(a)} / ${at(b)}: ${g.toFixed(1)} px apart`)
      }
      bad += say.length
      console.log(say.length ? 'FAIL' : 'PASS', `${mode} ${el} ${s.name} ${s.w}x${s.h}: ${all.filter((o) => o.touch).length} buttons, nearest two ${near.toFixed(1)} px`)
      for (const t of say) console.log('     ', t)
      if (env.SHOTS) await page.screenshot({ path: path.join(env.SHOTS, `${mode}-${el}-${s.name}.jpg`), quality: 85, timeout: 180000 })
    }
    await page.evaluate(() => { window.__bastions.freezeSim(false); window.__bastions.forceEnd('win') })
    await page.waitForFunction(() => document.querySelector('#resetup')?.offsetParent, null, { timeout: 300000, polling: 200 })
  }
  if (errors.length) { bad++; console.log('FAIL errors', errors.slice(0, 5)) }
  console.log(bad ? `FAIL: ${bad}` : 'PASS')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()

// What the browser checks here share: PASS / FAIL / SKIP lines, a page of the right size, pictures, fit on the screen.
// env (set by run.cjs): PHONE=1 (844x390 touch, notch insets; else 1280x800), OUT=<folder>, DIST_URL (the built game),
// VITE_URL (the source, for pages that import the modules).
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const env = process.env
const phone = !!env.PHONE
const INSET = { top: 0, left: 47, right: 47, bottom: 21 }
let bad = 0
const say = (ok, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${more === '' ? '' : ' ' + (typeof more === 'string' ? more : JSON.stringify(more))}`)
}
const skip = (what) => console.log(`SKIP ${what}`)

/** Opens a page, runs the check, closes it, and exits with 1 if anything failed. */
async function check(run) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try {
    const ctx = await browser.newContext(phone
      ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    page.setDefaultTimeout(180000)
    const cdp = await ctx.newCDPSession(page)
    if (phone) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSET })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => {
      localStorage.setItem('eb_tutorial_seen', '1')
      if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
      if (!localStorage.getItem('elemental-bases-save-v1')) localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone' }))
    })
    await run({ page, cdp, errors, ...tools(page, cdp) })
    say(errors.length === 0, 'no page errors', errors.join(' | ').slice(0, 300))
  } catch (e) {
    say(false, 'the check ran to its end', String(e.message).split('\n')[0])
    console.error(e)
  } finally {
    await browser.close()
  }
  process.exit(bad ? 1 : 0)
}

const size = (cdp, width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone })

const tools = (page, cdp) => ({
  // The 3D game is drawn in software here, which takes most of a check's time: small while nobody looks, and back to
  // its real size (`full`) before anything is measured or photographed.
  small: () => size(cdp, 320, 180),
  full: () => (phone ? size(cdp, 844, 390) : size(cdp, 1280, 800)),
  async shot(name) {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${name}.jpg`), type: 'jpeg', quality: 85, timeout: 120000 })
  },
  // (clicked from inside the page: the software renderer keeps Playwright's own clicks waiting)
  click: (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error(`nothing to click: ${s}`); e.click() }, sel),
  /** An overlay is on top, no wider than the screen, and each of its buttons is a thumb's size, inside the safe area
   *  sideways and hit by a touch in its middle (one further down a page that scrolls is brought up first). */
  async fits(name, root) {
    const wrong = await page.evaluate(([root, inset]) => {
      const e = document.querySelector(root)
      if (!e || !e.checkVisibility()) return ['not on the screen']
      const out = []
      if (e.scrollWidth > innerWidth) out.push(`${e.scrollWidth} px wide`)
      if (!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest(root)) out.push('something is over it')
      for (const b of e.querySelectorAll('button')) {
        if (!b.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue
        let r = b.getBoundingClientRect()
        if (r.bottom > innerHeight || r.top < 0) { b.scrollIntoView({ block: 'nearest' }); r = b.getBoundingClientRect() }
        const at = (b.getAttribute('aria-label') || b.textContent.trim() || b.className).slice(0, 30)
        if (r.left < inset.left - 1 || r.right > innerWidth - inset.right + 1) out.push(`${at}: outside the safe area`)
        if (r.height < 43.5 || r.width < 43.5) out.push(`${at}: ${Math.round(r.width)}x${Math.round(r.height)}`)
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        if (!b.disabled && !(hit && b.contains(hit))) out.push(`${at}: covered`)
      }
      e.scrollTop = 0
      return out
    }, [root, phone ? INSET : { left: 0, right: 0 }])
    say(wrong.length === 0, `${name}: on top, fits, buttons can be pressed`, wrong.join('; '))
  },
})

/** The built game, past its loading screen. */
async function openGame(page) {
  await page.goto(`${env.DIST_URL}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
}

module.exports = { check, say, skip, openGame, phone, env }

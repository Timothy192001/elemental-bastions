// Dev-only (MASTER_PLAN 5.5): the settings tabs, the colour-blind team colours, HUD size, camera distance / FOV.
// node settings-shot.cjs <w> <h> <outPrefix>
const { chromium } = require('playwright')
;(async () => {
  const [w, h, out] = process.argv.slice(2)
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +w, height: +h } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  // optional 4th argument: extra settings as JSON, e.g. '{"hudScale":1.25,"fieldOfView":17,"cameraDistance":1.3}'
  const extra = JSON.parse(process.argv[5] || '{}')
  await p.addInitScript((extra) => { localStorage.setItem('eb_tutorial_seen', '1'); if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true, ...extra })) } }, extra)
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  const frames = (n) => p.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="air"]')
  await p.click('.ebq-opt[data-key="mode:conquest"]')
  await p.click('.ebq-opt[data-key="teams:ffa"]')
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  await frames(10)
  await p.evaluate(() => window.__bastions.openSettings())
  const fits = []
  for (const tab of ['sound', 'controls', 'display', 'access']) {
    await p.click(`.ebs-tab[data-tab="${tab}"]`)
    const m = await p.evaluate(() => { const el = document.getElementById('ebs-settings-panel'); return { sh: el.scrollHeight, ch: el.clientHeight } })
    fits.push(`${tab} ${m.sh <= m.ch + 1 ? 'fits' : `scrolls ${m.sh}/${m.ch}`}`)
    await p.screenshot({ path: `${out}-tab-${tab}.png` })
  }
  console.log('tabs:', fits.join(', '))
  await p.click('.ebs-color-choice[data-colors="safe"]')
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('eb_settings'))
    return s.teamColors
  }).then((c) => console.log('stored teamColors', c))
  await p.evaluate(() => document.querySelector('.ebs-action-primary').click())
  await Promise.race([frames(20), new Promise((r) => setTimeout(r, 8000))])
  const sw = await p.evaluate(() => [...document.querySelectorAll('#corestrip .swatch')].map((s) => s.style.background).join(' | '))
  console.log('chip swatches', sw)
  await p.screenshot({ path: `${out}-safe.png` })
  console.log('hud zoom', await p.evaluate(() => getComputedStyle(document.getElementById('topbar')).zoom))
  console.log('errors', errors.length ? errors : 'none')
  await b.close()
})()

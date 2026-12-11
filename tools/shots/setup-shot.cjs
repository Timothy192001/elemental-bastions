// Dev-only: the match setup panel at a given size and team setup. node setup-shot.cjs <w> <h> <teams> <out.png>
// env MODE (default conquest; the mode card is picked first, then the bastion)
const { chromium } = require('playwright')
;(async () => {
  const [w, h, teams, out] = process.argv.slice(2)
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +w, height: +h } })
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1') })
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await require('./menu-step.cjs').toBastions(p, process.env.MODE || 'conquest')
  await p.click('#choices .choice[data-faction="fire"]')
  const teamOpt = p.locator(`.ebq-opt[data-key="teams:${teams}"]`)
  if (await teamOpt.isVisible()) await teamOpt.click()
  await p.click('.ebq-opt[data-key="class:vanguard"]')
  const box = await p.evaluate(() => {
    const r = document.querySelector('.ebq-setup').getBoundingClientRect()
    const s = document.querySelector('.ebq-start').getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, start: s.bottom, vh: innerHeight, scroll: document.querySelector('.ebq-setup').scrollHeight > document.querySelector('.ebq-setup').clientHeight + 1 }
  })
  console.log(JSON.stringify(box))
  await p.screenshot({ path: out })
  await b.close()
})()

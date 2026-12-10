// Army Builder (Fortress Siege 10.3) pictures and checks at the phone (844x390, touch) and desktop (1280x800)
// sizes. Needs `npm run dev` on 47321 (or PORT).   node tools/shots/army-builder.cjs [outDir]
// Checks: the panel fits without scrolling the page, keys typed never reach the page, sizes / dyes / share
// code / Use work and the design is stored.
const { chromium } = require('playwright')
const path = require('path')
const out = process.argv[2] || 'docs/master-plan'
const port = process.env.PORT || 47321
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1 }
;(async () => {
  const browser = await chromium.launch()
  for (const [name, vp, touch] of [['phone', { width: 844, height: 390 }, true], ['desktop', { width: 1280, height: 800 }, false]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => fail(`${name} pageerror ${e.message}`))
    await page.goto(`http://127.0.0.1:${port}/tools/army-lab/`)
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await page.waitForFunction(() => window.armyLab)
    await page.evaluate(() => window.armyLab.open())
    await page.waitForSelector('.ebv-modal')
    const fit = await page.evaluate(() => {
      const m = document.querySelector('.ebv-modal').getBoundingClientRect()
      const foot = document.querySelector('.ebv-foot').getBoundingClientRect()
      return { pageScroll: document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1, inside: m.top >= 0 && m.bottom <= innerHeight && m.left >= 0 && m.right <= innerWidth, footer: foot.bottom <= innerHeight, rows: document.querySelectorAll('.ebv-row').length, listScroll: (() => { const l = document.querySelector('.ebv-list'); return l.scrollHeight > l.clientHeight })() }
    })
    console.log(name, JSON.stringify(fit))
    if (fit.pageScroll || !fit.inside || !fit.footer) fail(`${name}: does not fit`)
    await page.screenshot({ path: path.join(out, `10.3-builder-${name}.jpg`), quality: 85 })
    // typing a name with WASD: nothing reaches the page
    await page.click('.ebv-row input[data-f="name"]', { clickCount: 3 })
    await page.keyboard.type('Wasd Wolves')
    if (await page.evaluate(() => window.armyLab.leaked)) fail(`${name}: keys leaked`)
    // a bigger vanguard squad and a champion: over budget, Use is off
    await page.click('.ebv-row:nth-child(2) [data-act="champion"]')
    await page.click('.ebv-row:nth-child(2) [data-act="more"]')
    await page.click('.ebv-row:nth-child(2) [data-act="more"]')
    const over = await page.evaluate(() => ({ pts: document.querySelector('.ebv-pts').textContent, use: document.querySelector('[data-act="use"]').disabled, msg: document.querySelector('.ebv-msg').textContent }))
    console.log(name, 'over', JSON.stringify(over))
    if (!over.use) fail(`${name}: Use should be off over budget`)
    await page.screenshot({ path: path.join(out, `10.3-builder-${name}-over.jpg`), quality: 85 })
    await page.click('.ebv-row:nth-child(2) [data-act="champion"]')
    await page.click('.ebv-row:nth-child(2) [data-act="less"]')
    await page.click('.ebv-row:nth-child(2) [data-act="less"]')
    // the dye picker
    await page.click('.ebv-row:nth-child(1) [data-act="dye0"]')
    await page.waitForSelector('.ebv-pop')
    await page.screenshot({ path: path.join(out, `10.3-builder-${name}-dyes.jpg`), quality: 85 })
    await page.click('.ebv-pop .ebv-sw:nth-child(11)')
    // the share code round trip into design 2
    const code = await page.evaluate(async () => { document.querySelector('[data-act="share"]').click(); await new Promise((r) => setTimeout(r, 50)); return document.querySelector('.ebv-share textarea').value })
    if (!code.startsWith('EBW1-')) fail(`${name}: no code`)
    await page.screenshot({ path: path.join(out, `10.3-builder-${name}-share.jpg`), quality: 85 })
    await page.keyboard.press('Escape')
    if (await page.$('.ebv-share')) fail(`${name}: Escape should close the share view first`)
    await page.click('.ebv-slots [data-slot="1"]')
    await page.click('[data-act="share"]')
    await page.fill('.ebv-share [data-paste]', code)
    await page.click('[data-act="load"]')
    // Use: stored and picked
    await page.click('[data-act="use"]')
    const after = await page.evaluate(() => ({ open: !!document.querySelector('.ebv-overlay'), label: window.armyLab.label(), stored: JSON.parse(localStorage.getItem('eb_warband')), done: window.armyLab.done.length, leaked: window.armyLab.leaked }))
    console.log(name, 'after', JSON.stringify({ open: after.open, label: after.label, designs: after.stored.designs.length, use: after.stored.use, first: after.stored.designs[after.stored.use].squads[0].name, dye: after.stored.designs[after.stored.use].squads[0].dyes, done: after.done, leaked: after.leaked }))
    if (after.open || after.stored.designs.length !== 2 || after.stored.use !== 1) fail(`${name}: Use did not store design 2`)
    if (after.stored.designs[1].squads[0].name !== 'Wasd Wolves' || after.stored.designs[1].squads[0].dyes[0] !== 10) fail(`${name}: edits lost through the code`)
    // Escape closes with nothing changed
    await page.evaluate(() => window.armyLab.open())
    await page.keyboard.press('Escape')
    if (await page.$('.ebv-overlay')) fail(`${name}: Escape did not close`)
    await ctx.close()
  }
  await browser.close()
  console.log(process.exitCode ? 'army-builder: FAILED' : 'army-builder: ok')
})()

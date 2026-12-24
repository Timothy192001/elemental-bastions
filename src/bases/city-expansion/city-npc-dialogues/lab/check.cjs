// The callouts in the real walkable city, in a real page. Needs `npm run dev`. PASS / FAIL: every station speaks, the pill
// keeps to its frame at every size, off the prompt, takes no touch, goes when a screen opens, and warns before a siege.
// env: FACTION (stone), PORT (47321), OUT=<folder> for pictures
const { chromium } = require('playwright')
const env = process.env
const faction = env.FACTION || 'stone'
const SIZES = [[1280, 800], [844, 390], [667, 375], [390, 844], [320, 568]]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/city-npc-dialogues/lab/?faction=${faction}`)
  await page.waitForFunction(() => window.lab, null, { polling: 200 })
  await page.evaluate(() => { window.lab.hold = true })
  const read = () => page.evaluate(() => {
    const pill = document.querySelector('.ebnc-pill')
    const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } }
    const p = box(pill)
    const prompt = document.querySelector('.ebwk-prompt')
    const q = prompt.hidden ? null : box(prompt)
    const under = document.elementFromPoint((p.l + p.r) / 2, (p.t + p.b) / 2)
    return {
      on: pill.classList.contains('on'), docked: pill.classList.contains('docked'), text: pill.textContent, kind: pill.dataset.kind, p,
      inside: p.l >= 9 && p.r <= innerWidth - 9 && p.t >= 52 && p.b <= innerHeight - 120,
      offPrompt: !q || p.r <= q.l || p.l >= q.r || p.b <= q.t || p.t >= q.b, passes: !pill.contains(under),
    }
  })
  const away = (s) => page.evaluate((t) => { window.lab.at(0, 17, Math.PI, 0.1); window.lab.callouts.update(t, { x: 500, z: 500 }, { matrixWorldInverse: null }) }, s)
  for (const id of ['blacksmith', 'marketplace', 'training', 'war-gate']) {
    await away(60)
    await page.evaluate((s) => {
      const st = window.lab.stations.find((q) => q.id === s)
      const v = st.voices[0]
      const x = s === 'war-gate' ? 0 : v.x - Math.sign(v.x) * 5
      const z = s === 'war-gate' ? 27.5 : v.z
      window.lab.at(x, z, s === 'war-gate' ? 0 : (Math.sign(v.x) * Math.PI) / 2, 0.8)
    }, id)
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))))
      await page.evaluate(() => window.lab.run(0.1))
      const s = await read()
      say(`${id} ${width}x${height}`, s.on && s.inside && s.offPrompt && s.passes, JSON.stringify(s))
      if (env.OUT && (width === 1280 || width === 844 || width === 320)) {
        await page.waitForTimeout(250)
        await page.screenshot({ path: `${env.OUT}/${faction}-${id}-${width}.jpg`, type: 'jpeg', quality: 84 })
      }
    }
  }
  await page.evaluate(() => { window.lab.flags.busy = true; window.lab.run(0.1) })
  say('goes when a screen opens', !(await read()).on)
  await page.evaluate(() => { window.lab.flags.busy = false; window.lab.run(6); window.lab.flags.siegeSoon = true; window.lab.run(0.2) })
  const s = await read()
  say('the captain warns of a siege', s.on && s.kind === 'siege', s.text)
  const n = await page.evaluate(() => { window.lab.callouts.dispose(); return document.querySelectorAll('[class^="ebnc-"]').length })
  say('leaves nothing behind', n === 0)
  say('no errors on the page', !errors.length, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()

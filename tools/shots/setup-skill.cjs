// The match setup with its four enemy skill levels, on a phone and a computer: every mode's panel fits, and each level
// can be picked. Needs the built game on 47321 (`npm start`). env: OUT=<folder> for pictures
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let bad = 0
  await Promise.all([[844, 390], [1280, 800]].map(async ([width, height]) => {
    const phone = width < 1000
    const p = await (await b.newContext(phone ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } })).newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
    await p.goto('http://127.0.0.1:47321/')
    await p.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 240000, polling: 200 })
    for (const mode of ['siege', 'conquest', 'stand', 'assault', 'duel', 'trial', 'trial2', 'depth']) {
      const r = await p.evaluate((m) => {
        window.__bastions.menuMode(m)
        const box = document.querySelector('.ebq-setup')
        const names = []
        for (const o of [...document.querySelectorAll('.ebq-opt[data-key^="skill:"]')].map((e) => e.dataset.key)) {
          const e = document.querySelector(`.ebq-opt[data-key="${o}"]`)
          e.click()
          const now = document.querySelector(`.ebq-opt[data-key="${o}"]`)
          names.push(now.textContent + (now.classList.contains('on') ? '*' : ''))
        }
        document.querySelector('.ebq-opt[data-key="skill:samurai"]')?.click()
        const s = document.querySelector('.ebq-start').getBoundingClientRect()
        const row = [...document.querySelectorAll('.ebq-opt[data-key^="skill:"]')].map((e) => e.getBoundingClientRect())
        return { names, scroll: box.scrollHeight > box.clientHeight + 1, start: Math.round(s.bottom), vh: innerHeight, oneLine: row.every((q) => Math.abs(q.top - row[0].top) < 2), wide: row.every((q) => q.right <= innerWidth), cut: [...document.querySelectorAll('.ebq-opt[data-key^="skill:"] span')].filter((e) => e.scrollWidth > e.clientWidth).length }
      }, mode)
      const ok = !r.scroll && r.start <= r.vh && r.wide && !r.cut && r.names.join() === 'Easy*,Medium*,Hard*,Master*'
      if (!ok) bad++
      console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, mode, JSON.stringify(r))
      if (process.env.OUT && (mode === 'siege' || mode === 'trial2')) await p.screenshot({ path: `${process.env.OUT}/setup-${mode}-${width}.png` })
    }
    if (errors.length) { bad++; console.log('FAIL page errors', errors) }
  }))
  await b.close()
  process.exit(bad ? 1 : 0)
})()

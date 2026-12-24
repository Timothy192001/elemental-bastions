// Pictures of the people through their lab (npm run dev first). env: FACTIONS=stone,flame VIEWS=row,side,city,talk SEED=1
// LOW=1 OUT=<folder> PORT=47321 W=1280 H=720
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const OUT = env.OUT || '/tmp/npc-life'
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all((env.FACTIONS || 'stone').split(',').map(async (f) => {
    const page = await browser.newPage({ viewport: { width: Number(env.W || 1280), height: Number(env.H || 720) } })
    page.setDefaultTimeout(120000)
    page.on('pageerror', (e) => console.log('ERROR', e.message))
    page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 400)))
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/npc-life/lab/?faction=${f}&seed=${env.SEED || 1}${env.LOW ? '&low' : ''}`)
    await page.waitForFunction(() => window.lab)
    const t = Date.now()
    await page.evaluate(() => { window.lab.hold(true); return window.lab.life.ready })
    console.log(f, 'bodies in', Date.now() - t, 'ms')
    const save = (name) => page.screenshot({ path: `${OUT}/${f}-${name}.jpg`, type: 'jpeg', quality: 88 })
    const acts = (env.ACTS || 'hammer,point,ledger,lookout,idle,talk,hips,greet,walk,ease').split(',')
    for (const v of (env.VIEWS || 'row').split(',')) {
      if (v === 'row' || v === 'side' || v === 'back') {
        await page.evaluate(([a, v, t]) => { window.lab.row(a, t, v === 'side' ? 1.2 : v === 'back' ? 3 : 0.25); window.lab.draw([0, 1.5, 11.5], [0, 1.0, 2], 42) }, [acts, v, Number(env.T || 0.95)])
        await save(v)
      }
      if (v === 'close') for (const i of (env.WHO || '0,1,2,3').split(',').map(Number)) {
        await page.evaluate(([a, i, t]) => { window.lab.row(a, t, 0.35, Number(0.3)); const n = window.lab.life.npcs.length; const x = (i - (n - 1) / 2) * 1.3; window.lab.draw([x + 0.2, 1.5, 4.3], [x, 1.15, 2], 42) }, [acts, i, Number(env.T || 0.95)])
        await save(`close-${i}`)
      }
      if (v === 'city') {
        await page.evaluate(() => { window.lab.run(6, [0, 9]); window.lab.draw([0, 1.8, 14], [0, 1.2, 0], 60) })
        await save(v)
      }
      if (v === 'talk') for (const id of (env.WHO || 'blacksmith,citizen-1').split(',')) {
        await page.evaluate((id) => {
          const [x, z] = window.lab.at(id)
          const p = [x * 0.93, z - 1.6]
          window.lab.run(0.5, p)
          window.lab.life.interactWithNpc(id)
          window.lab.run(2, p)
          window.lab.draw([p[0], 1.6, p[1]], [x, 1.35, z], 50)
        }, id)
        await save(`talk-${id}`)
        await page.evaluate(() => window.lab.life.endTalk())
      }
    }
    console.log(f, JSON.stringify(await page.evaluate(() => window.lab.info())))
    await page.close()
  }))
  await browser.close()
})()

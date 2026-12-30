// Hero camera in the production build. Run under the shared lock.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const side = env.SIDE || 'attacker'
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side} ${env.FOE || 'stone'}`, what, more) }

;(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROME_PATH, args: ['--disable-crashpad-for-testing','--disable-dev-shm-usage','--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 211, height: 98 }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  page.setDefaultTimeout(180000)
  console.log('Opening build')
  page.on('pageerror', e => console.log(e.message))
  page.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0,900)) })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/Siege landscape|THREE.WebGLProgram|THREE.WebGLShader/.test(m.text())) errors.push(m.text().slice(0, 1400)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, [env.EL || 'flame', env.QUALITY || 'medium'])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
    if (url.hostname !== 'battle.test' || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({status:404})
    return route.fulfill({path:file})
  })
  await page.goto('https://battle.test/')
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, e, f]) => void window.__bastions.startSiege(s, e, f), [side, env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo()?.cut && !window.__bastions.loadInfo().up, null, { polling: 200 })
  while (await B(() => document.body.dataset.state === 'intro')) { await B(() => window.__bastions.siegeSkip()); await frames(2) }
  await B(() => window.__bastions.freezeSim(true))
  const out = env.OUT || '/tmp/siege-landscape'
  fs.mkdirSync(out, {recursive: true})
  const info = await B(() => {
    const b = window.__bastions
    b.filmLook(true)
    const { scene } = b.debug()
    const group = scene.getObjectByName('Siege landscape')
    const ground = scene.getObjectByName('ground').children[0].material
    const field = b.siegeMatch().ground.field
    const z = (field.camp.maxZ + 6 + field.wall.faceZ) / 2
    const line = field.lanes.center.line
    const k = line.findIndex(p => p.z >= z)
    const a = line[k-1], c = line[k]
    const x = a.x + (z-a.z)*(c.x-a.x)/(c.z-a.z)
    return { camp:[0,field.camp.maxZ + 6], halfway:[x,z], group: group?.children.map(o=>[o.name,o.count]), key: ground.customProgramCacheKey(), tier:b.perfInfo().tier }
  })
  say('ground shader', info.key.includes('siege-march') === (side === 'attacker'), JSON.stringify(info))
  if (side === 'attacker') say('three batches', info.group?.length === 3)
  for (const [width, height] of [[844,390],[390,844]]) {
    await page.setViewportSize({ width, height })
    await frames(2)
    for (const name of ['camp', 'halfway', ...(width === 844 ? ['edge'] : [])]) {
      const stats = await B(([name, pos]) => {
        const b = window.__bastions
        const { scene, camera } = b.debug()
        b.warp(...pos)
        b.hold({ yaw: name === 'edge' ? 1.43 : 0 })
        b.playOut(0.72, 0.04)
        let draws = 0
        const group = scene.getObjectByName('Siege landscape')
        for (const o of group?.children ?? []) o.onAfterRender = () => draws++
        b.frameCost(1,false)
        const boxes = [...document.querySelectorAll('button')].filter(o=>o.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(o=>o.getBoundingClientRect()).filter(r=>r.width>0 && r.height>0)
        return { draws, eye:camera.position.toArray(), buttons:boxes.length, outside:boxes.filter(r=>r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight).length }
      }, [name, info[name] || [53,-110]])
      say(name + width, side !== 'attacker' || stats.draws === 3, JSON.stringify(stats))
      await page.screenshot({path:path.join(out,name+width+'-hud.png')})
      const css = await page.addStyleTag({content:'body *{visibility:hidden!important} canvas{visibility:visible!important}'})
      await page.screenshot({path:path.join(out,name+width+'.png')})
      await css.evaluate(o=>o.remove())
    }
  }
  say('no shader errors', errors.length===0, errors.slice(0,3))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })

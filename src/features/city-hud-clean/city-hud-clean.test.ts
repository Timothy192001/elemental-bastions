import assert from 'node:assert/strict'
import { CityHudOrganizer } from './organizer.ts'
import { STYLE_ID } from './styles.ts'

// Minimal DOM shim for running under plain Node (--experimental-strip-types)
class FakeClassList {
  private set = new Set<string>()

  setFromString(s: string) {
    this.set = new Set(s.split(/\s+/).filter(Boolean))
  }
  toString() { return [...this.set].join(' ') }
  add(...names: string[]) { for (const n of names) this.set.add(n) }
  remove(...names: string[]) { for (const n of names) this.set.delete(n) }
  contains(n: string) { return this.set.has(n) }
  toggle(n: string, force?: boolean) {
    const on = force === undefined ? !this.set.has(n) : force
    if (on) this.set.add(n)
    else this.set.delete(n)
    return on
  }
}

class FakeElement {
  tagName: string
  id = ''
  hidden = false
  type = ''
  private _text = ''
  get textContent(): string { return this._text + this.children.map((c) => c.textContent).join('') }
  set textContent(v: string) { this._text = v }
  parentElement: FakeElement | null = null
  children: FakeElement[] = []
  attrs = new Map<string, string>()
  listeners = new Map<string, Array<(e: unknown) => void>>()
  classList: FakeClassList

  constructor(tag: string) {
    this.tagName = tag.toUpperCase()
    this.classList = new FakeClassList()
  }

  get className() { return this.classList.toString() }
  set className(v: string) { this.classList.setFromString(v) }

  set innerHTML(v: string) {
    this.children = []
    this.textContent = v.replace(/<[^>]+>/g, '')
  }

  appendChild(child: FakeElement) {
    child.parentElement = this
    this.children.push(child)
    return child
  }

  remove() {
    if (!this.parentElement) return
    this.parentElement.children = this.parentElement.children.filter((c) => c !== this)
    this.parentElement = null
  }

  setAttribute(k: string, v: string) { this.attrs.set(k, v) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  removeAttribute(k: string) { this.attrs.delete(k) }

  addEventListener(type: string, fn: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? []
    arr.push(fn)
    this.listeners.set(type, arr)
  }

  click() {
    const event = { target: this, stopPropagation() {}, preventDefault() {} }
    for (const fn of this.listeners.get('click') ?? []) fn(event)
  }

  matches(sel: string): boolean {
    if (sel.startsWith('.')) return this.classList.contains(sel.slice(1))
    const attrMatch = sel.match(/^\[([^=]+)="([^"]+)"\]$/)
    if (attrMatch) return this.getAttribute(attrMatch[1]) === attrMatch[2]
    return this.tagName === sel.toUpperCase()
  }

  closest(sel: string): FakeElement | null {
    let cur: FakeElement | null = this
    while (cur) {
      if (cur.matches(sel)) return cur
      cur = cur.parentElement
    }
    return null
  }

  querySelector(sel: string): FakeElement | null {
    return this.querySelectorAll(sel)[0] ?? null
  }

  querySelectorAll(sel: string): FakeElement[] {
    const out: FakeElement[] = []
    const walk = (node: FakeElement) => {
      for (const c of node.children) {
        if (c.matches(sel)) out.push(c)
        walk(c)
      }
    }
    walk(this)
    return out
  }
}

function makeFakeDoc() {
  const head = new FakeElement('head')
  const body = new FakeElement('body')
  const winListeners = new Map<string, Array<(e: unknown) => void>>()
  const doc = {
    head,
    body,
    defaultView: {
      addEventListener(t: string, fn: (e: unknown) => void) {
        const arr = winListeners.get(t) ?? []
        arr.push(fn)
        winListeners.set(t, arr)
      },
      removeEventListener(t: string, fn: (e: unknown) => void) {
        winListeners.set(t, (winListeners.get(t) ?? []).filter((f) => f !== fn))
      },
      dispatchKey(key: string) {
        const ev = { key, preventDefault() {}, stopPropagation() {} }
        for (const fn of winListeners.get('keydown') ?? []) fn(ev)
      },
    },
    createElement(tag: string) { return new FakeElement(tag) },
    getElementById(id: string) {
      return [...head.children, ...body.children].find((e) => e.id === id) ?? null
    },
    querySelector(sel: string) { return body.querySelector(sel) },
  }
  return { doc: doc as unknown as Document, body, head, win: doc.defaultView }
}

function buildCityDom(body: FakeElement) {
  const root = new FakeElement('div')
  root.className = 'ebct-root'
  body.appendChild(root)

  const canvas = new FakeElement('canvas')
  root.appendChild(canvas)

  const top = new FakeElement('div')
  top.className = 'ebct-top'
  root.appendChild(top)

  const leave = new FakeElement('button')
  leave.setAttribute('data-do', 'leave')
  leave.textContent = '‹ Leave'
  top.appendChild(leave)

  const h2 = new FakeElement('h2')
  h2.textContent = 'Frostmarch Landing'
  top.appendChild(h2)

  const views = new FakeElement('div')
  views.className = 'ebct-views'
  top.appendChild(views)

  const outpost = new FakeElement('button')
  outpost.setAttribute('data-do', 'outpost')
  outpost.setAttribute('aria-pressed', 'true')
  outpost.textContent = 'Military Outpost'
  views.appendChild(outpost)

  const defend = new FakeElement('button')
  defend.setAttribute('data-do', 'defend')
  defend.textContent = 'Defend'
  views.appendChild(defend)

  const buildBtn = new FakeElement('button')
  buildBtn.setAttribute('data-do', 'build')
  buildBtn.textContent = 'Build'
  top.appendChild(buildBtn)

  const timeBtn = new FakeElement('button')
  timeBtn.setAttribute('data-do', 'time')
  timeBtn.textContent = 'Golden hour'
  top.appendChild(timeBtn)

  // Floating plugin buttons
  const quests = new FakeElement('button')
  quests.className = 'ebdq-pill'
  quests.textContent = 'Quests 0/4'
  root.appendChild(quests)

  const photo = new FakeElement('button')
  photo.className = 'ebsn-open'
  photo.textContent = 'Photo'
  root.appendChild(photo)

  const emotes = new FakeElement('button')
  emotes.className = 'ebem-open'
  emotes.setAttribute('aria-label', 'Emotes')
  root.appendChild(emotes)

  // Nav HUD
  const nav = new FakeElement('div')
  nav.className = 'ebnv-hud'
  const fastTravel = new FakeElement('button')
  fastTravel.className = 'ebft-open'
  fastTravel.setAttribute('aria-label', 'Quick Travel')
  nav.appendChild(fastTravel)
  root.appendChild(nav)

  // Essentials: joystick, interact prompt, veil
  const pad = new FakeElement('div')
  pad.className = 'ebwk-pad'
  root.appendChild(pad)

  const prompt = new FakeElement('button')
  prompt.className = 'ebwk-prompt'
  prompt.textContent = 'Enter Blacksmith'
  root.appendChild(prompt)

  const veil = new FakeElement('div')
  veil.className = 'ebct-veil gone'
  root.appendChild(veil)

  return { root, top, leave, views, outpost, defend, buildBtn, timeBtn, quests, photo, emotes, fastTravel, pad, prompt, veil }
}

// 1. Secondary buttons are collapsed into drawer; essentials stay untouched
{
  const { doc, body, head, win } = makeFakeDoc()
  const dom = buildCityDom(body)
  const org = new CityHudOrganizer(doc)
  org.sync(true)

  assert.equal(dom.root.classList.contains('ebhc-active'), true, 'organizer activates in city mode')
  assert.ok(head.children.some((c) => c.id === STYLE_ID), 'styles injected')
  assert.equal(dom.leave.getAttribute('data-ebhc-hidden'), null, 'Leave stays visible')
  assert.equal(dom.prompt.getAttribute('data-ebhc-hidden'), null, 'Interact prompt stays visible')
  assert.equal(dom.pad.getAttribute('data-ebhc-hidden'), null, 'Touch joystick stays visible')
  assert.equal(dom.veil.getAttribute('data-ebhc-hidden'), null, 'Veil stays visible')

  assert.equal(dom.views.getAttribute('data-ebhc-hidden'), '1', 'View tabs hidden')
  assert.equal(dom.buildBtn.getAttribute('data-ebhc-hidden'), '1', 'Build hidden')
  assert.equal(dom.timeBtn.getAttribute('data-ebhc-hidden'), '1', 'Time hidden')
  assert.equal(dom.quests.getAttribute('data-ebhc-hidden'), '1', 'Quests pill hidden')
  assert.equal(dom.photo.getAttribute('data-ebhc-hidden'), '1', 'Photo pill hidden')
  assert.equal(dom.emotes.getAttribute('data-ebhc-hidden'), '1', 'Emotes pill hidden')

  // 2. Clicking Menu opens drawer, clicking a drawer tile closes drawer and triggers original button
  let questsClicked = 0
  dom.quests.addEventListener('click', () => { questsClicked++ })

  const menuBtn = dom.top.querySelector('.eb-hud-menu-btn')!
  assert.ok(menuBtn, 'Menu button added to .ebct-top')
  menuBtn.click()
  assert.equal(org.isOpen, true, 'drawer opens on Menu click')

  const tiles = dom.root.querySelectorAll('.ebhc-tile')
  const questsTile = tiles.find((t) => t.textContent.includes('Quests 0/4'))
  assert.ok(questsTile, 'Quests tile rendered in drawer with live text')
  questsTile!.click()
  assert.equal(questsClicked, 1, 'original Quests button click handler fired')
  assert.equal(org.isOpen, false, 'drawer closes after selecting a tile')

  // 3. Escape closes open drawer
  menuBtn.click()
  assert.equal(org.isOpen, true)
  win.dispatchKey('Escape')
  assert.equal(org.isOpen, false, 'Escape closes drawer')

  // 4. Defense mode deactivates organizer so combat controls are untouched
  dom.root.classList.add('ebct-defend')
  org.refresh()
  assert.equal(dom.root.classList.contains('ebhc-active'), false, 'deactivated during ebct-defend')
  assert.equal(menuBtn.hidden, true, 'Menu button hidden during ebct-defend')

  dom.root.classList.remove('ebct-defend')
  org.refresh()
  assert.equal(dom.root.classList.contains('ebhc-active'), true, 'reactivated after leaving defense')
  assert.equal(menuBtn.hidden, false)

  // 5. Dispose restores everything cleanly
  org.dispose()
  assert.equal(dom.root.classList.contains('ebhc-active'), false)
  assert.equal(dom.quests.getAttribute('data-ebhc-hidden'), null, 'hidden attr removed on dispose')
  assert.equal(dom.views.getAttribute('data-ebhc-hidden'), null, 'views hidden attr removed on dispose')
  assert.equal(dom.top.querySelector('.eb-hud-menu-btn'), null, 'Menu button removed on dispose')
  assert.equal(head.children.some((c) => c.id === STYLE_ID), false, 'styles removed on dispose')
}

console.log('city-hud-clean.test.ts: all assertions passed')

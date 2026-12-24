// The Dojo Trials at the walkable city's Training Yard: three quick drills with medals. This file only looks whether the
// player stands there and puts up the prompt; everything else (dojo.ts) is fetched when it is first opened. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { BUTTON, isDown } from '../../game/gamepad.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Dojo } from './dojo.ts'
import { atYard, cityFree, yardOf, type CityPoint, type CityReport } from './reach.ts'
import { addDojoStyles } from './styles.ts'

type Open = Pick<Dojo, 'update' | 'key' | 'close'>
export type LoadDojo = () => Promise<{ Dojo: new (faction: FactionId, onClose: () => void) => Open }>

const KEY = 'KeyG'
/** Seconds between two looks at where the player stands. */
const BEAT = 0.1

const padButtons = (): readonly GamepadButton[] =>
  (typeof navigator === 'undefined' ? null : navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard'))?.buttons ?? []

/** `load`: where the trials come from (the tests bring their own). */
export function createDojoTrials(load: LoadDojo = () => import('./dojo.ts')): FeaturePlugin & { readonly dojo: Open | null } {
  let ctx: FeatureContext | null = null
  let near: HTMLButtonElement | null = null
  let faction: FactionId = 'stone'
  let yard: CityPoint[] = []
  let there = false
  let since = 0
  let dojo: Open | null = null
  /** the call that is fetching the trials' code; a late answer to another one is dropped */
  let opening: object | null = null
  /** the city stands still because of us; `letGo`: until no button of a controller is down any more */
  let held = false
  let letGo = false
  let padWas = true

  const cityRoot = (): HTMLElement | null => document.querySelector<HTMLElement>('.ebct-root')

  function hold(on: boolean): void {
    if (held === on) return
    held = on
    ctx?.hook('cityHold', on)
  }

  function closed(): void {
    dojo = null
    letGo = true
    cityRoot()?.querySelector('canvas')?.focus({ preventScroll: true })
  }

  function open(): void {
    if (!there || opening || dojo || !ctx) return
    const mine = (opening = {})
    show(false)
    letGo = false
    hold(true)
    load().then((m) => {
      if (opening === mine) dojo = new m.Dojo(faction, closed)
    }).catch((e) => {
      console.error('dojo trials', e)
      if (opening === mine) letGo = true
    }).finally(() => {
      if (opening === mine) opening = null
    })
  }

  function show(on: boolean): void {
    there = on
    if (near) near.hidden = !on
  }

  /** The prompt in this visit's own layer. */
  function prompt(root: HTMLElement): void {
    near?.remove()
    near = document.createElement('button')
    near.type = 'button'
    near.className = 'ebdt-near'
    near.hidden = true
    // (never focused by a click: Enter is the city's)
    near.tabIndex = -1
    const kbd = document.createElement('kbd')
    kbd.textContent = 'G'
    near.append(kbd, 'Dojo Trials')
    near.addEventListener('mousedown', (e) => e.preventDefault())
    near.addEventListener('pointerdown', (e) => e.stopPropagation())
    near.addEventListener('click', open)
    root.append(near)
  }

  function look(): void {
    const root = cityRoot()
    const c = root && ctx?.hook<CityReport | null>('cityInfo')
    if (!root || !c || !c.ready) return show(false)
    if (near?.parentElement !== root) {
      prompt(root)
      faction = c.faction
      yard = yardOf(ctx!.hook<CityPoint[]>('cityPoints'))
    }
    // (the city is a dialog itself; any other one over it has the player's hands)
    const free = !held && cityFree(c) && ![...document.querySelectorAll('[aria-modal="true"]')].some((e) => e !== root && e.getClientRects().length > 0)
    show(free && atYard(yard, c.at!, there))
  }

  /** On the window from the start, so ahead of the city's own: while a trial is open no key goes further. */
  const key = (e: KeyboardEvent): void => {
    if (dojo) {
      e.stopImmediatePropagation()
      dojo.key(e)
    } else if (opening) {
      if (e.type !== 'keydown') return
      e.stopImmediatePropagation()
      // (called off while it loads)
      if (e.code === 'Escape') {
        opening = null
        letGo = true
      }
    } else if (e.type === 'keydown' && there && e.code === KEY && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // (something may have opened since the last look)
      look()
      if (!there) return
      e.preventDefault()
      e.stopImmediatePropagation()
      open()
    }
  }

  function leave(): void {
    opening = null
    dojo?.close()
    dojo = null
    near?.remove()
    near = null
    there = false
    letGo = false
    hold(false)
  }

  return {
    id: 'training-combos-dojo',
    label: 'Dojo Trials',

    mount(c) {
      ctx = c
      const unstyle = addDojoStyles()
      window.addEventListener('keydown', key, true)
      window.addEventListener('keyup', key, true)
      return () => {
        leave()
        window.removeEventListener('keydown', key, true)
        window.removeEventListener('keyup', key, true)
        unstyle()
        ctx = null
      }
    },

    update(c, dt) {
      if (c.mode !== 'city') return
      dojo?.update(dt)
      if (letGo && !padButtons().some((b, i) => isDown(b, i))) {
        letGo = false
        hold(false)
      }
      if (dojo || opening) return void (padWas = true)
      if (there) {
        const pad = isDown(padButtons()[BUTTON.y], BUTTON.y)
        if (pad && !padWas) open()
        padWas = pad
      } else padWas = true
      if ((since += dt) < BEAT) return
      since = 0
      look()
    },

    onModeChange(_c, mode) {
      if (mode !== 'city') leave()
    },

    /** The trials while they are open, for checks. */
    get dojo() {
      return dojo
    },
  }
}

export default createDojoTrials()

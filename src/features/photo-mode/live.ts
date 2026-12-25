// The running part: the Photo button in the walkable city, "Take a photo" where a defense has ended, and the mode itself.
import type { BaseCollider, BaseWalker } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import type { LookId } from './looks.ts'
import { cityScene, defended, siegeScene, type PhotoScene } from './scenes.ts'
import { PhotoSession } from './session.ts'
import { freeSpot, type Box } from './spot.ts'
import { addStyles } from './styles.ts'

/** Seconds between two looks at the page: which buttons are up, and whether a defense has ended. */
const BEAT = 0.4

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/></svg>'

/** What the walk told of itself (register.ts). */
export interface Walked {
  walker: BaseWalker | null
  solids: readonly BaseCollider[]
}

export interface PhotoMode {
  update(dt: number): void
  /** Every key on the window, before the city hears it. */
  key(e: KeyboardEvent): void
  modeChanged(): void
  readonly active: boolean
  info(): ReturnType<PhotoSession['info']> | null
  dispose(): void
}

const boxOf = (e: Element): Box => {
  const r = e.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}

export function startPhotoMode(ctx: FeatureContext, walked: Walked): PhotoMode {
  const unstyle = addStyles()
  let session: PhotoSession | null = null
  let look: LookId = 'none'
  let wait = 0
  let door: HTMLButtonElement | null = null
  let spot: Box | null = null
  let shown = true
  let after: HTMLButtonElement | null = null

  const open = (scene: PhotoScene | null): void => {
    if (session || !scene) return
    session = new PhotoSession(scene, look, () => {
      if (session) look = session.look
      session = null
      wait = 0
    })
  }

  const button = (cls: string, text: string, press: () => void): HTMLButtonElement => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = cls
    b.innerHTML = text
    b.addEventListener('click', press)
    return b
  }

  /** The button in the city, by its neighbours. */
  const place = (root: HTMLElement): void => {
    if (door?.parentElement !== root) {
      door?.remove()
      spot = null
      shown = true
      // (a click on it is not a tap on the ground, and Space and Enter are the hero's again)
      door = button('ebsn-open', `${ICON}<span>Photo</span>`, () => {
        door?.blur()
        open(cityScene(ctx, root, walked.walker, walked.solids))
      })
      door.title = 'Photo mode'
      root.append(door)
    }
    const { offsetWidth: w, offsetHeight: h } = door
    if (!w) return // (not the moment: the city is being built, or defended)
    const up = (e: Element): boolean => e !== door && e.getClientRects().length > 0
    const beside = [...root.querySelectorAll('.ebcs-open,.ebcu-open,[data-do="leave"]')].filter(up).map(boxOf)
    const taken = [...root.querySelectorAll('button,.ebgd-hint,.ebtt-card,.ebcx-strip,.ebnv-chip')].filter(up).map(boxOf)
    const next = freeSpot({ w, h }, beside, taken, { x: 0, y: 0, w: innerWidth, h: innerHeight }, spot)
    if (!!next !== shown) {
      shown = !!next
      door.toggleAttribute('data-off', !shown)
    }
    if (next && (next.x !== spot?.x || next.y !== spot.y)) door.style.transform = `translate(${next.x}px,${next.y}px)`
    spot = next
  }

  const offer = (host: Element | null, scene: () => PhotoScene | null): void => {
    if (!host) {
      if (after && !after.hidden) after.hidden = true
      return
    }
    if (after?.parentElement !== host) {
      after?.remove()
      after = button('ebsn-after', 'Take a photo', () => open(scene()))
      host.append(after)
    }
    if (after.hidden) after.hidden = false
  }

  const survey = (): void => {
    if (ctx.mode === 'city') {
      const root = document.querySelector<HTMLElement>('.ebct-root')
      if (!root) return
      place(root)
      offer(root.querySelector('.ebcw-end:not([hidden])>div'), () => cityScene(ctx, root, null, walked.solids))
    } else offer(defended(ctx) ? document.querySelector('#end:not([hidden]) .row') : null, () => siegeScene(ctx))
  }

  const beside = (): void => {
    wait = 0
  }
  addEventListener('resize', beside)

  return {
    update(dt) {
      if (session) return session.update(dt)
      if ((wait -= dt) > 0) return
      wait = BEAT
      survey()
    },

    key(e) {
      session?.key(e)
    },

    modeChanged() {
      wait = 0
      session?.close()
      if (ctx.mode === 'city') return
      door?.remove()
      door = spot = null
    },

    get active() {
      return session !== null
    },

    info: () => session?.info() ?? null,

    dispose() {
      session?.close()
      removeEventListener('resize', beside)
      door?.remove()
      after?.remove()
      door = after = null
      unstyle()
    },
  }
}

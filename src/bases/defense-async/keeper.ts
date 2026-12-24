// The defense in the running game: keeps the saved layout, notices when the owner leaves and comes back, fights what
// came meanwhile, and shows the results. The screen itself is defense-ui.ts.
import type { FactionId } from '../core/index.ts'
import type { TrainingGround } from '../training/index.ts'
import {
  comeBack, currentDefense, loadDefense, markSeen, saveSnapshot, storeDefense, unseen, type DefenseState,
} from './away.ts'
import { createDefenseScreen, type DefenseScreen, type DefenseView } from './defense-ui.ts'
import { garrisonOf, takeSnapshot, type DefenseSnapshot } from './plan.ts'
import type { DefenseReport } from './resolve.ts'

export interface DefenseHost {
  /** Whose base it is; null while no faction is chosen (nothing is attacked and nothing opens then). */
  faction(): FactionId | null
  /** The base's level, 1-10. */
  level(): number
  /** The faction's camp; null (or left out) when it is not known: the soldiers of the saved defense stay then. */
  camp?: (faction: FactionId) => TrainingGround | null
  /** Attacks by other players since then (ms; null: ever), as `Attack` records, from whatever stores them. Delivering
   *  one twice is harmless. It may fail: they are asked for again next time. */
  attacks?: (since: number | null) => Promise<readonly unknown[]> | readonly unknown[]
  /** The saved defense changed: hand it to whatever lets other players attack it. */
  onSaved?: (defense: DefenseSnapshot) => void
  /** True while the results must not pop up (a match, another screen); they follow as soon as it is false. */
  busy?: () => boolean
  /** Fought while away, newest first, each once: the place to pay `siegePayout('defender', siegeResultOf(r), ...)`. */
  onReports?: (fresh: readonly DefenseReport[]) => void
  onClose?: () => void
  /** Left out: raiders do come. */
  raids?: boolean
  parent?: HTMLElement
}

export interface DefenseKeeper {
  /** Look for attacks now, and from here on every time the page is left and opened again. */
  start(): void
  open(view?: DefenseView): boolean
  close(): void
  readonly isOpen: boolean
  /** Results nobody has looked at yet. */
  readonly unseen: number
  /** The defense an attacker would meet now; null with no faction. */
  readonly defense: DefenseSnapshot | null
  destroy(): void
}

export function createDefenseKeeper(host: DefenseHost): DefenseKeeper {
  let screen: DefenseScreen | null = null
  let looking = false
  let waiting: ReturnType<typeof setTimeout> | undefined
  let started = false
  let gone = false

  // (read again every time: another tab may have written it)
  const defenseNow = (s: DefenseState, faction: FactionId): DefenseSnapshot => {
    const camp = host.camp?.(faction) ?? null
    return currentDefense(s, faction, host.level(), camp && garrisonOf(camp), garrisonOf(null))
  }

  async function look(): Promise<void> {
    const faction = host.faction()
    if (!faction || looking) return
    looking = true
    let delivered: readonly unknown[] = []
    try {
      delivered = (await host.attacks?.(loadDefense().lastSeen)) ?? []
    } catch {
      /* asked for again next time */
    }
    looking = false
    if (gone) return
    const s = loadDefense()
    // hidden again meanwhile: what was delivered is fought, the raids wait for the real return
    const here = !document.hidden
    const out = comeBack(s, defenseNow(s, faction), Date.now(), delivered, here && host.raids !== false)
    storeDefense(here ? out.state : { ...out.state, lastSeen: s.lastSeen })
    if (!out.fresh.length) return
    host.onReports?.(out.fresh)
    show()
  }

  /** The results, now or as soon as nothing else is on. */
  function show(): void {
    clearTimeout(waiting)
    if (gone || !unseen(loadDefense())) return
    if (screen?.isOpen) screen.refresh()
    else if (host.busy?.()) waiting = setTimeout(show, 2000)
    else open('reports')
  }

  function leave(): void {
    // (still asking for what came: the time away is not used up yet)
    if (looking) return
    storeDefense({ ...loadDefense(), lastSeen: Date.now() })
  }

  const onVisible = (): void => {
    if (document.hidden) leave()
    else void look()
  }

  function open(view: DefenseView = 'layout'): boolean {
    const faction = host.faction()
    if (!faction || screen?.isOpen) return false
    screen ??= createDefenseScreen({
      parent: host.parent,
      read() {
        const s = loadDefense()
        return { defense: defenseNow(s, host.faction() ?? faction), reports: s.reports }
      },
      save(base, layout) {
        const defense = takeSnapshot(base.faction, base.level, base.garrison, layout)
        const kept = storeDefense(saveSnapshot(loadDefense(), defense))
        host.onSaved?.(defense)
        return kept
      },
      seen: (id) => void storeDefense(markSeen(loadDefense(), id)),
      onClose: () => host.onClose?.(),
    })
    screen.open(view)
    return true
  }

  return {
    start() {
      if (started) return
      started = true
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener('pagehide', leave)
      void look()
    },
    open,
    close: () => screen?.close(),
    get isOpen() { return !!screen?.isOpen },
    get unseen() { return unseen(loadDefense()) },
    get defense() {
      const faction = host.faction()
      return faction && defenseNow(loadDefense(), faction)
    },
    destroy() {
      gone = true
      clearTimeout(waiting)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', leave)
      screen?.destroy()
      screen = null
    },
  }
}

// A live duel on the page: the game's own online duel screen (src/net/duel-screen.ts), sent straight to its room.
import { toElement } from '../../core/index.ts'
import { followDuel, type StartDuel } from './duel-link.ts'

export function duelOnScreen(server: string): StartDuel {
  return (job) => {
    let link: { close(): void } | null = null
    let closed = false
    const open = async (): Promise<void> => {
      const { DuelScreen } = await import('../../../net/duel-screen.ts')
      if (closed) return
      try {
        // (the screen goes back to the seat of an earlier duel when this tab remembers one)
        sessionStorage.removeItem('eb_duel_seat')
      } catch {
        /* no memory, no seat */
      }
      const screen = new DuelScreen({ server, name: job.me.name, el: toElement(job.me.faction), invited: null })
      // (it has no door of its own for this; the brackets keep the compiler's eye on the name)
      const client = screen['client']
      if (client) link = followDuel(client, job, () => screen.close())
      else {
        screen.close()
        job.onEnd(null, false)
      }
    }
    open().catch(() => job.onEnd(null, false))
    return {
      close() {
        closed = true
        link?.close()
      },
    }
  }
}

// Online 1v1: the one thing `main.ts` calls. Puts an "Online 1v1" button on the menu and opens a friend's invitation
// (`?duel=CODE`). Without a duel server (config.ts) the page stays exactly as it was.

import { getAccount } from '../game/account-panel.ts'
import { duelServer, invitedTo } from './config.ts'

/** Whether the player goes straight into a duel (an invitation, or a seat kept over a reload). */
export function mountOnline(): boolean {
  const server = duelServer()
  if (!server) return false
  let open = false
  const start = async (invited: string | null): Promise<void> => {
    if (open) return
    open = true
    try {
      const { DuelScreen } = await import('./duel-screen.ts')
      const me = getAccount()
      new DuelScreen({ server, name: me.name, el: me.crest, invited, onClose: () => (open = false) })
    } catch {
      open = false // (offline: the next click tries again)
    }
  }
  const b = document.createElement('button')
  b.type = 'button'
  b.id = 'ebi-open'
  b.textContent = 'Online 1v1'
  b.style.cssText = 'width:100%;min-height:44px;margin:0 0 8px;border:1px solid #e2b84a;border-radius:10px;background:rgba(226,184,74,.16);color:#f3e6c8;font:700 15px system-ui,sans-serif;cursor:pointer'
  b.addEventListener('click', () => void start(null))
  document.querySelector('#choices')?.before(b)

  const invited = invitedTo(location.search)
  let seat = false
  try {
    seat = !!sessionStorage.getItem('eb_duel_seat')
  } catch {
    /* no memory, no seat */
  }
  if (invited === null && !seat) return false
  void start(invited)
  return true
}

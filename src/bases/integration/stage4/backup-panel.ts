// The Backup panel: this base as a code to copy, and a code from elsewhere put in its place.
import { saveLine } from '../../menu/index.ts'
import { basesPart, exportBackup, readBackup } from '../../save/index.ts'
import { mirror, restore } from './keep.ts'

export function openBackup(onClose: () => void): () => void {
  mirror()
  const root = document.createElement('div')
  root.className = 'ebs4-sheet'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Backup')
  root.innerHTML = `<div class="ebs4-card"><header><h2>Backup</h2><button type="button" data-do="close">Close</button></header>
    <div class="ebs4-half"><p>Your base as a code. Keep it, or use it on another device. Coins and Shards are not in it.</p>
      <textarea readonly rows="3" aria-label="Your backup code"></textarea><button type="button" data-do="copy">Copy code</button></div>
    <div class="ebs4-half"><p>Bring a base here: paste its code.</p>
      <textarea rows="3" aria-label="A backup code to use" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      <button type="button" data-do="look">Check code</button><button type="button" data-do="use" class="warn" hidden>Replace my base</button></div>
    <p class="ebs4-say" role="status"></p></div>`
  const [mine, theirs] = root.querySelectorAll('textarea')
  const say = root.querySelector('.ebs4-say')!
  const use = root.querySelector<HTMLButtonElement>('[data-do="use"]')!
  mine.value = exportBackup()
  const was = document.activeElement
  const close = (): void => {
    if (!root.isConnected) return
    window.removeEventListener('keydown', key, true)
    root.remove()
    if (was instanceof HTMLElement && was.isConnected) was.focus({ preventScroll: true })
    onClose()
  }
  const key = (e: KeyboardEvent): void => {
    // (nothing typed here reaches the menu under it)
    e.stopImmediatePropagation()
    if (e.key !== 'Escape') return
    e.preventDefault()
    close()
  }
  theirs.addEventListener('input', () => {
    use.hidden = true
    say.textContent = ''
  })
  root.addEventListener('click', (e) => {
    const what = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do
    if (what === 'close') close()
    else if (what === 'copy') {
      mine.select()
      const done = (ok: boolean): void => void (say.textContent = ok ? 'Copied.' : 'Select the code and copy it.')
      if (!navigator.clipboard) done(document.execCommand('copy'))
      else navigator.clipboard.writeText(mine.value).then(() => done(true), () => done(document.execCommand('copy')))
    } else if (what === 'look') {
      const back = readBackup(theirs.value)
      use.hidden = 'error' in back
      say.textContent = 'error' in back ? back.error
        : `${saveLine(basesPart(back.save))}${back.savedAt ? `, saved ${new Date(back.savedAt).toLocaleDateString()}` : ''}. It takes the place of the base on this device.`
    } else if (what === 'use') {
      const back = restore(theirs.value)
      if ('error' in back) say.textContent = back.error
      else location.reload()
    }
  })
  window.addEventListener('keydown', key, true)
  document.body.append(root)
  root.querySelector<HTMLElement>('[data-do="copy"]')!.focus({ preventScroll: true })
  return close
}

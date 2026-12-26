// The medals on this device. Without storage they last until the page closes.
import { LADDER_KEY, readWon, writeWon, type Won } from './rules.ts'

let kept: Won = []
let stored = true

export function loadWon(): Won {
  if (!stored) return kept
  try {
    return (kept = readWon(localStorage.getItem(LADDER_KEY)))
  } catch {
    stored = false
    return kept
  }
}

export function keepWon(won: Won): void {
  kept = won
  try {
    localStorage.setItem(LADDER_KEY, writeWon(won))
    stored = true
  } catch {
    stored = false
  }
}

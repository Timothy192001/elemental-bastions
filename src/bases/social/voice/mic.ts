// The microphone. It is asked for only when the player turns it on, and let go of (the browser's recording light goes out)
// when they turn it off.

export type MicState = 'off' | 'asking' | 'on' | 'denied' | 'missing' | 'busy'

export type AskMic = () => Promise<MediaStream>

export const askBrowser: AskMic = () => {
  // (no such thing on a page that did not come over https)
  if (typeof navigator === 'undefined' || !navigator.mediaDevices) return Promise.reject(new DOMException('no microphone here', 'NotFoundError'))
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
}

export class Mic {
  state: MicState = 'off'
  track: MediaStreamTrack | null = null
  private readonly ask: AskMic
  private readonly onlost: () => void
  private asked = 0

  /** `onlost`: unplugged, or taken away by a call. */
  constructor(ask: AskMic, onlost: () => void) {
    this.ask = ask
    this.onlost = onlost
  }

  /** True once there is a microphone, silent until `hear(true)`. */
  async open(): Promise<boolean> {
    if (this.track) return true
    const mine = ++this.asked
    this.state = 'asking'
    try {
      const s = await this.ask()
      if (mine !== this.asked) {
        // turned off again while the browser was still asking
        for (const t of s.getTracks()) t.stop()
        return false
      }
      const t = s.getAudioTracks()[0]
      if (!t) {
        this.state = 'missing'
        return false
      }
      t.enabled = false
      t.onended = () => {
        if (this.track !== t) return
        this.close()
        this.onlost()
      }
      this.track = t
      this.state = 'on'
      return true
    } catch (e) {
      if (mine !== this.asked) return false
      const name = (e as { name?: string } | null)?.name
      this.state = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'missing' : 'busy'
      return false
    }
  }

  hear(on: boolean): void {
    if (this.track) this.track.enabled = on
  }

  close(): void {
    this.asked++
    this.state = 'off'
    const t = this.track
    this.track = null
    if (!t) return
    t.onended = null
    t.enabled = false
    t.stop()
  }
}

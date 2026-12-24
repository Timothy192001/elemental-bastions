// Plays one other player's voice into the game's own mixer (its Voices slider, limiter and mute hold for it).

export interface Speaker {
  /** 0..1 and -1..1; eased, so it can be called a few times a second */
  set(gain: number, pan: number): void
  /** how loud they are talking now, before distance (0..1) */
  level(): number
  stop(): void
}

/** Null while there is nowhere to play it yet. */
export type MakeSpeaker = (stream: MediaStream) => Speaker | null

const EASE = 0.08
const heard = new Float32Array(256)

/** `output`: `() => audio.output('voice')`, which is null until the page's first tap. */
export function mixerSpeaker(output: () => AudioNode | null): MakeSpeaker {
  return (stream) => {
    const out = output()
    if (!out) return null
    const ctx = out.context
    // Chrome gives Web Audio a remote voice only while some element plays it too (a silent one will do)
    const el = new Audio()
    el.muted = true
    el.srcObject = stream
    void el.play().catch(() => {})
    const from = new MediaStreamAudioSourceNode(ctx as AudioContext, { mediaStream: stream })
    const ear = new AnalyserNode(ctx, { fftSize: heard.length })
    const gain = new GainNode(ctx, { gain: 0 })
    const pan = new StereoPannerNode(ctx)
    from.connect(ear)
    from.connect(gain).connect(pan).connect(out)
    return {
      set(g, p) {
        gain.gain.setTargetAtTime(g, ctx.currentTime, EASE)
        pan.pan.setTargetAtTime(p, ctx.currentTime, EASE)
      },
      level() {
        ear.getFloatTimeDomainData(heard)
        let sum = 0
        for (let i = 0; i < heard.length; i++) sum += heard[i] * heard[i]
        return Math.sqrt(sum / heard.length)
      },
      stop() {
        from.disconnect()
        gain.disconnect()
        pan.disconnect()
        el.pause()
        el.srcObject = null
      },
    }
  }
}

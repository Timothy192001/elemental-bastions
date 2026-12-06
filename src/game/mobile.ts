// Phone niceties. Every call is best effort: browsers differ, and none of this is required to play.

let wakeLock: { release(): Promise<void> } | null = null

export function enterPlayMode(): void {
  const el = document.documentElement
  const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
  const lockLandscape = () => orient?.lock?.('landscape')?.catch(() => {})
  if (!document.fullscreenElement && el.requestFullscreen) {
    el.requestFullscreen({ navigationUI: 'hide' }).then(lockLandscape, () => {})
  } else lockLandscape()
  void keepAwake()
}

async function keepAwake(): Promise<void> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> }
    }
    wakeLock = (await nav.wakeLock?.request('screen')) ?? null
  } catch {
    wakeLock = null
  }
}

// Wake locks drop when the tab is hidden; take one again on return.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wakeLock) void keepAwake()
})

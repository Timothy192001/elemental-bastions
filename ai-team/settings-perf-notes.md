ChatGPT's settings guidance: lookSensitivity scales the mouse and touch look deltas, invertY flips vertical look, musicVolume and sfxVolume set the music and SFX gain, quality goes to the perf governor, and showFps shows or hides the FPS readout. ChatGPT couldn't verify the input or renderer integration, or a real phone.
Gemini perf hooks: construct after the renderer with {light, onTier}, call perf.frame(dt) each frame, and call setMode(quality) on change.
Known issues for the merger:
1. settings.ts BUG: in openSettings, document.addEventListener('keydown', onKeyDown) is never removed when the panel closes. That would block all game keys forever after the first open. Remove it in closeSettings, or with a capture listener the way tutorial.ts does it.
2. The gear button is top-left at z21, which collides with the tutorial "?" button (top-left) and the minimap on phone. Place them so they don't overlap.
3. The document keydown in settings isn't capture-phase, so the game's window keydown listeners may still fire. Use capture plus stopImmediatePropagation.
4. perf.ts: toggling renderer.shadowMap.enabled at runtime needs materials recompiled (traverse the scene and set material.needsUpdate = true), or shadows won't turn on and off correctly. Check the existing pixelRatio, resize and shadow code so it doesn't fight the governor. The FPS readout sits top-right and may clash with the mute button.
5. The Quality type is exported from both files, so import it from one place.

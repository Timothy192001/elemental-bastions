Gemini hookup note:
1. PostVisuals: new PostVisuals(scene) once, sync(posts, dt) each frame, dispose() on teardown.
2. TicketHud: new TicketHud(hudRoot) once, update([blue, red], startTickets, posts) on state change, flash('Command post captured') on capture events, dispose() on teardown.
3. Gemini did not verify WebGL rendering, vitest, or phone overlap with the kill feed and radar.
Jarvis notes (bugs to fix on merge):
- sync() calls rig.ringGeo.setDrawRange, but PostRig has no ringGeo (tsc error). The ring geometry is shared across posts, so a per-post draw range must use a per-rig clone of the ring geometry (dispose it on removal).
- The draw range uses index count = segments*6 for the fill, which is correct only per rig.
- The test imports './post-visuals'.
